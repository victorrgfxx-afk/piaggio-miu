// Placa interfetei: Arduino Nano ESP32 (implicita) sau ESP32 DevKit. Pinii afisati de aplicatie trebuie
// sa fie cei din firmware/PiaggioMIU/config.h, iar HELLO (firmware 1.2.1+) spune singur placa.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BOARDS, BOARD_IDS, DEFAULT_BOARD, board, boardFromHello, setBoard } from '../../docs/js/board.js';
import { ktestVerdict } from '../../docs/js/ktest.js';
import { ARDUINO_VID, usbSignals } from '../../docs/js/link.js';
import { Model } from '../../docs/js/model.js';
import { DEFAULTS } from '../../docs/js/store.js';

const CONFIG = readFileSync(new URL('../../firmware/PiaggioMIU/config.h', import.meta.url), 'utf8');
const DIAG = readFileSync(new URL('../../firmware/PiaggioMIU/diag.cpp', import.meta.url), 'utf8');

// valorile #define din ramura unei placi din config.h (prima aparitie: BOARD_NAME pe Arduino, nu "simulator")
function cfgPins(branch) {
  const out = {};
  for (const m of branch.matchAll(/#define (KLINE_RX_PIN|KLINE_TX_PIN|ADC_PIN|VBAT_PIN|BOARD_NAME)\s+("[^"]*"|\w+)/g)) if (!(m[1] in out)) out[m[1]] = m[2].replace(/"/g, '');
  return out;
}
const iNano = CONFIG.indexOf('#if defined(ARDUINO_NANO_ESP32)');
const iElse = CONFIG.indexOf('\n#else', iNano);
const NANO = cfgPins(CONFIG.slice(iNano, iElse));
const DEVKIT = cfgPins(CONFIG.slice(iElse));

test('placa implicita e Arduino Nano ESP32, ca in setarile noi', () => {
  assert.equal(DEFAULT_BOARD, 'nano');
  assert.equal(DEFAULTS.board, 'nano');
  assert.deepEqual(BOARD_IDS.sort(), ['devkit', 'nano']);
  assert.equal(setBoard('nano').name, 'Arduino Nano ESP32');
  assert.equal(setBoard('nimic').id, 'nano', 'o valoare necunoscuta revine la placa implicita');
  assert.equal(setBoard(undefined).id, 'nano');
});

test('pinii din aplicatie sunt cei din config.h, pentru ambele placi', () => {
  assert.equal(NANO.BOARD_NAME, BOARDS.nano.name);
  assert.equal(NANO.KLINE_RX_PIN, BOARDS.nano.rx);
  assert.equal(NANO.KLINE_TX_PIN, BOARDS.nano.tx);
  assert.equal(NANO.ADC_PIN, BOARDS.nano.oil);
  assert.equal(NANO.VBAT_PIN, BOARDS.nano.bat);
  assert.equal(DEVKIT.BOARD_NAME, BOARDS.devkit.name);
  assert.equal(`GPIO${DEVKIT.KLINE_RX_PIN}`, BOARDS.devkit.rx);
  assert.equal(`GPIO${DEVKIT.KLINE_TX_PIN}`, BOARDS.devkit.tx);
  assert.equal(`GPIO${DEVKIT.ADC_PIN}`, BOARDS.devkit.oil);
  assert.equal(`GPIO${DEVKIT.VBAT_PIN}`, BOARDS.devkit.bat);
  assert.match(DIAG, /\.str\("board", BOARD_NAME\)/, 'HELLO trimite numele placii');
});

test('HELLO: numele placii din firmware -> placa din aplicatie', () => {
  assert.equal(boardFromHello(BOARDS.nano.name), 'nano');
  assert.equal(boardFromHello(BOARDS.devkit.name), 'devkit');
  assert.equal(boardFromHello('simulator'), null, 'demo-ul nu schimba placa');
  assert.equal(boardFromHello(undefined), null, 'firmware vechi, fara camp');
  assert.equal(boardFromHello(42), null);
  const m = new Model({ settings: structuredClone(DEFAULTS) });
  m.handle(JSON.stringify({ t: 'hello', fw: '1.2.1', dev: 'PiaggioMIU', board: 'Arduino Nano ESP32', proto: 1 }));
  assert.equal(m.dev.board, 'Arduino Nano ESP32');
  m.handle(JSON.stringify({ t: 'hello', fw: '1.2.0', dev: 'PiaggioMIU', proto: 1 }));
  assert.equal(m.dev.board, '');
});

test('autotestul spune pinii placii alese', () => {
  const loop = { idle: 1, loop: 0, rel: 0, n: 0, ok: 0, first: -1 };
  const echo = { idle: 1, loop: 1, rel: 1, n: 16, ok: 0, first: 0, sent: '55' };
  setBoard('nano');
  assert.match(ktestVerdict(loop).text, /firul D3 → L9637D pin 4 \(TX\), firul L9637D pin 1 \(RX\) → D2 \(Arduino Nano ESP32\)/);
  assert.match(ktestVerdict(echo).text, /trebuie să fie la D2 \(Arduino Nano ESP32\)/);
  setBoard('devkit');
  assert.match(ktestVerdict(loop).text, /firul GPIO17 → L9637D pin 4 \(TX\), firul L9637D pin 1 \(RX\) → GPIO16 \(ESP32 DevKit\)/);
  assert.match(ktestVerdict(echo).text, /trebuie să fie la GPIO16 · RX2 \(ESP32 DevKit\)/);
  setBoard('nano');
  assert.equal(board().id, 'nano');
});

test('USB: DTR si RTS raman active pe Nano ESP32 (TinyUSB trimite doar cu DTR), eliberate pe DevKit', () => {
  assert.equal(ARDUINO_VID, 0x2341);
  assert.deepEqual(usbSignals({ usbVendorId: 0x2341, usbProductId: 0x0070 }), { dataTerminalReady: true, requestToSend: true });
  assert.deepEqual(usbSignals({ usbVendorId: 0x10c4, usbProductId: 0xea60 }), { dataTerminalReady: false, requestToSend: false }); // CP210x
  assert.deepEqual(usbSignals({ usbVendorId: 0x1a86, usbProductId: 0x7523 }), { dataTerminalReady: false, requestToSend: false }); // CH340
  assert.deepEqual(usbSignals({}), { dataTerminalReady: false, requestToSend: false });
  assert.deepEqual(usbSignals(undefined), { dataTerminalReady: false, requestToSend: false });
});
