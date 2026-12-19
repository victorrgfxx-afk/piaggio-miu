// Logica de sesiune, fara DOM (ruleaza la fel in pagina si in testele Node):
//   HELLO -> CONNECT -> identificare (INFO) -> alegerea profilului MIU -> [ECU necunoscut: descoperire
//   automata a identificatorilor 21 xx (SCAN L) + profil nou] -> citire ciclica (POLL) -> erori (DTC).
import { ktestVerdict } from './ktest.js';
import { autoProfile, findProfile } from './profiles.js';
import { planPoll } from './planner.js';
import { Emitter } from './util.js';

// Interfata asteptata: numele ei (si al dispozitivului Bluetooth) incepe cu PiaggioMIU. Alte interfete ESP32
// cu Nordic UART (de ex. pentru alt vehicul) apar si ele in lista Bluetooth: lor nu le trimitem comenzi MIU.
export const DEVICE_PREFIX = 'PiaggioMIU';

export class Session extends Emitter {
  constructor({ model, profiles, settings, send, save = () => {}, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h) }) {
    super();
    this.model = model;
    this.profiles = profiles;
    this.settings = settings;
    this._send = send;
    this.save = save;
    this.schedule = schedule;
    this.cancel = cancel;
    this.learn = false;
    this.watch = new Set();
    this.reset();
    model.on('msg', (m) => this._onMsg(m));
    model.on('unsup', () => this.replanSoon());
  }

  // legatura noua cu interfata
  reset() {
    this.pollWanted = !!this.settings.autoPoll;
    this.lastSpec = '';
    this.phase = 'idle'; // idle | ident | discover | ready
    this.greeted = false;
    this.identDone = false;
    this.dtcAuto = false;
    this.demo = false;
    this.wrongDev = null; // numele altei interfete, daca s-a conectat una gresita
    this._ktestThen = null; // dupa autotestul interfetei: 'connect' = conectare la MIU daca a trecut
    this._clearTimers();
  }

  // Autotestul interfetei (firmware 1.2+). Inchide sesiunea cu MIU-ul; daca citirea era pornita sau
  // `reconnect`, la final (si doar daca testul a trecut) reconectam.
  ktest({ reconnect } = {}) {
    const again = reconnect ?? (this.pollWanted || this.model.connected());
    this._ktestThen = again ? 'connect' : null;
    if (this._retryT) this.cancel(this._retryT);
    this._retryT = null;
    return this.send('KTEST');
  }

  _onKtest(m) {
    const then = this._ktestThen;
    this._ktestThen = null;
    const v = ktestVerdict(m, this.settings.vbat && this.settings.vbat.on ? this.settings.vbat : null);
    this.emit('ktest', v);
    if (!v) return;
    if (!v.ok) {
      this.emit('notice', 'bad', `${v.title}. ${v.text}`);
      return;
    }
    if (then === 'connect') {
      this.identDone = false;
      this.send(this.connectCmd()).catch(() => {});
    }
  }

  _clearTimers() {
    for (const k of ['_retryT', '_replanT', '_dtcT']) {
      if (this[k]) this.cancel(this[k]);
      this[k] = null;
    }
  }

  send(cmd) {
    if (this.wrongDev && cmd !== 'HELLO') return Promise.reject(new Error(`Interfața conectată e „${this.wrongDev}”, nu ${DEVICE_PREFIX}.`));
    this.model.emit('tx', cmd);
    return Promise.resolve(this._send(cmd));
  }

  connectCmd() {
    return this.demo ? 'CONNECT S' : 'CONNECT A';
  }

  // Dupa lucrul cu alte module (pagina Motocicleta): inapoi la calculatorul de motor. Daca motorul era deja
  // identificat, POLL inchide sesiunea cu modulul si reia citirea direct; altfel conectare + identificare.
  backToEngine() {
    if (this.pollWanted && this.identDone && this.phase === 'ready') return this.startPoll();
    this.identDone = false;
    if (this.phase === 'ident' || this.phase === 'discover') this.phase = 'idle';
    return this.send(this.connectCmd());
  }

  hello(demo) {
    this.demo = !!demo;
    this.greeted = false;
    this.wrongDev = null;
    return this.send('HELLO');
  }

  // ------------------------------------------------------------------ profil
  selectProfile() {
    const id = this.settings.profileId || 'auto';
    let p = null;
    if (id === 'none') p = null;
    else if (id !== 'auto') p = this.profiles.get(id);
    else {
      const text = this.model.ecu.text;
      p = findProfile(this.profiles.all(), text);
      if (!p && !text && this.settings.lastProfileId) p = this.profiles.get(this.settings.lastProfileId);
    }
    if (p) {
      this.settings.lastProfileId = p.id;
      this.save();
    }
    this.model.setProfile(p);
    this.emit('profile', p);
    return p;
  }

  useProfile(p) {
    this.model.setProfile(p);
    if (p) this.settings.lastProfileId = p.id;
    this.save();
    this.emit('profile', p);
    this.replan();
  }

  // ------------------------------------------------------------------ citire ciclica
  plan() {
    return planPoll(this.model, { learn: this.learn, watch: [...this.watch], adc: !!(this.settings.adc && this.settings.adc.mode !== 'none') });
  }

  startPoll() {
    this.pollWanted = true;
    const p = this.plan();
    this.model.slowPids = new Set(p.o);
    this.lastSpec = p.spec;
    return this.send(p.spec);
  }

  stopPoll() {
    this.pollWanted = false;
    if (this._retryT) this.cancel(this._retryT);
    this._retryT = null;
    return this.send('STOP');
  }

  // Trimite planul nou doar daca s-a schimbat (si doar in timpul citirii).
  replan(force = false) {
    if (this._replanT) this.cancel(this._replanT);
    this._replanT = null;
    if (this.model.st.s !== 'polling' || !this.pollWanted) return false;
    const p = this.plan();
    if (!force && p.spec === this.lastSpec) return false;
    this.model.slowPids = new Set(p.o);
    this.lastSpec = p.spec;
    this.send(p.spec).catch(() => {});
    return true;
  }

  replanSoon(ms = 1500) {
    if (this._replanT) this.cancel(this._replanT);
    this._replanT = this.schedule(() => {
      this._replanT = null;
      this.replan();
    }, ms);
  }

  setLearn(on) {
    this.learn = !!on;
    this.replan();
  }

  setWatch(ids) {
    this.watch = new Set(ids);
    this.replan();
  }

  // ------------------------------------------------------------------ descoperire (ECU necunoscut)
  // Cauta identificatorii 21 01..FE. `into` = profil existent (modificabil) in care se adauga cei
  // gasiti; altfel se creeaza un profil nou, gol.
  discover({ into = null } = {}) {
    this._into = into;
    this.phase = 'discover';
    this.emit('phase', this.phase);
    return this.send('SCAN L');
  }

  _afterDiscover(m) {
    const found = new Map([...this.model.scan.found].filter(([, f]) => f && f.d && !f.nrc));
    if (!found.size) {
      this._into = null;
      this.emit('notice', 'warn', 'ECU-ul nu a răspuns la niciun identificator 21 01…FE. Erorile și identificarea merg; pentru valori live verifică pagina Laborator.');
      this.phase = 'ready';
      if (this.pollWanted) this.startPoll().catch(() => {});
      return;
    }
    let p;
    if (this._into) {
      p = structuredClone(this._into);
      delete p.builtin;
      p.lids = p.lids || {};
      for (const [id, f] of found) if (!p.lids[id]) p.lids[id] = { rate: 'fast', fields: [], size: f.n };
    } else p = autoProfile(this.model.ecu.text, found);
    this._into = null;
    this.profiles.save(p);
    this.settings.profileId = p.id;
    this.settings.lastProfileId = p.id;
    this.save();
    this.model.setProfile(p);
    this.emit('profile', p);
    this.emit('notice', 'ok', `Am găsit ${found.size} identificatori de date (${[...found.keys()].join(', ')}). Mapează-i în pagina Învățare.`);
    this.phase = 'ready';
    this.emit('phase', this.phase);
    if (this.pollWanted) this.startPoll().catch(() => {});
  }

  // ------------------------------------------------------------------ mesaje de la interfata
  _onMsg(m) {
    if (m.t === 'hello') return this._onHello(m);
    if (this.wrongDev) return; // alta interfata: nu reactionam la mesajele ei
    if (m.m && m.t !== 'st') return; // raspunsurile altor module (CONNECT @xx) nu privesc motorul
    if (m.t === 'cfg') this._syncCfg(m);
    if (m.t === 'ktest') return this._onKtest(m);
    if (m.t === 'st') this._onState(m);
    else if (m.t === 'infod') this._onIdent();
    else if (m.t === 'scand' && this.phase === 'discover') this._afterDiscover(m);
  }

  _onHello(m) {
    const dev = typeof m.dev === 'string' ? m.dev : '';
    if (!dev || dev.startsWith(DEVICE_PREFIX)) {
      this.wrongDev = null;
      return;
    }
    this.wrongDev = dev;
    this.pollWanted = false;
    this._clearTimers();
    this.emit('wrongdev', dev);
  }

  _onIdent() {
    if (this.phase !== 'ident') return;
    this.identDone = true;
    const p = this.selectProfile();
    if (!p && this.settings.autoScan !== false && this.model.st.kwp) {
      this.discover().catch(() => {});
      return;
    }
    this.phase = 'ready';
    this.emit('phase', this.phase);
    if (this.pollWanted) this.startPoll().catch(() => {});
  }

  // Intrarea pentru tensiunea bateriei (A1 / GPIO35) e pornita din Setari: interfata o tine minte, dar
  // aplicatia e cea care stie daca divizorul e montat.
  _syncCfg(m) {
    if (this.demo || !this.model.dev || !this.model.dev.vbat || m.vb === undefined) return;
    const want = this.settings.vbat && this.settings.vbat.on ? 1 : 0;
    if (m.vb !== want) this.send(`CFG vb=${want}`).catch(() => {});
  }

  _onState(m) {
    const s = m.s;
    if (m.m) {
      // sesiune cu alt modul (CONNECT @xx, din pagina Motocicleta): nu e calculatorul de motor
      if (this.model.dev) this.greeted = true;
      if (this.phase === 'ident' || this.phase === 'discover') {
        this.phase = 'idle';
        this.identDone = false;
      }
      if (this._retryT) this.cancel(this._retryT);
      this._retryT = null;
      return;
    }
    if (s === 'modscan' || s === 'vcap') {
      if (this.model.dev) this.greeted = true;
      if (this._retryT) this.cancel(this._retryT); // o reconectare automata ar intrerupe sarcina
      this._retryT = null;
      return;
    }
    if (!this.greeted && this.model.dev) {
      // prima stare dupa HELLO
      this.greeted = true;
      if (s === 'idle' || s === 'error' || s === 'lost') {
        this.identDone = false;
        // interfata noua (firmware 1.2+): intai autotestul (linia K, L9637D, ecoul), apoi MIU-ul
        if (this.model.dev.ktest && this.settings.autoKtest !== false) this.ktest({ reconnect: true }).catch(() => {});
        else this.send(this.connectCmd()).catch(() => {});
        return;
      }
      if (s === 'connected' || s === 'polling') {
        // interfata era deja legata la ECU: Bluetooth reconectat (acelasi scuter, reluam citirea) sau
        // aplicatia redeschisa (identificam din nou)
        if (this.identDone && this.phase === 'ready') {
          if (this.pollWanted) this.startPoll().catch(() => {});
        } else this._identify();
        return;
      }
    }
    // legatura cu ECU-ul s-a inchis: la urmatoarea conectare identificam din nou (alt scuter?)
    if (s === 'lost' || s === 'idle' || s === 'error') {
      this.identDone = false;
      if (this.phase === 'ident') this.phase = 'idle';
    }
    if (s === 'connected' && !this.identDone && this.phase !== 'ident' && this.phase !== 'discover') this._identify();
    if (s === 'polling' && !this.dtcAuto && this.settings.autoDtc !== false) {
      this.dtcAuto = true;
      this._dtcT = this.schedule(() => {
        this._dtcT = null;
        if (this.model.connected() && this.model.st.s !== 'scanning') this.send('DTC').catch(() => {});
      }, 2500);
    }
    if (s === 'error') {
      this.emit('notice', 'bad', 'ECU nu răspunde. Pune contactul, verifică masa și linia K (mufa de diagnoză de sub șa). Reîncerc în 20 s.');
      if (this._retryT) this.cancel(this._retryT);
      this._retryT = null;
      if (this.pollWanted)
        this._retryT = this.schedule(() => {
          this._retryT = null;
          this.send(this.connectCmd()).catch(() => {});
        }, 20000);
    }
  }

  _identify() {
    this.phase = 'ident';
    this.emit('phase', this.phase);
    this.send('INFO').catch(() => {});
  }
}
