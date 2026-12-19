// Diagnoza intregii motociclete, nu doar a calculatorului de motor: modulele care raspund pe linia K
// (scanare MODSCAN, apoi CONNECT @xx + identificare + erori), diagnoza completa cap-coada si raportul.
// Pe linia K e o singura sesiune odata: cat lucram cu alt modul, valorile live ale motorului se opresc;
// la final (sau la iesirea din pagina) aplicatia revine la motor. Fara DOM (ruleaza si in testele Node).
import { explain, kwpStatus, obdCode } from './dtc.js';
import { ELEC_STEPS, fmtV } from './electrical.js';
import { Emitter } from './util.js';
import { boardFromHello } from './board.js';

const T_CONNECT = 30000; // conectare la un modul (fast init + init 5 baud, mai multe variante)
const T_INFO = 45000; // identificare (pana la ~20 de cereri 1A xx)
const T_DTC = 20000;
const T_CLEAR = 25000;
const T_SCAN_IDLE = 15000; // scanare: fara niciun progres atata timp = interfata nu mai raspunde
const T_ENGINE = 120000; // inapoi la motor: conectare + identificare (+ descoperire la un MIU nou)

const hex2 = (a) => String(a || '').toUpperCase().padStart(2, '0');

// Rolul unui modul, doar dupa textul lui de identificare (adresele K-line nu au o alocare publica sigura).
export function roleFromText(text) {
  const t = String(text || '');
  if (/\bABS\b|\bCBS\b/i.test(t)) return 'ABS';
  if (/immo/i.test(t)) return 'imobilizator';
  if (/dash|cluster|cruscotto|instrument/i.test(t)) return 'bord';
  return null;
}

