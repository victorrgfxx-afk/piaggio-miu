// Testul instalatiei electrice: bateria (in repaus si la pornire) si incarcarea (regulator / stator), din
// tensiunea masurata de interfata pe A1 / GPIO35 (divizor 100 k / 10 k de pe +12 V al mufei de diagnoza).
// Pragurile si sursele lor sunt mai jos; verdictele sunt orientative: un multimetru la bornele bateriei si
// manualul de service al modelului raman referinta. Fara DOM (ruleaza si in testele Node).
import { Emitter } from './util.js';
import { VBAT_DEFAULTS, vbatVolts } from './sensors.js';

export const ELEC_SOURCES = [
  { id: 'yuasa', name: 'Yuasa — instalare, testare și întreținere (baterii de motocicletă)', url: 'https://www.yuasaeurope.com/info/motorcycle-and-powersport/installation-testing-and-maintenance/' },
  { id: 'revzilla', name: 'RevZilla — How to test a motorcycle battery (tensiunea la demaror)', url: 'https://www.revzilla.com/common-tread/how-to-test-a-motorcycle-battery' },
  { id: 'lx', name: 'Manual de service Vespa LX (2012) — verificarea încărcării', url: 'https://www.manualslib.com/manual/1050145/Vespa-Lx-2012.html?page=84' },
  { id: 'x9a', name: 'Manual de service Piaggio X9 — regulatorul de tensiune', url: 'https://www.manualslib.com/manual/1166357/Piaggio-X9.html?page=121' },
  { id: 'x9b', name: 'Manual de service Piaggio X9 — tensiunea de încărcare', url: 'https://www.manualslib.com/manual/1166357/Piaggio-X9.html?page=125' },
  { id: 'lx50', name: 'Manual de service Vespa LX 50 — încărcarea cu luminile aprinse', url: 'https://www.manualslib.com/manual/814249/Vespa-Lx-50.html?page=52' },
  { id: 'esp', name: 'Espressif — ADC ESP32 (atenuare 11 dB, domeniul precis 150–2450 mV)', url: 'https://docs.espressif.com/projects/esp-idf/en/v4.4.5/esp32/api-reference/peripherals/adc.html' },
];

// Bateria in repaus (baterii AGM / fara intretinere, tabelul Yuasa).
export function restVerdict(v) {
  if (!Number.isFinite(v)) return null;
  if (v >= 13.3) return { level: 'warn', title: 'Peste tensiunea de repaus', text: 'Bateria abia a fost încărcată sau motorul a mers de curând (sarcină de suprafață). Lasă-o să stea și măsoară din nou.' };
  if (v >= 12.8) return { level: 'ok', title: 'Încărcată complet', text: 'Peste 12,8 V: 100 % (AGM).' };
  if (v >= 12.5) return { level: 'ok', title: 'Bună', text: '12,5–12,8 V: încărcată 75–100 %.' };
  if (v >= 12.0) return { level: 'warn', title: 'Parțial descărcată', text: '12,0–12,5 V: încarc-o cu un încărcător pentru motociclete, apoi măsoară din nou.' };
  return { level: 'bad', title: 'Descărcată', text: 'Sub 12,0 V: încarc-o complet; dacă după încărcare și repaus nu mai ajunge la 12,5 V, bateria e uzată (sulfatată).' };
}

// Pornirea: minimul sustinut (medii pe 20 ms) cat merge demarorul.
export const CRANK_MIN = 9.6;
export function crankVerdict({ min, v0, v1 } = {}) {
  if (!Number.isFinite(min)) return null;
  const dip = Number.isFinite(v0) ? v0 - min : null;
  if (dip !== null && dip < 0.5)
    return { level: 'warn', title: 'Nu am văzut pornirea', text: 'Tensiunea nu a scăzut ca la un demaror pornit. Repetă: pornește captura, apoi apasă butonul de pornire în cel mult 2 secunde.' };
  const started = Number.isFinite(v1) && Number.isFinite(v0) && v1 > v0 + 0.3;
  const tail = started ? ' Motorul a pornit și alternatorul încarcă.' : '';
  if (min >= 10.0) return { level: 'ok', title: 'Bună la pornire', text: `Minimul la demaror: peste 10 V (pragul uzual e ${fmtV(CRANK_MIN)}).${tail}` };
  if (min >= CRANK_MIN) return { level: 'ok', title: 'Acceptabilă', text: `Minimul e peste ${fmtV(CRANK_MIN)}, dar aproape de limită. Verifică încărcarea bateriei și strângerea bornelor.${tail}` };
  return {
    level: 'bad',
    title: 'Slabă la pornire',
    text: `Sub ${fmtV(CRANK_MIN)} cât merge demarorul: bateria nu mai ține curentul de pornire, sau o legătură are rezistență mare (borne oxidate, masa motorului, releul / cablul demarorului). Încarc-o complet și repetă testul; dacă rezultatul e la fel, înlocuiește bateria.${tail}`,
  };
}

