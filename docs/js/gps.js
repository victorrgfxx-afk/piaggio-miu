// Viteza din GPS-ul telefonului (Geolocation API), pentru bord si parcurs cand MIU nu raporteaza viteza.
// Pozitia nu se salveaza si nu pleaca de pe telefon: din ea se pastreaza doar viteza (si ultimul punct,
// in memorie, ca sa calculam viteza pe browserele care nu o dau).
//
// coords.speed = componenta orizontala a vitezei, m/s, sau null (specificatia W3C Geolocation);
// coords.accuracy = raza de incertitudine a pozitiei, in metri.
import { Emitter } from './util.js';

export const GPS_ACC_MAX = 25; // m: fix-urile mai imprecise nu se folosesc
export const GPS_STILL = 3; // km/h: sub atat (zgomotul GPS-ului pe loc) afisam 0
const R_EARTH = 6371008.8; // m, raza medie

export function haversine(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Viteza (km/h) dintr-o pozitie, cu sau fara punctul anterior. null = nu se poate stabili inca.
export function speedFrom(cur, prev) {
  const sp = cur.speed;
  if (typeof sp === 'number' && Number.isFinite(sp) && sp >= 0) return sp * 3.6;
  if (!prev) return null;
  const dt = (cur.t - prev.t) / 1000;
  if (!(dt >= 0.8 && dt <= 10)) return null;
  const d = haversine(prev, cur);
  // o deplasare mai mica decat incertitudinea pozitiilor nu inseamna miscare
  return d > Math.max(cur.acc, prev.acc) ? (d / dt) * 3.6 : 0;
}

// state: off · asking (astept permisiunea / primul fix) · on · weak (semnal slab) · denied · unavailable
export class Gps extends Emitter {
  constructor({ model, geo, now = () => Date.now() } = {}) {
    super();
    this.model = model;
    this.geo = geo === undefined ? (typeof navigator !== 'undefined' && navigator.geolocation) || null : geo;
    this.now = now;
    this.state = this.geo ? 'off' : 'unavailable';
    this.fix = null; // {kmh, acc, at}
    this.acc = null;
    this._watch = null;
    this._last = null;
  }

  get running() {
    return this._watch !== null;
  }

  start() {
    if (!this.geo) {
      this._set('unavailable');
      return false;
    }
    if (this._watch !== null) return true;
    this._last = null;
    this._set('asking');
    this._watch = this.geo.watchPosition(
      (p) => this._pos(p),
      (e) => this._err(e),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    return true;
  }

  stop(state = 'off') {
    if (this._watch !== null && this.geo) this.geo.clearWatch(this._watch);
    this._watch = null;
    this._last = null;
    this.fix = null;
    if (this.model) this.model.gpsFix(null);
    this._set(this.geo ? state : 'unavailable');
  }

  _set(s) {
    if (this.state !== s) {
      this.state = s;
      this.emit('state', s);
    }
  }

  _err(e) {
    if (e && e.code === 1) return this.stop('denied'); // PERMISSION_DENIED
    this._set('weak'); // POSITION_UNAVAILABLE / TIMEOUT: watchPosition continua singur
  }

  _pos(p) {
    if (this._watch === null) return;
    const c = p.coords || {};
    const cur = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, speed: c.speed, t: Number.isFinite(p.timestamp) ? p.timestamp : this.now() };
    this.acc = Number.isFinite(cur.acc) ? cur.acc : null;
    if (!(cur.acc <= GPS_ACC_MAX) || !Number.isFinite(cur.lat) || !Number.isFinite(cur.lon)) {
      this._last = null;
      return this._set('weak');
    }
    let kmh = speedFrom(cur, this._last);
    this._last = { lat: cur.lat, lon: cur.lon, acc: cur.acc, t: cur.t };
    this._set('on');
    if (kmh === null) return;
    if (kmh < GPS_STILL) kmh = 0;
    this.fix = { kmh, acc: cur.acc, at: this.now() };
    if (this.model) this.model.gpsFix(kmh, cur.acc);
    this.emit('fix', this.fix);
  }
}
