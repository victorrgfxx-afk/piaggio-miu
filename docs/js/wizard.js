// Asistentul din pagina Invatare: experimente ghidate (faza cu faza) care inregistreaza raspunsurile
// 21 xx si propun octetii candidati. In modul demo, asistentul comanda singur simulatorul (SIM ...),
// ca sa poti vedea tot procesul fara scuter. Fara DOM (ruleaza si in testele Node).
import { PhaseCapture, battCandidates, rpmCandidates, tempCandidates, tpsCandidates } from './learn.js';
import { Emitter } from './util.js';

const SAFETY = 'Scuterul pe cricul central, cu roata din spate liberă: peste ~3000 rot/min ambreiajul cuplează și roata se învârte.';

export const EXPERIMENTS = [
  {
    id: 'tps',
    title: 'Clapeta de accelerație',
    goal: 'Găsește octeții senzorului de clapetă și îi transformă în 0–100 %.',
    needs: 'Contact pus, motor oprit (MIU citește clapeta și fără motor pornit).',
    phases: [
      { id: 'closed', say: 'Lasă mânerul de accelerație liber (clapeta închisă).', sim: 'eng=0 thr=0', settle: 800, simSettle: 8000, dur: 3000 },
      { id: 'open', say: 'Rotește mânerul de accelerație până la capăt și ține-l așa.', sim: 'thr=100', settle: 800, simSettle: 1500, dur: 3000 },
    ],
    analyze: (c) => [{ key: 'tpsPct', title: 'Clapetă (%)', cands: tpsCandidates(c.closed, c.open) }],
  },
  {
    id: 'rpm',
    title: 'Turația motorului',
    goal: 'Găsește turația (rot/min): compară motorul oprit, ralantiul și o turație constantă.',
    needs: 'Contact pus. ' + SAFETY,
    safety: SAFETY,
    phases: [
      { id: 'off', say: 'Motor oprit, contact pus.', sim: 'eng=0', settle: 800, simSettle: 5000, dur: 2500 },
      { id: 'idle', say: 'Pornește motorul și lasă-l la ralanti, fără accelerație.', sim: 'eng=1 thr=0', settle: 3000, simSettle: 7000, dur: 4000 },
      { id: 'rev', say: 'Accelerează ușor și ține turația constantă, cam la un sfert de mâner (≈3000–4000 rot/min).', sim: 'thr=25', settle: 2000, simSettle: 4000, dur: 4000, warn: SAFETY },
    ],
    analyze: (c) => [{ key: 'rpm', title: 'Turație (rot/min)', cands: rpmCandidates(c.idle, c.rev, c.off) }],
  },
  {
    id: 'batt',
    title: 'Tensiunea bateriei',
    goal: 'Găsește tensiunea bateriei: motor oprit (≈12,5 V) față de motor pornit (alternatorul încarcă, ≈14 V).',
    needs: 'Opțional: un multimetru la bornele bateriei, pentru calibrare exactă. ' + SAFETY,
    safety: SAFETY,
    phases: [
      { id: 'off', say: 'Motor oprit, contact pus. (Opțional) măsoară tensiunea la bornele bateriei și scrie-o mai jos.', sim: 'eng=0', settle: 1000, simSettle: 8000, dur: 3000, ask: { key: 'v1', label: 'Tensiune măsurată, motor oprit (V)' } },
      { id: 'run', say: 'Pornește motorul și ține ≈3000 rot/min. (Opțional) măsoară din nou la borne.', sim: 'eng=1 thr=25', settle: 3000, simSettle: 8000, dur: 3000, ask: { key: 'v2', label: 'Tensiune măsurată, motor pornit (V)' }, warn: SAFETY },
    ],
    analyze: (c, o) => [{ key: 'batt', title: 'Baterie (V)', cands: battCandidates(c.off, c.run, { v1: num(o.v1), v2: num(o.v2) }) }],
  },
  {
    id: 'temp',
    title: 'Temperaturi (pornire la rece)',
    goal: 'Găsește temperatura motorului (crește constant la încălzire) și a aerului de admisie (rămâne aproape de temperatura de afară).',
    needs: 'Motor rece: oprit de câteva ore, ca să aibă temperatura aerului. Scrie temperatura de afară.',
    phases: [
      { id: 'trend', say: 'Pornește motorul și lasă-l la ralanti. Oprește înregistrarea după 3–5 minute, când temperatura motorului a crescut clar.', sim: 'amb=16 cold=1 eng=1 thr=0', settle: 500, simSettle: 500, dur: 300000, open: true, minDur: 60000, demoDur: 100000, ask: { key: 't0', label: 'Temperatura aerului acum (°C)' } },
    ],
    defaults: (w) => ({ t0: w.demo ? 16 : '' }),
    analyze: (c, o) => {
      const r = tempCandidates(c.trend, { t0: num(o.t0) });
      return [
        { key: 'eng', title: 'Temperatură motor (°C)', cands: r.eng },
        { key: 'iat', title: 'Temperatură aer admisie (°C)', cands: r.iat },
      ];
    },
  },
];

function num(v) {
  if (v === '' || v === null || v === undefined) return null;
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
}