// Ralanti: doar informativ (pragurile de service sunt la 5000 rot/min).
export function idleVerdict(v, rest) {
  if (!Number.isFinite(v)) return null;
  if (Number.isFinite(rest) && v <= rest + 0.2)
    return { level: 'warn', title: 'Nu încarcă la ralanti', text: 'Tensiunea nu crește față de repaus. La unele scutere e normal la ralanti; decisiv e testul la 5000 rot/min.' };
  if (v > 15.2) return { level: 'bad', title: 'Supraîncărcare', text: 'Peste 15,2 V încă de la ralanti: regulatorul nu limitează tensiunea.' };
  return { level: 'ok', title: 'Încarcă', text: 'Tensiunea crește față de repaus: statorul și regulatorul lucrează.' };
}

// Incarcarea la ~5000 rot/min (manualele de service Piaggio / Vespa).
export function chargeVerdict(v, { lights = false } = {}) {
  if (!Number.isFinite(v)) return null;
  if (v > 15.2) return { level: 'bad', title: 'Supraîncărcare', text: 'Peste 15,2 V: regulatorul de tensiune nu limitează (manualul X9: se înlocuiește regulatorul). Supraîncărcarea usucă bateria și arde becurile.' };
  const lo = lights ? 13.0 : 14.0;
  const hi = lights ? 14.5 : 15.0;
  const range = `${fmtV(lo)}–${fmtV(hi)}`;
  if (v >= lo && v <= hi) return { level: 'ok', title: 'Încărcare corectă', text: `În intervalul de service ${range} (${lights ? 'cu luminile aprinse' : 'cu luminile stinse'}).` };
  if (v > hi) return { level: 'warn', title: 'La limita de sus', text: `Peste ${range}, dar sub 15,2 V: urmărește-o; o baterie descărcată poate cere mai mult curent la început.` };
  if (v >= 13.0)
    return { level: 'warn', title: 'Încarcă slab', text: `Sub ${range}: verifică mufele regulatorului și ale statorului (oxid, contact slab), apoi statorul cu multimetrul, după manualul modelului.` };
  return { level: 'bad', title: 'Nu încarcă', text: 'Sub 13 V la 5000 rot/min: statorul, regulatorul sau legăturile dintre ele nu încarcă bateria. Pe drum bateria se va descărca.' };
}

export function fmtV(v, dec = 1) {
  return Number.isFinite(v) ? `${v.toLocaleString('ro-RO', { minimumFractionDigits: dec, maximumFractionDigits: dec })} V` : '—';
}

