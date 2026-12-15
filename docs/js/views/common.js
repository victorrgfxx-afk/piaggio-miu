// Ajutoare comune paginilor.
import { icon } from '../icons.js';
import { METRICS } from '../metrics.js';
import { esc, fmt } from '../util.js';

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

// Turatia "la ralanti": clapeta inchisa (bit MIU sau sub 2 %) si sub tinta + 700 rot/min.
export function atIdle(model) {
  const rpm = mval(model, 'rpm').v;
  const sp = mval(model, 'rpmIdleSp').v;
  if (rpm === null || sp === null || rpm < 300) return false;
  const closed = model.flag('fClosed');
  const tps = mval(model, 'tpsPct').v;
  const isClosed = closed && !closed.stale ? closed.v === 1 : tps !== null ? tps < 2 : false;
  return isClosed && rpm < sp + 700;
}

export function linkState(ctx) {
  const L = ctx.link;
  const s = ctx.model.st.s;
  if (!L) return 'off';
  if (L.state !== 'open') return 'opening';
  return s;
}

// Pasii autotestului interfetei (ktestVerdict): ✓ / ✕ / ! / — cu valoarea masurata si, la primul pas
// care nu trece, ce trebuie verificat.
export function ktestList(v) {
  if (!v) return '';
  return `<ul class="kt">${v.items
    .map((x) => {
      const st = x.skip ? 'skip' : x.warn ? 'warn' : x.ok ? 'ok' : 'bad';
      const ic = st === 'ok' ? icon('check', 14, 2.4) : st === 'bad' ? icon('x', 14, 2.4) : st === 'warn' ? icon('alert', 14, 2) : '—';
      const fix = (st === 'bad' || st === 'warn') && x.fix ? `<p>${esc(x.fix)}</p>` : '';
      return `<li class="${st}"><span class="kt-i">${ic}</span><div><div class="kt-h"><b>${esc(x.label)}</b><span class="num">${esc(x.value)}</span></div>${fix}</div></li>`;
    })
    .join('')}</ul>`;
}
