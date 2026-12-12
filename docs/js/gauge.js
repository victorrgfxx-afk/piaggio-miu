// Turometrul din panou (SVG): turatia pe arcul mare (zona rosie de la `redline`), clapeta pe arcul
// interior si turatia de ralanti ceruta de MIU (tinta) ca marcaj pe arc.

const A0 = 150; // grade, sens orar de la axa x (SVG are y in jos): stanga-jos
const SWEEP = 240;
const CX = 260;
const CY = 232;
const R = 196;
const R2 = 158;

const rad = (d) => (d * Math.PI) / 180;
const pt = (a, r) => [CX + r * Math.cos(rad(a)), CY + r * Math.sin(rad(a))];
const f = (n) => n.toFixed(1);

function arc(r, a0, a1) {
  const [x0, y0] = pt(a0, r);
  const [x1, y1] = pt(a1, r);
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
}

export class Gauge {
  constructor(host, { max = 10000, redline = 8500 } = {}) {
    this.max = max;
    this.redline = redline;
    const ang = (v) => A0 + (Math.max(0, Math.min(max, v)) / max) * SWEEP;
    this.ang = ang;
    let ticks = '';
    for (let v = 0; v <= max; v += 500) {
      const major = v % 1000 === 0;
      const [x0, y0] = pt(ang(v), R - 14 - (major ? 12 : 6));
      const [x1, y1] = pt(ang(v), R - 14);
      ticks += `<line class="g-tick ${major ? 'major' : ''}" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
      if (major) {
        const [lx, ly] = pt(ang(v), R - 46);
        ticks += `<text class="g-lbl" x="${f(lx)}" y="${f(ly + 4.5)}">${v / 1000}</text>`;
      }
    }
    host.innerHTML = `<svg class="gauge" viewBox="0 0 520 356" role="img" aria-label="Turație și clapetă">
      <path class="g-track" d="${arc(R, A0, A0 + SWEEP)}" stroke-width="16"/>
      <path class="g-red" d="${arc(R, ang(redline), A0 + SWEEP)}" stroke-width="16"/>
      <path class="g-val" data-g="val" d="${arc(R, A0, A0 + SWEEP)}" stroke-width="16" pathLength="100" stroke-dasharray="0 100"/>
      <path class="g-tps-track" d="${arc(R2 - 30, A0, A0 + SWEEP)}" stroke-width="7"/>
      <path class="g-tps" data-g="tps" d="${arc(R2 - 30, A0, A0 + SWEEP)}" stroke-width="7" pathLength="100" stroke-dasharray="0 100"/>
      ${ticks}
      <circle class="g-target" data-g="target" r="5.5" cx="-20" cy="-20"/>
      <text class="g-big" data-g="rpm" x="${CX}" y="${CY + 4}">—</text>
      <text class="g-unit" x="${CX}" y="${CY + 30}">rot/min</text>
      <text class="g-sub" data-g="sub" x="${CX}" y="${CY + 70}"></text>
      <text class="g-unit" x="${f(pt(A0 + SWEEP, R)[0] - 22)}" y="${f(pt(A0 + SWEEP, R)[1] + 30)}">×1000</text>
    </svg>`;
    this.svg = host.firstElementChild;
    this.el = {};
    this.svg.querySelectorAll('[data-g]').forEach((e) => (this.el[e.dataset.g] = e));
    this._last = {};
  }

  update({ rpm = null, tps = null, target = null, sub = '', stale = false } = {}) {
    const p = rpm === null ? 0 : (Math.max(0, Math.min(this.max, rpm)) / this.max) * 100;
    const t = tps === null ? 0 : Math.max(0, Math.min(100, tps));
    const set = (k, attr, v) => {
      if (this._last[k] !== v) {
        this._last[k] = v;
        if (attr === 'text') this.el[k].textContent = v;
        else this.el[k].setAttribute(attr, v);
      }
    };
    set('val', 'stroke-dasharray', `${p.toFixed(2)} 100`);
    set('tps', 'stroke-dasharray', `${t.toFixed(2)} 100`);
    set('rpm', 'text', rpm === null ? '—' : String(Math.round(rpm)));
    set('sub', 'text', sub);
    if (target !== null && Number.isFinite(target)) {
      const [x, y] = pt(this.ang(target), R + 15);
      set('target', 'cx', f(x));
      set('target', 'cy', f(y));
    } else {
      set('target', 'cx', '-20');
      set('target', 'cy', '-20');
    }
    this.svg.classList.toggle('stale', !!stale);
    this.el.val.style.stroke = rpm !== null && rpm >= this.redline ? 'var(--bad)' : '';
  }
}