export class Wizard extends Emitter {
  constructor({ model, session, demo = () => false }) {
    super();
    this.model = model;
    this.session = session;
    this.demoFn = demo;
    this.state = 'idle'; // idle | prep | settle | capture | done | error
    this.exp = null;
    this.i = 0;
    this.caps = {};
    this.opts = {};
    this.result = null;
    this.error = null;
    this.cap = null;
    this._t = null;
    this.t0 = 0;
    this.tDur = 0;
  }

  get demo() {
    return !!this.demoFn();
  }

  get phase() {
    return this.exp ? this.exp.phases[this.i] : null;
  }

  start(id, { auto } = {}) {
    this.cancel();
    const exp = EXPERIMENTS.find((e) => e.id === id);
    if (!exp) throw new Error(`experiment necunoscut: ${id}`);
    this.exp = exp;
    this.i = 0;
    this.caps = {};
    this.result = null;
    this.error = null;
    this.opts = exp.defaults ? exp.defaults(this) : {};
    this.auto = auto ?? this.demo;
    this._learnBefore = this.session.learn;
    this.session.setLearn(true);
    this.cap = new PhaseCapture(this.model);
    this._set('prep');
    if (this.auto) this._timer(() => this.go(), 1200);
  }

  // Utilizatorul a facut ce cere faza: (demo) comandam simulatorul, asteptam sa se aseze, inregistram.
  go() {
    if (this.state !== 'prep') return;
    const ph = this.phase;
    if (this.demo && ph.sim) this.session.send(`SIM ${ph.sim}`).catch(() => {});
    this._set('settle', this.demo ? ph.simSettle ?? ph.settle : ph.settle);
    this._timer(() => this._capture(), this.tDur);
  }

  _capture() {
    const ph = this.phase;
    this.cap.start(ph.id);
    const dur = ph.open && this.auto ? ph.demoDur ?? ph.minDur : ph.dur;
    this._set('capture', dur);
    this._timer(() => this.stopCapture(true), dur);
  }

  canStop() {
    const ph = this.phase;
    return this.state === 'capture' && (!ph.open || this.model.now() - this.t0 >= ph.minDur);
  }

  stopCapture(force = false) {
    if (this.state !== 'capture' || (!force && !this.canStop())) return false;
    this._clear();
    const c = this.cap.stop();
    if (!c || !c.samples.size) return this._fail('Nu am primit niciun răspuns 21 xx în timpul înregistrării. Verifică legătura și că ECU-ul are identificatori găsiți (Scanează).');
    this.caps[this.phase.id] = c;
    if (this.i + 1 < this.exp.phases.length) {
      this.i++;
      this._set('prep');
      if (this.auto) this._timer(() => this.go(), 900);
    } else this._finish();
    return true;
  }

  // Candidatii pe datele de pana acum (pentru faza deschisa: incalzirea motorului).
  peek() {
    if (this.state !== 'capture' || !this.cap || !this.cap.cur) return null;
    try {
      return this.exp.analyze({ ...this.caps, [this.phase.id]: this.cap.cur }, this.opts);
    } catch {
      return null;
    }
  }

  progress() {
    const el = this.model.now() - this.t0;
    return { state: this.state, i: this.i, n: this.exp ? this.exp.phases.length : 0, el, dur: this.tDur, frac: this.tDur ? Math.min(1, el / this.tDur) : 0, samples: this.cap ? this.cap.count() : 0 };
  }

  setOpt(k, v) {
    this.opts[k] = v;
  }

  // Recalculeaza candidatii (ex. dupa ce ai scris tensiunile masurate).
  reanalyze() {
    if (this.state !== 'done') return null;
    this.result = this.exp.analyze(this.caps, this.opts);
    this.emit('change', this.state);
    return this.result;
  }

  cancel() {
    this._clear();
    const was = this.state;
    if (this.cap) {
      this.cap.destroy();
      this.cap = null;
    }
    if (was !== 'idle' && was !== 'done' && was !== 'error') this._restore();
    this.state = 'idle';
    this.exp = null;
    if (was !== 'idle') this.emit('change', this.state);
  }

  _finish() {
    try {
      this.result = this.exp.analyze(this.caps, this.opts);
    } catch (e) {
      return this._fail(`Analiza a eșuat: ${e.message}`);
    }
    if (this.cap) {
      this.cap.destroy();
      this.cap = null;
    }
    this._restore();
    this._set('done');
    return true;
  }

  _fail(msg) {
    this.error = msg;
    if (this.cap) {
      this.cap.destroy();
      this.cap = null;
    }
    this._restore();
    this._set('error');
    return false;
  }

  _restore() {
    this.session.setLearn(!!this._learnBefore);
    if (this.demo) this.session.send('SIM auto=1').catch(() => {});
  }

  _set(s, dur = 0) {
    this.state = s;
    this.t0 = this.model.now();
    this.tDur = dur;
    this.emit('change', s);
  }

  _timer(fn, ms) {
    this._clear();
    this._t = this.session.schedule(() => {
      this._t = null;
      fn();
    }, ms);
  }

  _clear() {
    if (this._t) this.session.cancel(this._t);
    this._t = null;
  }
}