export class Moto extends Emitter {
  constructor({ model, session, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h) }) {
    super();
    this.model = model;
    this.session = session;
    this.schedule = schedule;
    this.cancel = cancel;
    this.task = null;
    this.last = null; // rezultatul ultimei sarcini (in afara de revenirea la motor)
    this.lastBack = null; // rezultatul ultimei reveniri la motor
    this.away = false; // legatura cu motorul a fost intrerupta de o sarcina de aici
    this.autoBack = false; // la finalul sarcinii curente, inapoi la motor (pagina a fost parasita)
    this._w = null;
    this._t = null;
    model.on('msg', (m) => this._onMsg(m));
  }

  busy() {
    return !!this.task;
  }

  // Legatura noua cu interfata (sau inchisa): sarcina in curs si rezultatul ei nu mai au sens.
  reset() {
    if (this._t) this.cancel(this._t);
    this._t = null;
    this._w = null;
    this.task = null;
    this.last = null;
    this.lastBack = null;
    this.away = false;
    this.autoBack = false;
    this.emit('reset');
  }

  // ------------------------------------------------------------------ sarcini
  scan({ slow = false, from = null, to = null } = {}) {
    const args = [slow ? 'S' : 'F', from, to].filter(Boolean).join(' ');
    return this._run('scan', 'Scanarea modulelor', [this._scanStep(args)]);
  }

  read(addr) {
    const a = hex2(addr);
    return this._run('read', `Modulul 0x${a}`, this._readSteps(a, { info: true }));
  }

  clear(addr) {
    const a = hex2(addr);
    return this._run('clear', `Ștergerea erorilor 0x${a}`, [...this._connectSteps(a), { label: 'Șterg erorile', group: a, cmd: 'CLEAR', wait: (m) => m.t === 'dtcd' && hex2(m.m) === a, timeout: T_CLEAR }]);
  }

  // Diagnoza completa: erorile motorului, scanarea modulelor, identificarea si erorile fiecarui modul
  // gasit, apoi inapoi la motor.
  full() {
    this._engDtc = false;
    const steps = [
      { label: 'Erorile calculatorului de motor', skip: () => !this.model.connected(), cmd: 'DTC', wait: (m) => m.t === 'dtcd' && !m.m, timeout: T_DTC, soft: true, done: () => (this._engDtc = true) },
      this._scanStep('F'),
      { label: 'Modulele găsite', expand: () => this.others().flatMap((a) => this._readSteps(a, { info: true })) },
      ...this._engineSteps(),
    ];
    return this._run('full', 'Diagnoza completă', steps);
  }

  back() {
    if (this.task) return false;
    this._engDtc = true; // doar revenirea, fara citirea erorilor
    return this._run('back', 'Înapoi la motor', this._engineSteps());
  }

  abort() {
    if (!this.task) return;
    const kind = this.task.kind;
    const scanning = this.model.st.s === 'modscan';
    this._finish(false, 'oprit');
    if (scanning) this.session.send('STOP').catch(() => {});
    if (kind !== 'back') this.back(); // oprirea revenirii la motor nu o reporneste
  }

  // Modulele gasite, altele decat calculatorul de motor.
  others() {
    const eng = this.model.engineAddrGuess();
    return [...this.model.mods.values()]
      .filter((e) => e.present && e.a !== eng)
      .map((e) => e.a)
      .sort();
  }

  // ------------------------------------------------------------------ pasi
  _scanStep(args) {
    return {
      label: 'Scanez modulele de pe linia K',
      cmd: `MODSCAN ${args}`.trim(),
      wait: (m) => m.t === 'modd',
      progress: (m) => m.t === 'modp' || m.t === 'mods',
      timeout: T_SCAN_IDLE,
      done: (m) => !m.abort,
      err: (m) => (m && m.err ? `scanare oprită: ${m.err}` : 'scanare oprită'),
    };
  }

  _connectSteps(a) {
    return [
      {
        label: `Conectare la 0x${a}`,
        group: a,
        skip: () => this.model.modSession() === a && this.model.st.s === 'connected',
        cmd: `CONNECT @${a}`,
        wait: (m) => m.t === 'st' && hex2(m.m) === a && (m.s === 'connected' || m.s === 'error'),
        timeout: T_CONNECT,
        done: (m) => m.s === 'connected',
        err: () => 'nu răspunde la conectare',
      },
    ];
  }

  _readSteps(a, { info = true } = {}) {
    const s = this._connectSteps(a);
    if (info) s.push({ label: `Identificare 0x${a}`, group: a, cmd: 'INFO', wait: (m) => m.t === 'infod' && hex2(m.m) === a, timeout: T_INFO, soft: true });
    s.push({ label: `Erori 0x${a}`, group: a, cmd: 'DTC', wait: (m) => m.t === 'dtcd' && hex2(m.m) === a, timeout: T_DTC });
    return s;
  }

  _engineSteps() {
    return [
      {
        label: 'Înapoi la calculatorul de motor',
        cmd: () => this.session.backToEngine(),
        wait: (m) => (m.t === 'st' && !m.m && (m.s === 'polling' || m.s === 'error')) || (!this.session.pollWanted && m.t === 'infod' && !m.m),
        timeout: T_ENGINE,
        soft: true,
        done: (m) => {
          this.away = false;
          return m.t !== 'st' || m.s !== 'error';
        },
        err: () => 'calculatorul de motor nu răspunde',
      },
      { label: 'Erorile calculatorului de motor', skip: () => this._engDtc || !this.model.connected(), cmd: 'DTC', wait: (m) => m.t === 'dtcd' && !m.m, timeout: T_DTC, soft: true },
    ];
  }

  // ------------------------------------------------------------------ executie
  _run(kind, label, steps) {
    if (this.task) return false;
    this.task = { kind, label, steps: [...steps], i: -1, started: this.model.now(), errors: [], failed: new Set() };
    if (kind !== 'back') this.away = true;
    this.emit('task', this.task);
    this._next();
    return true;
  }

  _next() {
    const T = this.task;
    if (!T) return;
    let st;
    for (;;) {
      T.i++;
      if (T.i >= T.steps.length) return this._finish(true);
      st = T.steps[T.i];
      if (st.group && T.failed.has(st.group)) continue;
      if (st.skip && st.skip()) continue;
      if (st.expand) {
        T.steps.splice(T.i + 1, 0, ...st.expand());
        continue;
      }
      break;
    }
    this._w = st.wait ? st : null;
    if (st.wait) this._arm(st);
    this.emit('step', st, T);
    let p;
    try {
      p = typeof st.cmd === 'function' ? st.cmd() : this.session.send(st.cmd);
    } catch (e) {
      return this._stepFail(st, e.message);
    }
    if (p && typeof p.catch === 'function') p.catch((e) => this.task === T && T.steps[T.i] === st && this._stepFail(st, e.message));
    if (!st.wait) this._next();
  }

  _arm(st) {
    if (this._t) this.cancel(this._t);
    const T = this.task;
    this._t = this.schedule(() => {
      this._t = null;
      if (this.task === T && this._w === st) {
        this._w = null;
        this._stepFail(st, 'fără răspuns în timp util');
      }
    }, st.timeout || 20000);
  }

  _onMsg(m) {
    // revenirea la motor s-a terminat si fara asistent (ex. dupa ce ai oprit-o): legatura e din nou cu motorul
    if (!this.task && this.away && m.t === 'st' && !m.m && m.s === 'polling') this.away = false;
    const st = this._w;
    if (!st || !this.task) return;
    if (st.progress && st.progress(m)) this._arm(st);
    if (!st.wait(m)) return;
    this._w = null;
    if (this._t) this.cancel(this._t);
    this._t = null;
    const ok = st.done ? st.done(m) : true;
    if (ok === false) return this._stepFail(st, typeof st.err === 'function' ? st.err(m) : st.err || 'eșuat');
    this._next();
  }

  _stepFail(st, msg) {
    const T = this.task;
    if (!T) return;
    this._w = null;
    T.errors.push({ step: st.label, msg, group: st.group || null });
    if (st.group) {
      T.failed.add(st.group);
      this.model.mod(st.group).err = msg;
      this.emit('step', st, T);
      return this._next();
    }
    if (st.soft) return this._next();
    this._finish(false, `${st.label}: ${msg}`);
  }

  _finish(ok, err = null) {
    const T = this.task;
    if (!T) return;
    this.task = null;
    this._w = null;
    if (this._t) this.cancel(this._t);
    this._t = null;
    if (T.kind === 'back' && err !== 'oprit') this.away = false; // oprita de tine: butonul de revenire ramane
    const res = { kind: T.kind, label: T.label, ok, err, errors: T.errors, at: this.model.now(), dur: this.model.now() - T.started, when: Date.now() };
    if (T.kind === 'back') this.lastBack = res;
    else this.last = res;
    this.emit('done', res);
    // diagnoza completa oprita de o eroare (ex. cablaj) sau pagina parasita: inapoi la motor
    if (T.kind !== 'back' && err !== 'oprit' && (this.autoBack || (T.kind === 'full' && !ok))) {
      this.autoBack = false;
      this.back();
    }
  }

  progress() {
    const T = this.task;
    if (!T) return null;
    const st = T.steps[T.i] || null;
    const ms = this.model.modscan;
    const scan = st && st.cmd && typeof st.cmd === 'string' && st.cmd.startsWith('MODSCAN') && ms.running && ms.n ? ms.done / ms.n : null;
    return { label: T.label, step: st ? st.label : '', i: T.i, n: T.steps.length, scan, cur: ms.running ? ms.cur : null };
  }
}

