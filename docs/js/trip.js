// Parcursul (contorul de cursa): distanta, timpul in miscare, viteza medie si maxima, integrate din
// marimea „speed” (de la MIU / OBD sau, in lipsa, din GPS-ul telefonului). Se pastreaza intre sesiuni.
import { Emitter } from './util.js';

const KEY = 'pmiu.trip.v1';
const GAP = 5000; // ms: intre doua valori mai departate nu integram (legatura / semnalul s-a intrerupt)
const MOVING = 3; // km/h

function ls() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export class Trip extends Emitter {
  constructor({ model, storage = ls(), clock = () => Date.now() } = {}) {
    super();
    this.model = model;
    this.s = storage;
    this.clock = clock;
    this.d = this._load() || this._fresh();
    this._prev = null;
    this._dirty = false;
    this._savedAt = 0;
    if (model) model.on('metrics', (keys) => keys.includes('speed') && this.sample());
  }

  _fresh() {
    return { km: 0, movingMs: 0, maxKmh: 0, since: this.clock(), src: {} };
  }

  _load() {
    try {
      const v = JSON.parse((this.s && this.s.getItem(KEY)) || 'null');
      if (v && Number.isFinite(v.km) && Number.isFinite(v.movingMs) && Number.isFinite(v.maxKmh)) return { ...this._fresh(), ...v, src: v.src || {} };
    } catch {
      /* */
    }
    return null;
  }

  save() {
    if (!this.s) return;
    try {
      this.s.setItem(KEY, JSON.stringify(this.d));
      this._dirty = false;
      this._savedAt = this.clock();
    } catch {
      /* */
    }
  }

  // O valoare noua a vitezei: trapez intre ultimele doua valori.
  sample() {
    const m = this.model.metrics.get('speed');
    if (!m || m.v === null || !Number.isFinite(m.v)) return;
    const cur = { v: Math.max(0, m.v), at: m.at, src: m.src };
    const p = this._prev;
    this._prev = cur;
    if (!p || cur.at <= p.at || cur.at - p.at > GAP) return;
    const dt = cur.at - p.at;
    const v = (p.v + cur.v) / 2;
    if (v < MOVING) return;
    const km = (v * dt) / 3600000;
    this.d.km += km;
    this.d.movingMs += dt;
    this.d.maxKmh = Math.max(this.d.maxKmh, Math.min(p.v, cur.v)); // un singur varf (zgomot) nu conteaza
    const k = srcKey(cur.src);
    this.d.src[k] = (this.d.src[k] || 0) + km;
    this._dirty = true;
    if (this.clock() - this._savedAt > 15000) this.save();
    this.emit('change', this.d);
  }

  avgKmh() {
    return this.d.movingMs > 60000 ? this.d.km / (this.d.movingMs / 3600000) : null;
  }

  // de unde vine distanta: 'GPS', 'MIU', 'GPS + MIU' sau ''
  srcText() {
    const ks = Object.entries(this.d.src)
      .filter(([, km]) => km > 0.005)
      .map(([k]) => k);
    return ks.join(' + ');
  }

  reset() {
    this.d = this._fresh();
    this._prev = null;
    this.save();
    this.emit('change', this.d);
  }

  flush() {
    if (this._dirty) this.save();
  }
}

function srcKey(s) {
  if (!s) return '?';
  if (s.gps) return 'GPS';
  if (s.o !== undefined) return 'OBD';
  return 'MIU';
}
