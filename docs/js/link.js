// Transporturi catre interfata PiaggioMIU: Bluetooth LE (Nordic UART), USB serial (Web Serial) si DEMO
// (nucleul firmware in WebAssembly). Toate livreaza linii text (JSON) si primesc comenzi text.
import { Emitter } from './util.js';
import { loadDemoCore } from './demo-core.js';

export const NUS = {
  svc: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  rx: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', // aplicatie -> ESP32 (write)
  tx: '6e400003-b5a3-f393-e0a9-e50e24dcca9e', // ESP32 -> aplicatie (notify)
};

const enc = new TextEncoder();

class LineSplitter {
  constructor(onLine) {
    this.buf = '';
    this.onLine = onLine;
  }
  push(text) {
    this.buf += text;
    let i;
    while ((i = this.buf.search(/[\r\n]/)) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (line) this.onLine(line);
    }
    if (this.buf.length > 8192) this.buf = ''; // gunoi fara terminator
  }
}

class BaseLink extends Emitter {
  constructor(kind) {
    super();
    this.kind = kind;
    this.state = 'closed'; // closed | opening | open | reconnecting
    this.label = '';
  }
  _set(state, info) {
    this.state = state;
    this.emit('state', state, info);
  }
}

// ------------------------------------------------------------------ Bluetooth LE
export class BleLink extends BaseLink {
  constructor() {
    super('ble');
    this.device = null;
    this.rx = null;
    this.tx = null;
    this.q = Promise.resolve();
    this.userClosed = false;
    this.dec = new TextDecoder();
    this.split = new LineSplitter((l) => this.emit('line', l));
    this._onNotify = (e) => this.split.push(this.dec.decode(e.target.value, { stream: true }));
    this._onGone = () => this._lost();
  }
  static supported() {
    return typeof navigator !== 'undefined' && !!navigator.bluetooth;
  }
  async open() {
    this.userClosed = false;
    this._set('opening');
    try {
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [NUS.svc] }, { namePrefix: 'PiaggioMIU' }],
        optionalServices: [NUS.svc],
      });
    } catch (e) {
      this._set('closed');
      if (e && e.name === 'NotFoundError') throw new Error('Nicio interfață selectată.');
      throw e;
    }
    this.label = this.device.name || 'PiaggioMIU';
    this.device.addEventListener('gattserverdisconnected', this._onGone);
    await this._connectGatt();
    this._set('open');
  }
  async _connectGatt() {
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(NUS.svc);
    this.rx = await svc.getCharacteristic(NUS.rx);
    this.tx = await svc.getCharacteristic(NUS.tx);
    this.tx.removeEventListener('characteristicvaluechanged', this._onNotify);
    this.tx.addEventListener('characteristicvaluechanged', this._onNotify);
    await this.tx.startNotifications();
  }
  async _lost() {
    if (this.userClosed || !this.device) return;
    this._set('reconnecting');
    for (let i = 0; i < 6 && !this.userClosed; i++) {
      await new Promise((r) => setTimeout(r, 800 + i * 900));
      if (this.userClosed) return;
      try {
        await this._connectGatt();
        this._set('open', { reconnected: true });
        return;
      } catch {
        /* reincercam */
      }
    }
    if (!this.userClosed) this._set('closed', { lost: true });
  }
  send(line) {
    if (!this.rx) return Promise.reject(new Error('neconectat'));
    const data = enc.encode(line + '\n');
    // Scrieri serializate, in bucati de 20 octeti (MTU minim BLE): merge pe orice telefon.
    this.q = this.q
      .catch(() => {})
      .then(async () => {
        for (let i = 0; i < data.length; i += 20) {
          const chunk = data.slice(i, i + 20);
          if (this.rx.writeValueWithResponse) await this.rx.writeValueWithResponse(chunk);
          else await this.rx.writeValue(chunk);
        }
      });
    return this.q;
  }
  async close() {
    this.userClosed = true;
    try {
      if (this.tx) await this.tx.stopNotifications().catch(() => {});
      if (this.device && this.device.gatt.connected) this.device.gatt.disconnect();
    } finally {
      this.rx = this.tx = null;
      this._set('closed');
    }
  }
}