// ------------------------------------------------------------------ raport (text simplu, de copiat / trimis)
function dtcLines(rec, lampLabel) {
  if (!rec) return ['    erori: necitite'];
  if (!rec.list) return [`    erori: fără răspuns${rec.nrc ? ` (refuzat, NRC ${rec.nrc})` : rec.err ? ` (${rec.err})` : ''}`];
  if (!rec.list.length) return ['    erori: niciuna memorată'];
  const out = [`    erori: ${rec.list.length}`];
  for (const x of rec.list) {
    const code = obdCode(x.c);
    const s = x.s !== undefined && x.s !== null && rec.st !== false ? kwpStatus(parseInt(x.s, 16)) : null;
    const e = explain(code, s);
    const st = s ? ` — ${s.text}${s.mil ? `, ${lampLabel}` : ''}` : '';
    out.push(`      ${code}  ${e.text || ''}${st}${e.ride && e.now ? ` · ${e.ride.label}` : ''}`);
  }
  return out;
}

export function buildReport({ model, elec = null, moto = null, settings = {}, app = '', now = new Date() }) {
  const L = [];
  const dt = now.toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });
  const demo = !!(model.st.demo || (model.dev && model.dev.demo));
  L.push(`RAPORT DE DIAGNOZĂ${demo ? ' — MOD DEMO (date simulate, nu de la o motocicletă)' : ''}`);
  L.push(`Data: ${dt}`);
  if (settings.vehicle) L.push(`Vehicul: ${settings.vehicle.name || '—'} · ${settings.vehicle.engine || ''}`.trim());
  if (model.dev) L.push(`Interfață: ${model.dev.dev || 'PiaggioMIU'} firmware ${model.dev.fw}${boardFromHello(model.dev.board) ? ` pe ${model.dev.board}` : ''}${app ? ` · aplicația ${app}` : ''}`);
  L.push('');

  // 1. calculatorul de motor
  const eng = model.engineAddrGuess();
  L.push(`1. CALCULATORUL DE MOTOR (MIU)${eng ? ` — adresa 0x${eng}` : ''}`);
  if (model.ecu.text) L.push(`    identificare: ${model.ecu.text}`);
  if (model.ecu.vin) L.push(`    VIN: ${model.ecu.vin}`);
  L.push(...dtcLines(model.dtc.kwp, 'martor motor aprins'));
  const o3 = model.dtc.obd3 && model.dtc.obd3.list;
  if (o3 && o3.length) L.push(`    coduri OBD: ${o3.map((x) => obdCode(x.c)).join(', ')}`);
  L.push('');

  // 2. alte module
  L.push('2. ALTE MODULE PE LINIA K');
  const ms = model.modscan;
  if (ms.end) L.push(`    scanare 0x${ms.from}–0x${ms.to} (${ms.init === '5baud' ? 'init la 5 baud' : 'fast init'}): ${ms.found} ${ms.found === 1 ? 'modul răspunde' : 'module răspund'}${ms.abort ? ' — scanare oprită înainte de final' : ''}`);
  else L.push('    scanare: nefăcută');
  const mods = [...model.mods.values()].sort((a, b) => a.a.localeCompare(b.a));
  for (const e of mods) {
    if (e.a === eng) {
      L.push(`    0x${e.a} — calculatorul de motor (vezi punctul 1)`);
      continue;
    }
    const role = roleFromText(e.text);
    L.push(`    0x${e.a} — ${e.text || 'fără text de identificare'}${role ? ` [${role}]` : ''}${e.kwp === false ? ' · protocol necunoscut (KB2 ≠ 8F)' : e.kb ? ` · KWP2000, octeți cheie ${e.kb.slice(0, 2)} ${e.kb.slice(2)}` : ''}${e.present ? '' : ' · nu a răspuns la ultima scanare'}`);
    if (e.nrc) L.push(`    refuză sesiunea de diagnoză (NRC ${e.nrc})`);
    if (e.err && !e.dtc) L.push(`    ${e.err}`);
    else L.push(...dtcLines(e.dtc, role === 'ABS' ? 'martor ABS aprins' : 'martor aprins'));
  }
  if (ms.end && !mods.some((e) => e.a !== eng)) L.push('    niciun alt modul pe linia K (normal pe scuterele fără ABS / bord cu diagnoză)');
  L.push('');

  // 3. instalatia electrica
  L.push('3. INSTALAȚIA ELECTRICĂ (tensiune măsurată de interfață pe +12 V al mufei de diagnoză)');
  const r = (elec && elec.results) || {};
  const any = ELEC_STEPS.some((s) => r[s.id]);
  if (!any) {
    const v = elec && elec.now();
    L.push(v !== null && v !== undefined ? `    acum: ${fmtV(v, 2)} (testul pas cu pas nu a fost făcut)` : '    nemăsurată (intrarea pentru tensiunea bateriei nu e montată / activată)');
  }
  for (const s of ELEC_STEPS) {
    const x = r[s.id];
    if (!x) continue;
    const verdict = x.verdict ? ` — ${x.verdict.title}` : '';
    if (s.id === 'crank') L.push(`    ${s.title}: minim ${fmtV(x.min, 2)} (înainte ${fmtV(x.v0, 2)}, după ${fmtV(x.v1, 2)})${verdict}`);
    else if (s.id === 'rev') L.push(`    ${s.title} (${x.lights ? 'lumini aprinse' : 'lumini stinse'}${x.rpm ? `, ${Math.round(x.rpm)} rot/min` : ''}): ${fmtV(x.v, 2)}${verdict}`);
    else L.push(`    ${s.title}: ${fmtV(x.v, 2)}${verdict}`);
    if (x.verdict && x.verdict.level !== 'ok') L.push(`      ${x.verdict.text}`);
    if (x.rpmWarn) L.push(`      ${x.rpmWarn}`);
  }
  L.push('');

  if (moto && moto.last && moto.last.errors && moto.last.errors.length) {
    L.push('PROBLEME ÎN TIMPUL DIAGNOZEI');
    for (const e of moto.last.errors) L.push(`    ${e.step}: ${e.msg}`);
    L.push('');
  }
  L.push('CE NU ACOPERĂ: partea mecanică (compresie, supape, curea și role variator, ambreiaj, frâne, anvelope,');
  L.push('suspensii), modulele care nu sunt pe aceeași linie K sau folosesc CAN (ex. MIU G4 / Euro 5) și');
  L.push('testele de actuatori. Pragurile electrice sunt orientative: referința e manualul de service al modelului.');
  return L.join('\n');
}