export const ELEC_STEPS = [
  {
    id: 'rest',
    title: 'Bateria în repaus',
    say: 'Motor oprit, contactul pus. Dacă motocicleta a mers sau bateria a fost la încărcat de curând, așteaptă cel puțin 10 minute.',
    note: 'Cu contactul pus, consumatorii (calculatorul, bordul, pompa de benzină la punerea contactului) scad puțin tensiunea; pentru un verdict exact confirmă cu un multimetru la bornele bateriei.',
    sim: 'auto=0 eng=0 thr=0',
    simSettle: 9000,
    dur: 3000,
  },
  {
    id: 'crank',
    title: 'Pornirea (demarorul)',
    say: 'Apasă „Pornește captura”, apoi pornește motorul în cel mult 2 secunde. Captura durează 6 secunde.',
    note: 'Aplicația măsoară cea mai mică tensiune susținută cât merge demarorul (medii pe 20 ms, nu vârfuri de zgomot).',
    capture: 6000,
    simPre: 'auto=0 eng=0 thr=0', // demo: motorul simulat oprit inainte de captura
    simSettle: 4000,
    sim: 'eng=1',
    simAfter: 1200,
  },
  {
    id: 'idle',
    title: 'Încărcarea la ralanti',
    say: 'Lasă motorul la ralanti, fără accelerație.',
    sim: 'eng=1 thr=0',
    simSettle: 7000,
    dur: 3000,
  },
  {
    id: 'rev',
    title: 'Încărcarea la ~5000 rot/min',
    say: 'Pe cricul central, cu roata din spate liberă: ține motorul constant la ~5000 rot/min. Alege dacă luminile sunt aprinse.',
    warn: 'Scuterul pe cricul central: peste ~3000 rot/min ambreiajul cuplează și roata din spate se învârte. Nimic în jurul ei.',
    sim: 'eng=1 thr=50',
    simSettle: 7000,
    dur: 3000,
    rpm: [4500, 5500],
  },
];

