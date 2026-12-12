// Utilitare comune (fara DOM in partea de sus: modulele de date se testeaza si in Node).

export class Emitter {
  constructor() {
    this._h = new Map();
  }
  on(ev, fn) {
    if (!this._h.has(ev)) this._h.set(ev, new Set());
    this._h.get(ev).add(fn);
    return () => this._h.get(ev)?.delete(fn);
  }
  emit(ev, ...args) {
    const s = this._h.get(ev);
    if (!s) return;
    for (const fn of [...s]) {
      try {
        fn(...args);
      } catch (e) {
        console.error(`[${ev}]`, e);
      }
    }
  }
}

// Buffer circular de (timp, valoare) pentru istoric / grafice.
export class Ring {
  constructor(cap = 6000) {
    this.cap = cap;
    this.t = new Float64Array(cap);
    this.v = new Float64Array(cap);
    this.n = 0;
    this.i = 0;
  }
  push(t, v) {
    this.t[this.i] = t;
    this.v[this.i] = v;
    this.i = (this.i + 1) % this.cap;
    if (this.n < this.cap) this.n++;
  }
  get length() {
    return this.n;
  }
  at(k) {
    // k = 0 cel mai vechi
    const j = (this.i - this.n + k + this.cap) % this.cap;
    return [this.t[j], this.v[j]];
  }
  last() {
    if (!this.n) return null;
    const j = (this.i - 1 + this.cap) % this.cap;
    return [this.t[j], this.v[j]];
  }
  clear() {
    this.n = 0;
    this.i = 0;
  }
  // Valori din [t0, t1]; apelanta primeste (t, v).
  each(t0, t1, fn) {
    for (let k = 0; k < this.n; k++) {
      const [t, v] = this.at(k);
      if (t < t0) continue;
      if (t > t1) break;
      fn(t, v);
    }
  }
  // Interpolare liniara la momentul t. maxGap: distanta maxima (ms) intre esantioane folosite.
  // Rezultat: {v, d} (d = |diferenta| intre cele doua esantioane) sau null.
  interp(t, maxGap) {
    if (!this.n) return null;
    let lo = 0;
    let hi = this.n - 1;
    const [tFirst] = this.at(lo);
    const [tLast, vLast] = this.at(hi);
    if (t > tLast) return t - tLast <= maxGap / 2 ? { v: vLast, d: 0, edge: true } : null;
    if (t < tFirst) return null;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at(mid)[0] <= t) lo = mid;
      else hi = mid;
    }
    const [ta, va] = this.at(lo);
    const [tb, vb] = this.at(hi);
    if (t === ta) return { v: va, d: 0 };
    if (tb - ta > maxGap) return null;
    const f = tb === ta ? 0 : (t - ta) / (tb - ta);
    return { v: va + (vb - va) * f, d: Math.abs(vb - va) };
  }
  // Ca interp(), dar doar intre doua esantioane reale: 'wait' daca t e dupa ultimul esantion
  // (valoarea de referinta pentru t inca nu se cunoaste - nu o ghicim tinand-o constanta).
  bracket(t, maxGap) {
    if (!this.n || t > this.at(this.n - 1)[0]) return 'wait';
    return this.interp(t, maxGap);
  }
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const nfCache = new Map();
export function fmt(v, dec = 0) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  let nf = nfCache.get(dec);
  if (!nf) {
    nf = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    nfCache.set(dec, nf);
  }
  const s = nf.format(v);
  return s === '-0' ? '0' : s;
}

export function hexToBytes(hex) {
  const out = [];
  const s = String(hex || '').replace(/[^0-9a-f]/gi, '');
  for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 16));
  return out;
}

export const hex2 = (b) => b.toString(16).toUpperCase().padStart(2, '0');
export const hex4 = (w) => w.toString(16).toUpperCase().padStart(4, '0');
export const bytesToHex = (arr, sep = ' ') => Array.from(arr, hex2).join(sep);

export function asciiOf(bytes) {
  return Array.from(bytes, (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '·')).join('');
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function debounce(fn, ms) {
  let t = null;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export function timeStr(d = new Date()) {
  return d.toLocaleTimeString('ro-RO', { hour12: false });
}

export function dateTimeStr(ms) {
  const d = new Date(ms);
  return `${d.toLocaleDateString('ro-RO')} ${d.toLocaleTimeString('ro-RO', { hour12: false, hour: '2-digit', minute: '2-digit' })}`;
}

export function durStr(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h) return `${h} h ${m % 60} min`;
  if (m) return `${m} min ${s % 60} s`;
  return `${s} s`;
}
