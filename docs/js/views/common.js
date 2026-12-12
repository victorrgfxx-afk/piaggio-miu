// Ajutoare comune paginilor.
import { METRICS } from '../metrics.js';
import { fmt } from '../util.js';

export function refs(root) {
  const r = {};
  root.querySelectorAll('[data-k]').forEach((e) => {
    r[e.dataset.k] = e;
  });
  return r;
}

export function mval(model, key) {
  const m = model.metric(key);
  if (!m || m.v === null) return { v: null, txt: '—', stale: true, src: null };
  const d = METRICS[key];
  return { v: m.v, txt: fmt(m.v, d.dec), stale: m.stale, src: m.src };
}

export function setVal(el, model, key, dec) {
  const m = mval(model, key);
  const t = dec === undefined ? m.txt : m.v === null ? '—' : fmt(m.v, dec);
  if (el.textContent !== t) el.textContent = t;
  el.classList.toggle('stale', m.v !== null && m.stale);
  el.classList.toggle('na', m.v === null);
  return m;
}

export function pct(v, lo, hi) {
  if (v === null || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
}

export function setBar(el, p) {
  const w = `${p.toFixed(1)}%`;
  if (el.style.width !== w) el.style.width = w;
}

export function linkState(ctx) {
  const L = ctx.link;
  const s = ctx.model.st.s;
  if (!L) return 'off';
  if (L.state !== 'open') return 'opening';
  return s;
}