// Asistentul testului electric: pasii de mai sus, cu masuratori din liniile "vbat" (2 pe secunda) si
// captura rapida VCAP la pornire. In modul demo comanda simulatorul (SIM ...), ca asistentul de invatare.
export class ElecTest extends Emitter {
  constructor({ model, session, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h), demo = () => false }) {
    super();
    this.model = model;
    this.session = session;
    this.schedule = schedule;
    this.cancel = cancel;
    this.demoFn = demo;
    this.results = {};
    this.lights = false;
    this.state = 'idle'; // idle | settle | measure | capture
    this.step = null;
    this._t = null;
    this._t2 = null;
    this._samples = [];
    this._rpm = [];
    this.t0 = 0;
    this.tDur = 0;
    model.on('msg', (m) => this._onMsg(m));
  }

  get demo() {
    return !!this.demoFn();
  }

  // Calibrarea divizorului: in demo valorile implicite (simulatorul e "cablat" exact 1:11).
  cal() {
    return this.model.st.demo ? VBAT_DEFAULTS : { ...VBAT_DEFAULTS, ...(this.model.settings.vbat || {}) };
  }

  volts(mv) {
    return vbatVolts(mv, this.cal());
  }

  // Tensiunea acum (V) sau null daca interfata nu o trimite.
  now() {
    const b = this.model.vbat;
    if (!b || this.model.now() - b.at > 3000) return null;
    return this.volts(b.mv);
  }

  available() {
    return this.now() !== null;
  }

  busy() {
    return this.state !== 'idle';
  }

  start(id) {
    const st = ELEC_STEPS.find((s) => s.id === id);
    if (!st) throw new Error(`pas necunoscut: ${id}`);
    this.stop(false);
    this.step = st;
    this.error = null;
    if (this.demo && st.capture && st.simPre) {
      this.session.send(`SIM ${st.simPre}`).catch(() => {});
      this._set('settle', st.simSettle || 3000);
      this._t = this.schedule(() => {
        this._t = null;
        this._capture();
      }, st.simSettle || 3000);
    } else if (this.demo && st.sim && !st.capture) {
      this.session.send(`SIM ${st.sim}`).catch(() => {});
      this._set('settle', st.simSettle || 3000);
      this._t = this.schedule(() => {
        this._t = null;
        this._measure();
      }, st.simSettle || 3000);
    } else if (st.capture) {
      this._capture();
    } else this._measure();
  }

  _measure() {
    const st = this.step;
    this._samples = [];
    this._rpm = [];
    this._set('measure', st.dur);
    this._t = this.schedule(() => this._finishMeasure(), st.dur);
  }

  _finishMeasure() {
    this._t = null;
    const st = this.step;
    const s = this._samples;
    if (!s.length) return this._fail('Nu am primit tensiunea bateriei de la interfață (Setări → Tensiune baterie).');
    const v = s.reduce((a, b) => a + b, 0) / s.length;
    const rpm = this._rpm.length ? this._rpm.reduce((a, b) => a + b, 0) / this._rpm.length : null;
    const r = { v, n: s.length, min: Math.min(...s), max: Math.max(...s), rpm, at: Date.now() };
    if (st.id === 'rest') r.verdict = restVerdict(v);
    else if (st.id === 'idle') r.verdict = idleVerdict(v, this.results.rest && this.results.rest.v);
    else if (st.id === 'rev') {
      r.lights = this.lights;
      r.verdict = chargeVerdict(v, { lights: this.lights });
      if (rpm !== null && (rpm < st.rpm[0] || rpm > st.rpm[1])) r.rpmWarn = `Turația medie a fost ${Math.round(rpm)} rot/min (ținta e ~5000). Repetă măsurarea la turația corectă.`;
      if (rpm === null)
        r.rpmWarn =
          this.model.st.s === 'polling' && !this.model.st.m
            ? 'Turația nu vine de la calculatorul de motor (profil MIU neînvățat?): verifică-o pe bord sau după sunet.'
            : 'Citirea live a motorului nu rulează, deci turația nu a fost verificată: pornește-o (sau revino la motor) și repetă, ori verifică turația pe bord.';
    }
    this.results[st.id] = r;
    this._done();
  }

  _capture() {
    const st = this.step;
    this._set('capture', st.capture);
    this._capStart = null;
    this.session.send(`VCAP ${st.capture}`).catch((e) => this._fail(e.message));
    if (this.demo && st.sim) this._t2 = this.schedule(() => this.session.send(`SIM ${st.sim}`).catch(() => {}), st.simAfter || 1000);
    this._t = this.schedule(() => this._fail('Captura nu s-a terminat (interfața nu a răspuns).'), st.capture + 6000);
  }

  _onMsg(m) {
    if (m.t === 'vbat') {
      if (this.state === 'measure') {
        this._samples.push(this.volts(m.mv));
        const r = this.model.metric('rpm');
        if (r && !r.stale && Number.isFinite(r.v)) this._rpm.push(r.v);
      }
      this.emit('vbat');
      return;
    }
    if (m.t === 'vcap' && this.state === 'capture') {
      if (m.s === 'start') return;
      if (this._t) this.cancel(this._t);
      this._t = null;
      if (m.s !== 'done' || !m.n) return this._fail('Captura a fost întreruptă.');
      const v = (x) => (Number.isFinite(x) ? this.volts(x) : null);
      const r = {
        min: v(m.min),
        tmin: m.tmin,
        max: v(m.max),
        avg: v(m.avg),
        v0: v(m.v0),
        v1: v(m.v1),
        n: m.n,
        ms: m.ms,
        env: Array.isArray(m.env) ? m.env.map((e) => (Array.isArray(e) ? [v(e[0]), v(e[1])] : null)) : [],
        at: Date.now(),
      };
      r.verdict = crankVerdict(r);
      this.results.crank = r;
      this._done();
    }
    if (m.t === 'err' && m.c === 'vcap' && this.state === 'capture') this._fail(m.m);
  }

  _done() {
    const id = this.step && this.step.id;
    this.state = 'idle';
    this.step = null;
    if (this.demo && id === 'rev') this.session.send('SIM thr=0').catch(() => {}); // demo: inapoi la ralanti
    this.emit('result', id, this.results[id]);
    this.emit('state', this.state);
  }

  _fail(msg) {
    this.stop(false);
    this.error = msg;
    this.emit('error', msg);
  }

  _set(s, dur = 0) {
    this.state = s;
    this.t0 = Date.now();
    this.tDur = dur;
    this.emit('state', s);
  }

  // Opreste pasul curent. finish = true: in demo simulatorul revine la ciclul automat.
  stop(finish = true) {
    for (const k of ['_t', '_t2']) {
      if (this[k]) this.cancel(this[k]);
      this[k] = null;
    }
    const wasCap = this.state === 'capture';
    this.state = 'idle';
    this.step = null;
    if (wasCap) this.session.send('VCAP STOP').catch(() => {}); // STOP ar opri si citirea live
    if (finish && this.demo) this.session.send('SIM thr=0 auto=1').catch(() => {});
    this.emit('state', this.state);
  }

  reset() {
    this.stop(false);
    this.results = {};
    this.error = null;
    this.emit('state', this.state);
  }

  progress() {
    if (!this.tDur || this.state === 'idle') return 0;
    return Math.max(0, Math.min(1, (Date.now() - this.t0) / this.tDur));
  }
}