// ------------------------------------------------------------------ USB serial
// Semnalele DTR / RTS dupa deschiderea portului. Arduino Nano ESP32 (USB nativ, VID 0x2341) trimite
// prin TinyUSB doar cat DTR e activ, deci le lasam active, ca Serial Monitor-ul Arduino. DevKit-urile
// ESP32 (CP210x / CH340) au reset automat pe DTR / RTS: acolo le eliberam, ca placa sa ruleze normal.
export const ARDUINO_VID = 0x2341;
export function usbSignals(info) {
  const on = !!(info && info.usbVendorId === ARDUINO_VID);
  return { dataTerminalReady: on, requestToSend: on };
}

export class SerialLink extends BaseLink {
  constructor() {
    super('serial');
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.userClosed = false;
    this.split = new LineSplitter((l) => this.emit('line', l));
  }
  static supported() {
    return typeof navigator !== 'undefined' && !!navigator.serial;
  }
  async open() {
    this.userClosed = false;
    this._set('opening');
    try {
      this.port = await navigator.serial.requestPort({});
      await this.port.open({ baudRate: 115200, bufferSize: 16384 });
    } catch (e) {
      this._set('closed');
      if (e && e.name === 'NotFoundError') throw new Error('Niciun port selectat.');
      throw e;
    }
    const info = this.port.getInfo ? this.port.getInfo() : {};
    try {
      await this.port.setSignals(usbSignals(info));
    } catch {
      /* unele drivere nu suporta */
    }
    this.label = info.usbVendorId ? `USB ${info.usbVendorId.toString(16)}:${(info.usbProductId || 0).toString(16)}` : 'USB serial';
    this.writer = this.port.writable.getWriter();
    this._set('open');
    this._readLoop();
  }
  async _readLoop() {
    const dec = new TextDecoder();
    while (this.port && this.port.readable && !this.userClosed) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value) this.split.push(dec.decode(value, { stream: true }));
        }
      } catch {
        /* eroare de citire (ex. cablu scos) */
      } finally {
        try {
          this.reader.releaseLock();
        } catch {
          /* */
        }
      }
      if (!this.userClosed) break;
    }
    if (!this.userClosed) {
      this._set('closed', { lost: true });
      this.close().catch(() => {});
    }
  }
  async send(line) {
    if (!this.writer) throw new Error('neconectat');
    await this.writer.write(enc.encode(line + '\n'));
  }
  async close() {
    this.userClosed = true;
    try {
      if (this.reader) await this.reader.cancel().catch(() => {});
      if (this.writer) {
        try {
          this.writer.releaseLock();
        } catch {
          /* */
        }
      }
      if (this.port) await this.port.close().catch(() => {});
    } finally {
      this.port = this.reader = this.writer = null;
      this._set('closed');
    }
  }
}

// ------------------------------------------------------------------ DEMO (firmware in WebAssembly)
export class DemoLink extends BaseLink {
  constructor(wasmUrl = 'wasm/piaggio_miu.wasm') {
    super('demo');
    this.url = wasmUrl;
    this.core = null;
    this.timer = null;
    this.label = 'Simulator MIU (WebAssembly)';
  }
  static supported() {
    return typeof WebAssembly !== 'undefined';
  }
  async open() {
    this._set('opening');
    if (!this.core) this.core = await loadDemoCore(new URL(this.url, document.baseURI).href);
    this._set('open');
    this._tick();
  }
  _emit(lines) {
    for (const l of lines) this.emit('line', l);
  }
  _tick() {
    clearTimeout(this.timer);
    if (this.state !== 'open') return;
    this._emit(this.core.service());
    const ahead = this.core.ahead();
    const idle = !this.core.polling();
    const wait = Math.max(idle ? 20 : 2, ahead);
    this.timer = setTimeout(() => this._tick(), wait);
  }
  async send(line) {
    if (!this.core) throw new Error('neconectat');
    // ca pe ESP32: comanda ruleaza intre doua treceri prin bucla principala
    await new Promise((r) => setTimeout(r, 15));
    this._emit(this.core.command(line));
  }
  async close() {
    clearTimeout(this.timer);
    if (this.core) this.core.command('STOP');
    this._set('closed');
  }
}
