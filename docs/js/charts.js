// Componente grafice (SVG pentru carduri, canvas pentru graficele in timp real). Actualizari fara
// recrearea DOM-ului: fiecare componenta creeaza elementele o data si apoi doar le modifica.
import { clamp, fmt } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;
const el = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

function smoothPath(pts) {
  if (!pts.length) return '';
  if (pts.length < 3) return `M${pts.map((p) => p.join(' ')).join('L')}`;
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

// Valori medii pe intervale egale (ultimele `win` ms, `n` intervale). Intervalele goale -> null.
export function bucket(ring, now, win, n) {
  const out = new Array(n).fill(null);
  const cnt = new Array(n).fill(0);
  const t0 = now - win;
  ring.each(t0, now, (t, v) => {
    const i = Math.min(n - 1, Math.floor(((t - t0) / win) * n));
    out[i] = (out[i] || 0) + v;
    cnt[i]++;
  });
  for (let i = 0; i < n; i++) if (cnt[i]) out[i] /= cnt[i];
  return out;
}

// Linie subtire cu puncte (cardul "Puls motor").
export class LineChart {
  constructor(host, { w = 340, h = 128, labels = [], dots = 6 } = {}) {
    this.w = w;
    this.h = h;
    this.padB = labels.length ? 20 : 6;
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'spark', role: 'img' }, host);
    this.svg = svg;
    const gh = h - this.padB;
    for (let i = 0; i < 3; i++) el('line', { x1: 0, x2: w, y1: 6 + (i * (gh - 12)) / 2, y2: 6 + (i * (gh - 12)) / 2, stroke: 'var(--line-soft)', 'stroke-width': 1 }, svg);
    const gid = `lcg${++uid}`;
    this.area = el('path', { fill: `url(#${gid})`, opacity: 0.5 }, svg);
    const defs = el('defs', {}, svg);
    const g = el('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    el('stop', { offset: '0', 'stop-color': 'var(--ink-1)', 'stop-opacity': 0.12 }, g);
    el('stop', { offset: '1', 'stop-color': 'var(--ink-1)', 'stop-opacity': 0 }, g);
    this.path = el('path', { fill: 'none', stroke: 'var(--ink-1)', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    this.dots = [];
    for (let i = 0; i < dots; i++) this.dots.push(el('circle', { r: 3.2, fill: 'var(--card-a)', stroke: 'var(--ink-1)', 'stroke-width': 1.5, opacity: 0 }, svg));
    this.halo = el('circle', { r: 8, fill: 'var(--ink-1)', opacity: 0 }, svg);
    this.head = el('circle', { r: 4, fill: 'var(--ink-1)', opacity: 0 }, svg);
    labels.forEach((t, i) => {
      const x = (i / (labels.length - 1)) * (w - 12) + 6;
      const tx = el('text', { x, y: h - 5, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle' }, svg);
      tx.textContent = t;
    });
  }
  update(vals, min, max) {
    const { w } = this;
    const gh = this.h - this.padB;
    const n = vals.length;
    const real = vals.filter((v) => v !== null);
    if (!real.length) {
      this.path.setAttribute('d', '');
      this.area.setAttribute('d', '');
      this.dots.forEach((d) => d.setAttribute('opacity', 0));
      this.head.setAttribute('opacity', 0);
      this.halo.setAttribute('opacity', 0);
      return;
    }
    let lo = min ?? Math.min(...real);
    let hi = max ?? Math.max(...real);
    if (hi - lo < 1e-9) {
      hi += 1;
      lo -= 1;
    }
    const pts = [];
    vals.forEach((v, i) => {
      if (v === null) return;
      pts.push([6 + (i / (n - 1)) * (w - 12), 8 + (1 - clamp((v - lo) / (hi - lo), 0, 1)) * (gh - 16)]);
    });
    const d = smoothPath(pts);
    this.path.setAttribute('d', d);
    if (pts.length > 1) this.area.setAttribute('d', `${d}L${pts[pts.length - 1][0]} ${gh}L${pts[0][0]} ${gh}Z`);
    const step = Math.max(1, Math.floor((pts.length - 1) / this.dots.length));
    this.dots.forEach((c, k) => {
      const p = pts[k * step];
      if (!p || k * step >= pts.length - 1) return c.setAttribute('opacity', 0);
      c.setAttribute('cx', p[0]);
      c.setAttribute('cy', p[1]);
      c.setAttribute('opacity', 1);
    });
    const last = pts[pts.length - 1];
    for (const c of [this.head, this.halo]) {
      c.setAttribute('cx', last[0]);
      c.setAttribute('cy', last[1]);
    }
    this.head.setAttribute('opacity', 1);
    this.halo.setAttribute('opacity', 0.12);
  }
}

// Mini-grafic pentru listele de valori.
export class Spark {
  constructor(host, { w = 110, h = 28 } = {}) {
    this.w = w;
    this.h = h;
    this.svg = el('svg', { viewBox: `0 0 ${w} ${h}` }, host);
    this.path = el('path', { fill: 'none', stroke: 'var(--ink-2)', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }, this.svg);
  }
  update(vals) {
    const real = vals.filter((v) => v !== null);
    if (real.length < 2) return this.path.setAttribute('d', '');
    let lo = Math.min(...real);
    let hi = Math.max(...real);
    if (hi - lo < 1e-9) {
      hi += 1;
      lo -= 1;
    }
    const pts = [];
    vals.forEach((v, i) => {
      if (v !== null) pts.push([(i / (vals.length - 1)) * this.w, 2 + (1 - (v - lo) / (hi - lo)) * (this.h - 4)]);
    });
    this.path.setAttribute('d', `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`);
  }
}

// Inel de progres (pastila intunecata din hero, gogoasa).
export class Ring {
  constructor(host, { size = 38, stroke = 3.5, track = 'currentColor', trackOpacity = 0.2, color = 'currentColor' } = {}) {
    const r = (size - stroke) / 2;
    this.c = 2 * Math.PI * r;
    const svg = el('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` }, host);
    el('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: track, 'stroke-opacity': trackOpacity, 'stroke-width': stroke }, svg);
    this.arc = el('circle', {
      cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color, 'stroke-width': stroke, 'stroke-linecap': 'round',
      'stroke-dasharray': this.c, 'stroke-dashoffset': this.c, transform: `rotate(-90 ${size / 2} ${size / 2})`,
    }, svg);
    this.arc.style.transition = 'stroke-dashoffset .4s ease';
  }
  set(frac) {
    const f = Number.isFinite(frac) ? clamp(frac, 0, 1) : 0;
    this.arc.setAttribute('stroke-dashoffset', this.c * (1 - f));
  }
}

// Gogoasa cu segmente (real vs specificat).
export class Donut {
  constructor(host, { size = 150, stroke = 14 } = {}) {
    this.size = size;
    this.r = (size - stroke) / 2;
    this.c = 2 * Math.PI * this.r;
    const svg = el('svg', { width: '100%', height: '100%', viewBox: `0 0 ${size} ${size}` }, host);
    el('circle', { cx: size / 2, cy: size / 2, r: this.r, fill: 'none', stroke: 'var(--line-soft)', 'stroke-width': stroke }, svg);
    this.segs = [0, 1, 2].map(() =>
      el('circle', {
        cx: size / 2, cy: size / 2, r: this.r, fill: 'none', 'stroke-width': stroke, 'stroke-linecap': 'butt',
        'stroke-dasharray': `0 ${this.c}`, transform: `rotate(-90 ${size / 2} ${size / 2})`,
      }, svg),
    );
    this.segs[0].setAttribute('stroke', 'var(--ink-1)');
    this.segs[1].setAttribute('stroke', 'var(--ink-4)');
    this.segs[2].setAttribute('stroke', 'var(--bad)');
  }
  // fracs: [real, rest pana la specificat, depasire]
  set(fracs) {
    let acc = 0;
    const gap = 0.006;
    this.segs.forEach((s, i) => {
      const f = clamp(fracs[i] || 0, 0, 1);
      const len = Math.max(0, f - (f > 0.02 ? gap : 0)) * this.c;
      s.setAttribute('stroke-dasharray', `${len} ${this.c}`);
      s.setAttribute('stroke-dashoffset', -acc * this.c);
      acc += f;
    });
  }
}

// Bare pe fundal intunecat cu linii de grila punctate (cardul "Presiune rail").
export class Bars {
  constructor(host, { w = 320, h = 150, n = 24, dark = true } = {}) {
    this.w = w;
    this.h = h;
    this.n = n;
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'bars' }, host);
    const line = dark ? 'var(--on-dark-3)' : 'var(--line)';
    this.labels = [];
    for (let i = 0; i < 4; i++) {
      const y = 8 + (i * (h - 30)) / 3;
      el('line', { x1: 30, x2: w, y1: y, y2: y, stroke: line, 'stroke-opacity': dark ? 0.45 : 1, 'stroke-dasharray': '3 4', 'stroke-width': 1 }, svg);
      const t = el('text', { x: 0, y: y + 3.5, class: 'axis' }, svg);
      t.style.fill = dark ? 'var(--on-dark-3)' : '';
      this.labels.push(t);
    }
    const bw = (w - 34) / n;
    this.bw = bw;
    this.rects = [];
    this.ticks = [];
    for (let i = 0; i < n; i++) {
      const x = 34 + i * bw + bw * 0.18;
      this.rects.push(el('rect', { x, y: h - 22, width: bw * 0.64, height: 0, rx: Math.min(4, bw * 0.3), fill: dark ? 'var(--on-dark-1)' : 'var(--ink-1)', 'fill-opacity': dark ? 0.9 : 1 }, svg));
      this.ticks.push(el('rect', { x: x - 1, y: 0, width: bw * 0.64 + 2, height: 2, rx: 1, fill: dark ? 'var(--on-dark-2)' : 'var(--ink-3)', opacity: 0 }, svg));
    }
    this.xl = [el('text', { x: 34, y: h - 6, class: 'axis' }, svg), el('text', { x: w, y: h - 6, class: 'axis', 'text-anchor': 'end' }, svg)];
    for (const t of this.xl) if (dark) t.style.fill = 'var(--on-dark-3)';
    this.xl[0].textContent = '';
    this.xl[1].textContent = 'acum';
  }
  update(vals, spec, maxHint, leftLabel = '') {
    const real = vals.filter((v) => v !== null).concat((spec || []).filter((v) => v !== null));
    let max = Math.max(maxHint || 0, ...real, 1);
    const mag = 10 ** Math.floor(Math.log10(max));
    max = Math.ceil(max / (mag / 2)) * (mag / 2);
    const gh = this.h - 30;
    this.labels.forEach((t, i) => (t.textContent = fmt(max * (1 - i / 3), 0)));
    vals.forEach((v, i) => {
      const r = this.rects[i];
      const hh = v === null ? 0 : clamp(v / max, 0, 1) * gh;
      r.setAttribute('height', hh.toFixed(1));
      r.setAttribute('y', (8 + gh - hh).toFixed(1));
      const t = this.ticks[i];
      const s = spec ? spec[i] : null;
      if (s === null || s === undefined) t.setAttribute('opacity', 0);
      else {
        t.setAttribute('y', (8 + gh - clamp(s / max, 0, 1) * gh - 1).toFixed(1));
        t.setAttribute('opacity', 1);
      }
    });
    this.xl[0].textContent = leftLabel;
  }
}

// Grafic in timp real pe canvas (pagina Grafice): mai multe serii, fereastra de timp, cursor.
export class StripChart {
  constructor(host, { height = 160 } = {}) {
    this.cv = document.createElement('canvas');
    this.cv.style.height = `${height}px`;
    host.appendChild(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.series = [];
    this.hover = null;
    this.cv.addEventListener('pointermove', (e) => {
      const r = this.cv.getBoundingClientRect();
      this.hover = (e.clientX - r.left) / r.width;
    });
    this.cv.addEventListener('pointerleave', () => (this.hover = null));
  }
  draw(series, now, winMs, { min, max, dec = 0, unit = '' } = {}) {
    const cv = this.cv;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (!W || !H) return null;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const cs = getComputedStyle(document.documentElement);
    const ink1 = cs.getPropertyValue('--ink-1').trim();
    const ink3 = cs.getPropertyValue('--ink-3').trim();
    const ink4 = cs.getPropertyValue('--ink-4').trim();
    const line = cs.getPropertyValue('--line-soft').trim();
    const t0 = now - winMs;
    let lo = Infinity;
    let hi = -Infinity;
    const pts = series.map((s) => {
      const p = [];
      s.ring.each(t0, now, (t, v) => {
        p.push([t, v]);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      });
      return p;
    });
    if (!Number.isFinite(lo)) {
      lo = min ?? 0;
      hi = max ?? 1;
    }
    if (min !== undefined && min < lo) lo = Math.min(lo, min);
    if (max !== undefined && max > hi && hi - lo < (max - (min ?? 0)) * 0.15) hi = Math.max(hi, lo + (max - (min ?? 0)) * 0.15);
    const pad = (hi - lo) * 0.12 || 1;
    lo -= pad;
    hi += pad;
    const L = 44;
    const R = 8;
    const T = 8;
    const B = 18;
    const X = (t) => L + ((t - t0) / winMs) * (W - L - R);
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    c.font = '10.5px Inter, system-ui, sans-serif';
    c.fillStyle = ink4;
    c.strokeStyle = line;
    c.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const v = lo + ((hi - lo) * i) / 3;
      const y = Y(v);
      c.beginPath();
      c.setLineDash([3, 4]);
      c.moveTo(L, y);
      c.lineTo(W - R, y);
      c.stroke();
      c.setLineDash([]);
      c.textAlign = 'right';
      c.fillText(fmt(v, Math.abs(hi - lo) < 5 ? Math.max(dec, 1) : dec), L - 6, y + 3.5);
    }
    c.textAlign = 'left';
    c.fillText(`-${Math.round(winMs / 1000)} s`, L, H - 4);
    c.textAlign = 'right';
    c.fillText('acum', W - R, H - 4);
    series.forEach((s, k) => {
      const p = pts[k];
      if (p.length < 2) return;
      c.beginPath();
      c.lineWidth = s.width || 1.7;
      c.strokeStyle = s.color === 'muted' ? ink3 : ink1;
      c.setLineDash(s.dash ? [5, 4] : []);
      let prevT = null;
      for (const [t, v] of p) {
        const x = X(t);
        const y = Y(v);
        if (prevT === null || t - prevT > 3000) c.moveTo(x, y);
        else c.lineTo(x, y);
        prevT = t;
      }
      c.stroke();
      c.setLineDash([]);
    });
    let hv = null;
    if (this.hover !== null) {
      const x = L + this.hover * (W - L - R);
      if (x >= L && x <= W - R) {
        const t = t0 + ((x - L) / (W - L - R)) * winMs;
        c.strokeStyle = ink3;
        c.beginPath();
        c.moveTo(x, T);
        c.lineTo(x, H - B);
        c.stroke();
        hv = series.map((s) => {
          const r = s.ring.interp(t, 3000);
          return r ? r.v : null;
        });
        hv.forEach((v) => {
          if (v === null) return;
          c.fillStyle = ink1;
          c.beginPath();
          c.arc(x, Y(v), 3, 0, Math.PI * 2);
          c.fill();
        });
        hv.ago = now - t;
      }
    }
    return hv;
  }
}
