// Starea aplicatiei: primeste liniile JSON de la interfata (ESP32 sau demo) si le transforma in marimi
// fizice (dupa profilul MIU activ sau din OBD), istoric, erori, informatii ECU, date pentru Invatare.
// Fara DOM: ruleaza si in Node (teste).
import { FLAGS, METRICS, sourceIndex } from './metrics.js';
import { decodePid, supportedFromHex } from './obd.js';
import { decodeLid, isBit } from './profiles.js';
import { VBAT_DEFAULTS, adcValue, vbatVolts } from './sensors.js';
import { Emitter, Ring, asciiOf, clamp, hexToBytes } from './util.js';

const FRESH_FAST = 4000;
const FRESH_SLOW = 16000;
const FRESH_O = 4000;
const FRESH_O_SLOW = 12000;
export const HIST_N = 900; // raspunsuri pastrate per identificator (explorator / invatare)

// Textul de identificare (ASCII din raspunsurile 1A xx), dintr-o harta optiune -> octeti hex.
export function identTextOf(map) {
  const parts = [];
  for (const o of [...map.keys()].sort()) {
    const b = hexToBytes(map.get(o)).filter((x) => x >= 0x20 && x < 0x7f);
    const s = String.fromCharCode(...b).trim();
    if (s) parts.push(s);
  }
  return parts.join(' ');
}

const hex2 = (a) => String(a || '').toUpperCase().padStart(2, '0');

export class Model extends Emitter {
  constructor({ settings = {}, now } = {}) {
    super();
    this.settings = settings; // acelasi obiect ca setarile aplicatiei
    this.now = now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.idx = sourceIndex();
    this.profile = null;
    this.slowPids = new Set();
    this.reset();
  }

  reset() {
    this.dev = null;
    this.st = { s: 'idle', link: '', demo: false, kp: -1, p3: 0, kwp: false, obd: false };
    this.cfg = null;
    this.poll = null;
    this.stat = { hz: 0, rq: 0, err: 0 };
    this.ecu = { ident: new Map(), text: '', kb: null, obdOk: null, obdsup: null, vin: null, infoAt: 0 };
    this.lids = new Map(); // id -> {bytes, ms, at, n}
    this.lidHist = new Map(); // id -> [{at, ms, b}]
    this.lidUnsup = new Map(); // id -> motiv
    this.obd = new Map(); // pid -> {bytes, v, ms, at}
    this.obdUnsup = new Set();
    this.pv = new Map(); // cheie profil -> {v, at, lid}
    this.flags = new Map(); // stari binare -> {v, at, lid}
    this.metrics = new Map();
    for (const k of Object.keys(METRICS)) this.metrics.set(k, { v: null, at: 0, src: null, stale: true, hist: new Ring(9000) });
    this.dtc = { kwp: null, obd3: null, obd7: null, clrKwp: null, clrObd: null, at: 0, done: 0 };
    this.scan = { svc: '21', running: false, at: null, to: null, n: 0, found: new Map(), done: 0, abort: false };
    this.raws = [];
    this.logs = [];
    this.adc = null;
    // restul motocicletei: modulele de pe linia K (MODSCAN / CONNECT @xx) si tensiunea bateriei
    this.mods = new Map(); // "28" -> modul (prezenta la scanare, identificare, erori)
    this.modscan = { running: false, from: null, to: null, n: 0, done: 0, cur: null, found: 0, abort: false, err: null, init: 'fast', at: 0, end: 0 };
    this.engineAddr = null; // adresa calculatorului de motor (din sesiunile cu el)
    this.vbat = null; // {mv, ms, at}: tensiunea pe pinul divizorului (mV pe pin; V = mV x raport divizor)
    this.vcap = null; // ultima captura rapida (pornirea)
    this.ktest = null; // ultimul autotest al interfetei (KTEST)
    this.gps = null; // {kmh, acc, at}: viteza din GPS-ul telefonului (gps.js)
    this.sim = null;
    this.lastMs = 0;
    this.lines = 0;
    this.tpsSeen = null;
  }

  // Profilul activ (null = niciunul). Valorile se recalculeaza din ultimele raspunsuri primite.
  setProfile(p) {
    this.profile = p || null;
    this.pv.clear();
    this.flags.clear();
    this.tpsSeen = null;
    const at = this.now();
    for (const [id, e] of this.lids) this._decode(id, e.bytes, e.at);
    this._update(new Set(Object.keys(METRICS)), at);
    this.emit('profile', this.profile);
  }

  // ------------------------------------------------------------------ intrare
  handle(line) {
    if (!line || line[0] !== '{') return null;
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return null;
    }
    this.lines++;
    const at = this.now();
    if (typeof m.ms === 'number') this.lastMs = m.ms;
    switch (m.t) {
      case 'hello':
        this.dev = { fw: m.fw, dev: m.dev, board: typeof m.board === 'string' ? m.board : '', proto: m.proto, demo: !!m.demo, sim: !!m.sim, adc: !!m.adc, mods: !!m.mods, vbat: !!m.vbat, ktest: !!m.ktest };
        break;
      case 'cfg':
        this.cfg = m;
        break;
      case 'st': {
        const prev = this.st.s;
        this.st = m;
        if (m.ta && !m.m && m.s !== 'error') this.engineAddr = m.ta;
        this.modscan.running = m.s === 'modscan';
        if (m.s === 'connecting' && !m.m) {
          this.lidUnsup.clear();
          this.obdUnsup.clear();
          this.ecu.obdsup = null;
          this.ecu.obdOk = null;
        }
        if (m.s === 'scanning' && prev !== 'scanning') {
          this.scan.found = new Map();
          this.scan.at = null;
          this.scan.to = null;
          this.scan.n = 0;
          this.scan.abort = false;
        }
        this.scan.running = m.s === 'scanning';
        if (prev !== m.s) this.emit('state', m.s, prev);
        break;
      }
      case 'info':
        if (m.m) this._modInfo(m);
        else this._info(m);
        break;
      case 'infod':
        if (m.m) {
          this.mod(m.m).infoAt = at;
          this.emit('modinfod', hex2(m.m));
          break;
        }
        this.ecu.infoAt = at;
        this.emit('infod');
        break;
      case 'poll':
        this.poll = m;
        break;
      case 'l':
        this._lid(m, at);
        break;
      case 'o':
        this._obd(m, at);
        break;
      case 'unsup':
        if (m.k === 'L') this.lidUnsup.set(m.id, m.nrc ? `NRC ${m.nrc}` : m.why);
        else this.obdUnsup.add(parseInt(m.id, 16));
        this.emit('unsup', m.k, m.id, m.why);
        break;
      case 'stat':
        this.stat = { hz: m.hz, rq: m.rq, err: m.err, ms: m.ms };
        break;
      case 'adc':
        this.adc = { mv: m.mv, ms: m.ms, at };
        this._update(this.idx.get('adc'), at);
        break;
      case 'dtc':
        if (m.m) {
          const e = this.mod(m.m);
          if (m.src === 'kwp') e.dtc = { ...m, at };
          else e.dtcObd = { ...m, at };
          break;
        }
        if (m.src === 'kwp') this.dtc.kwp = { ...m, at };
        else if (m.mode === 7) this.dtc.obd7 = { ...m, at };
        else this.dtc.obd3 = { ...m, at };
        this.dtc.at = at;
        break;
      case 'dtcd':
        if (m.m) {
          this.mod(m.m).dtcDone = at;
          this.emit('moddtcd', hex2(m.m));
          break;
        }
        this.dtc.done = at;
        this.emit('dtcd');
        break;
      case 'clr':
        if (m.m) {
          this.mod(m.m).clr = { ...m, at };
          break;
        }
        if (m.src === 'kwp') this.dtc.clrKwp = { ...m, at };
        else this.dtc.clrObd = { ...m, at };
        break;
      case 'raw':
        this.raws.push({ ...m, at });
        if (this.raws.length > 200) this.raws.shift();
        break;
      case 'scan':
        this.scan.svc = m.s;
        this.scan.at = m.at;
        this.scan.to = m.to;
        this.scan.n = m.n;
        break;
      case 'scanp':
        this.scan.svc = m.s;
        this.scan.found.set(m.id, { n: m.n, d: m.d, nrc: m.nrc });
        break;
      case 'scand':
        this.scan.running = false;
        this.scan.svc = m.s;
        this.scan.n = m.n;
        this.scan.abort = !!m.abort;
        this.scan.done = at;
        this.emit('scand', m);
        break;
      case 'sim':
        this.sim = m;
        break;
      case 'mods':
        this._modsStart(m, at);
        break;
      case 'mod': {
        const e = this.mod(m.a);
        Object.assign(e, { present: true, src: m.src || null, kb: m.kb || '', kwp: !!m.kwp, init: m.init || 'fast', nrc: m.nrc || null, seenAt: at });
        this.emit('mod', e);
        break;
      }
      case 'modp':
        this.modscan.done++;
        this.modscan.cur = m.a;
        this.modscan.found = m.found;
        break;
      case 'modd':
        Object.assign(this.modscan, { running: false, abort: !!m.abort, err: m.err || null, end: at, found: m.n });
        // ce nu a raspuns la aceasta scanare si nu are nici date citite dispare din lista
        for (const [a, e] of this.mods) if (!e.present && !e.infoAt && !e.dtcDone) this.mods.delete(a);
        this.emit('modd', m);
        break;
      case 'vbat':
        this.vbat = { mv: m.mv, ms: m.ms, at };
        this._update(this.idx.get('vbat'), at);
        break;
      case 'vcap':
        this.vcap = m.s === 'start' ? { running: true, ms: m.ms, at } : { ...m, running: false, at };
        this.emit('vcap', m);
        break;
      case 'ktest':
        this.ktest = { ...m, at, time: Date.now() };
        this.emit('ktest', this.ktest);
        break;
      case 'log':
      case 'err':
        this.logs.push({ ...m, at, time: Date.now() });
        if (this.logs.length > 400) this.logs.shift();
        break;
      default:
        break;
    }
    this.emit('msg', m);
    return m;
  }

  _info(m) {
    if (m.k === '1a') {
      this.ecu.ident.set(m.o, m.d || '');
      this.ecu.text = this.identText();
    } else if (m.k === 'kb') {
      this.ecu.kb = m;
    } else if (m.k === 'obdsup') {
      this.ecu.obdOk = !!m.ok;
      this.ecu.obdsup = m.ok && m.d ? supportedFromHex(m.d) : null;
    } else if (m.k === 'vin') {
      this.ecu.vin = m.v;
    }
  }

  // Textul de identificare (ASCII din raspunsurile 1A xx), folosit la alegerea profilului.
  identText() {
    return identTextOf(this.ecu.ident);
  }

  // ------------------------------------------------------------------ alte module (linia K)
  mod(a) {
    const k = hex2(a);
    let e = this.mods.get(k);
    if (!e) {
      e = { a: k, present: false, src: null, kb: '', kwp: null, init: null, nrc: null, seenAt: 0, ident: new Map(), text: '', kbInfo: null, infoAt: 0, dtc: null, dtcObd: null, dtcDone: 0, clr: null };
      this.mods.set(k, e);
    }
    return e;
  }

  _modInfo(m) {
    const e = this.mod(m.m);
    if (m.k === '1a') {
      e.ident.set(m.o, m.d || '');
      e.text = identTextOf(e.ident);
    } else if (m.k === 'kb') e.kbInfo = m;
  }

  _modsStart(m, at) {
    this.modscan = { running: true, from: m.from, to: m.to, n: m.n, done: 0, cur: null, found: 0, abort: false, err: null, init: m.init || 'fast', at, end: 0, demo: !!m.demo };
    const lo = parseInt(m.from, 16);
    const hi = parseInt(m.to, 16);
    for (const [a, e] of this.mods) {
      const x = parseInt(a, 16);
      if (x >= lo && x <= hi) e.present = false; // se redescopera
    }
    this.emit('mods', m);
  }

  // Modulul cu care interfata are sesiune acum (CONNECT @xx), altfel null.
  modSession() {
    return this.st.m && ['connecting', 'connected', 'info'].includes(this.st.s) ? hex2(this.st.m) : null;
  }

  // Adresa calculatorului de motor: din sesiunile cu el; altfel prima adresa MIU obisnuita gasita la scanare.
  engineAddrGuess() {
    if (this.engineAddr) return hex2(this.engineAddr);
    for (const a of ['10', '11', '12']) if (this.mods.has(a) && this.mods.get(a).present) return a;
    return null;
  }

  vbatCal() {
    return this.st.demo ? VBAT_DEFAULTS : { ...VBAT_DEFAULTS, ...(this.settings.vbat || {}) };
  }

  identAscii(o) {
    const d = this.ecu.ident.get(o);
    return d ? asciiOf(hexToBytes(d)) : '';
  }

  // ------------------------------------------------------------------ valori
  _lid(m, at) {
    const id = m.id;
    const bytes = hexToBytes(m.d);
    const prev = this.lids.get(id);
    this.lids.set(id, { bytes, ms: m.ms, at, n: (prev ? prev.n : 0) + 1 });
    this.lidUnsup.delete(id);
    let h = this.lidHist.get(id);
    if (!h) this.lidHist.set(id, (h = []));
    h.push({ at, ms: m.ms, b: bytes });
    if (h.length > HIST_N) h.splice(0, h.length - HIST_N);
    const affected = this._decode(id, bytes, at);
    this._update(affected, at);
    this.emit('lid', id, bytes, at, m.ms);
  }

  _decode(id, bytes, at) {
    const affected = new Set(this.idx.get('calc') || []);
    for (const { key, v, f } of decodeLid(this.profile, id, bytes)) {
      if (isBit(f) || FLAGS[key] !== undefined) {
        this.flags.set(key, { v, at, lid: id });
        continue;
      }
      this.pv.set(key, { v, at, lid: id });
      for (const k of this.idx.get(`p:${key}`) || []) affected.add(k);
      if (key === 'tps') this._seeTps(v);
    }
    return affected;
  }

  _seeTps(v) {
    if (!this.tpsSeen) this.tpsSeen = { lo: v, hi: v };
    else {
      if (v < this.tpsSeen.lo) this.tpsSeen.lo = v;
      if (v > this.tpsSeen.hi) this.tpsSeen.hi = v;
    }
  }

  // Intervalul clapetei (inchis -> deschis complet), in unitatile campului 'tps'.
  tpsRange() {
    const p = this.profile && this.profile.tps;
    if (p && Number.isFinite(p.lo) && Number.isFinite(p.hi) && p.hi !== p.lo) return { lo: p.lo, hi: p.hi, confirmed: true };
    const s = this.tpsSeen;
    if (s && s.hi - s.lo >= 15) return { lo: s.lo, hi: s.hi, confirmed: false };
    return null;
  }

  _obd(m, at) {
    const pid = parseInt(m.id, 16);
    const bytes = hexToBytes(m.d);
    const v = decodePid(pid, bytes);
    this.obd.set(pid, { bytes, v, ms: m.ms, at });
    this.obdUnsup.delete(pid);
    const affected = new Set([...(this.idx.get(`o:${pid}`) || []), ...(this.idx.get('calc') || [])]);
    this._update(affected, at);
  }

  _freshP(lid) {
    const L = this.profile && this.profile.lids && this.profile.lids[lid];
    return L && L.rate === 'slow' ? FRESH_SLOW : FRESH_FAST;
  }

  // Valoarea unei surse (sau null daca lipseste / e veche).
  srcValue(s, at = this.now()) {
    if (s.p) {
      const e = this.pv.get(s.p);
      if (!e || at - e.at > this._freshP(e.lid)) return null;
      return s.p === 'tpsPct' ? clamp(e.v, 0, 100) : e.v;
    }
    if (s.o !== undefined) {
      const e = this.obd.get(s.o);
      if (!e || e.v === null || at - e.at > (this.slowPids.has(s.o) ? FRESH_O_SLOW : FRESH_O)) return null;
      return e.v * (s.k ?? 1);
    }
    if (s.calc === 'tpsPct') {
      const e = this.pv.get('tps');
      const r = this.tpsRange();
      if (!e || !r || at - e.at > this._freshP(e.lid)) return null;
      return clamp(((e.v - r.lo) / (r.hi - r.lo)) * 100, 0, 100);
    }
    if (s.calc === 'duty') {
      const inj = this._evalMetric('inj', at);
      const rpm = this._evalMetric('rpm', at);
      if (!inj || !rpm || !(rpm.v > 200)) return null;
      // motor in 4 timpi: o injectie la doua rotatii -> perioada = 120000 / rpm ms
      return clamp((inj.v * rpm.v) / 1200, 0, 100);
    }
    if (s.vbat) {
      if (!this.vbat || at - this.vbat.at > 5000) return null;
      return vbatVolts(this.vbat.mv, this.vbatCal());
    }
    if (s.gps) {
      if (!this.gps || at - this.gps.at > 5000) return null;
      return this.gps.kmh;
    }
    if (s.adc || s.adcRaw) {
      if (!this.adc || at - this.adc.at > 5000) return null;
      if (s.adcRaw) return this.adc.mv;
      return adcValue(this.adc.mv, this.settings.adc);
    }
    return null;
  }

  _evalMetric(key, at) {
    const def = METRICS[key];
    for (const s of def.src) {
      const v = this.srcValue(s, at);
      if (v !== null && Number.isFinite(v)) return { v, s };
    }
    return null;
  }

  _update(keys, at) {
    if (!keys || !keys.size) return;
    const changed = [];
    for (const k of keys) {
      const st = this.metrics.get(k);
      const r = this._evalMetric(k, at);
      if (r) {
        st.v = r.v;
        st.src = r.s;
        st.at = at;
        st.stale = false;
        st.hist.push(at, r.v);
        changed.push(k);
      }
    }
    if (changed.length) this.emit('metrics', changed);
  }

  recompute() {
    this._update(new Set(Object.keys(METRICS)), this.now());
  }

  // Viteza din GPS-ul telefonului (km/h; null = GPS oprit). Nu tine de legatura cu interfata.
  gpsFix(kmh, acc = null) {
    const at = this.now();
    this.gps = kmh === null || !Number.isFinite(kmh) ? null : { kmh, acc, at };
    if (this.gps) this._update(this.idx.get('gps'), at);
  }

  // Marimea curenta (cu marcaj "veche" daca n-a mai venit de mult).
  metric(key) {
    const st = this.metrics.get(key);
    if (!st) return null;
    const age = this.now() - st.at;
    let limit = 6000;
    if (st.src && st.src.p) {
      const e = this.pv.get(st.src.p);
      if (e && this._freshP(e.lid) === FRESH_SLOW) limit = FRESH_SLOW + 2000;
    } else if (st.src && st.src.o !== undefined && this.slowPids.has(st.src.o)) limit = FRESH_O_SLOW;
    const stale = st.v === null || age > limit;
    return { ...st, stale, age };
  }

  flag(key) {
    const e = this.flags.get(key);
    if (!e) return null;
    return { v: e.v, stale: this.now() - e.at > this._freshP(e.lid) };
  }

  // Variatia unei marimi fata de acum `ms` milisecunde.
  delta(key, ms = 5000) {
    const st = this.metrics.get(key);
    if (!st || !st.hist.length) return null;
    const last = st.hist.last();
    const r = st.hist.interp(last[0] - ms, ms * 2);
    if (!r) return null;
    return last[1] - r.v;
  }

  // ------------------------------------------------------------------ rezumate
  lidStatus(id) {
    if (this.lidUnsup.has(id)) return 'unsup';
    const e = this.lids.get(id);
    if (!e) return 'none';
    return this.now() - e.at > FRESH_SLOW ? 'stale' : 'live';
  }

  obdStatus(pid) {
    if (this.obdUnsup.has(pid)) return 'unsup';
    if (this.ecu.obdsup && !this.ecu.obdsup.has(pid)) return 'unsup';
    const e = this.obd.get(pid);
    if (!e) return 'none';
    return this.now() - e.at > FRESH_O_SLOW ? 'stale' : 'live';
  }

  dtcCount() {
    let n = 0;
    if (this.dtc.kwp && this.dtc.kwp.list) n += this.dtc.kwp.list.length;
    if (this.dtc.obd3 && this.dtc.obd3.list) n += this.dtc.obd3.list.length;
    return n;
  }

  // Legat la calculatorul de motor (nu la alt modul, nu in scanarea modulelor).
  connected() {
    return ['connected', 'polling', 'scanning', 'info'].includes(this.st.s) && !this.st.m;
  }
}
