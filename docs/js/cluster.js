// Ceasul de bord (SVG), in stilul bordurilor rotunde ale scuterelor clasice: vitezometru cu ac, butuc
// cu viteza in cifre, martori, fereastra LCD (turatie, ceas, parcurs) si doua semiluni jos: temperatura
// motorului (stanga) si tensiunea bateriei (dreapta). Doar desen: valorile si starile vin din pagina Bord.

const C = 200;
const A0 = 150; // grade, sens orar de la axa x (SVG are y in jos)
const SWEEP = 240;
const R_TICK = 171;
const R_LBL = 137;
const R_CRES = 170;
const SEG = 5; // grade pe segment (cu tot cu spatiu)

const rad = (d) => (d * Math.PI) / 180;
const pt = (a, r) => [C + r * Math.cos(rad(a)), C + r * Math.sin(rad(a))];
const f = (n) => n.toFixed(1);

function arc(r, a0, a1) {
  const [x0, y0] = pt(a0, r);
  const [x1, y1] = pt(a1, r);
  const sweep = a1 > a0 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${sweep} ${f(x1)} ${f(y1)}`;
}

// Martorii (pictograme desenate pentru aplicatie, 24 x 24, contur)
const LAMP_ICONS = {
  eng: '<path d="M8.5 5h6M11.5 5v2.5M5.5 9.5V8h10l2 2.5h1.5V9h1.5v7h-1.5v-1.5H17L15 17H8.5l-1.8-2H5.5v1.5H4V9.5z"/>',
  temp: '<path d="M11 4.5a1.5 1.5 0 0 1 3 0v8a3.2 3.2 0 1 1-3 0z"/><path d="M14 7h2.5M14 10h2.5"/><path d="M3.5 20.5c1.4-.9 2.8-.9 4.2 0s2.8.9 4.2 0 2.8-.9 4.2 0 2.8.9 4.2 0"/>',
  batt: '<path d="M3.5 8.5h17v10h-17z"/><path d="M6.5 8.5V6.5h3v2M14.5 8.5V6.5h3v2"/><path d="M6.5 13.5h3.4M14.2 13.5h3.4M15.9 11.8v3.4"/>',
  abs: '<circle cx="12" cy="12" r="7.6"/><path d="M4.2 5.6a10 10 0 0 0 0 12.8M19.8 5.6a10 10 0 0 1 0 12.8"/><text x="12" y="14.4" text-anchor="middle" font-size="6.4" font-weight="700" stroke="none" fill="currentColor">ABS</text>',
};
export const LAMPS = [
  ['eng', 'Martor motor (injecție)', 'amber'],
  ['temp', 'Temperatură motor', 'red'],
  ['batt', 'Încărcare baterie', 'red'],
  ['abs', 'ABS', 'amber'],
];

export class Cluster {
  constructor(host, { speedMax = 140, rpmMax = 10000, redline = 8500 } = {}) {
    this.host = host;
    this.speedMax = speedMax;
    this.rpmMax = rpmMax;
    this.redline = redline;
    this._last = {};
    this._render();
  }

  _ang(v) {
    return A0 + (Math.max(0, Math.min(this.speedMax, v)) / this.speedMax) * SWEEP;
  }

  _render() {
    const max = this.speedMax;
    const major = max > 160 ? 40 : 20;
    let ticks = '';
    for (let v = 0; v <= max; v += 5) {
      const a = this._ang(v);
      const big = v % major === 0;
      const mid = v % 10 === 0;
      const [x0, y0] = pt(a, R_TICK - (big ? 19 : mid ? 12 : 7));
      const [x1, y1] = pt(a, R_TICK);
      ticks += `<line class="cl-tick ${big ? 'big' : mid ? 'mid' : ''}" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
      if (big) {
        const [lx, ly] = pt(a, R_LBL);
        ticks += `<text class="cl-lbl" x="${f(lx)}" y="${f(ly + 6.5)}">${v}</text>`;
      }
    }
    // semilunile de jos: 8 segmente, crescand dinspre mijlocul de jos spre margini
    const seg = (a0, dir, cls) => {
      let s = '';
      for (let i = 0; i < 8; i++) {
        const s0 = a0 + dir * (i * SEG);
        const s1 = s0 + dir * (SEG - 0.8);
        s += `<path class="cl-seg ${cls}" data-s="${cls}${i}" d="${arc(R_CRES, Math.min(s0, s1), Math.max(s0, s1))}"/>`;
      }
      return s;
    };
    const lamps = LAMPS.map(
      ([k, name, tone]) =>
        `<g class="cl-lamp ${tone}" data-lamp="${k}"><title>${name}</title><g class="cl-ic" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LAMP_ICONS[k]}</g></g>`,
    ).join('');
    const nb = 20;
    let bars = '';
    for (let i = 0; i < nb; i++) {
      const x = 152 + i * 4.85;
      const red = ((i + 1) / nb) * this.rpmMax > this.redline;
      bars += `<rect class="cl-bar ${red ? 'red' : ''}" data-b="${i}" x="${f(x)}" y="${f(279 - i * 0.3)}" width="3.4" height="${f(5 + i * 0.3)}" rx="0.8"/>`;
    }
    const [tcx, tcy] = pt(125, 135);
    const [bcx, bcy] = pt(55, 135);
    const lbl = (a, r, t, dx = 0, dy = 0) => {
      const [x, y] = pt(a, r);
      return `<text class="cl-cres-l" x="${f(x + dx)}" y="${f(y + dy + 4)}">${t}</text>`;
    };
    this.host.innerHTML = `<svg class="cluster" viewBox="0 0 400 400" role="img" aria-label="Bord: viteză, turație, temperatură motor, baterie și martori">
      <defs>
        <linearGradient id="cl-chrome" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fdfdfd"/><stop offset="0.28" stop-color="#b9bdc3"/><stop offset="0.5" stop-color="#f2f3f4"/><stop offset="0.74" stop-color="#8d9298"/><stop offset="1" stop-color="#e9eaec"/>
        </linearGradient>
        <radialGradient id="cl-glass" cx="0.35" cy="0.22" r="0.8">
          <stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="cl-hub" cx="0.4" cy="0.32" r="0.75">
          <stop offset="0" class="cl-hub-a"/><stop offset="1" class="cl-hub-b"/>
        </radialGradient>
        <filter id="cl-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4"/></filter>
        <filter id="cl-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="cl-nsh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-opacity="0.35"/></filter>
      </defs>
      <circle class="cl-shadow" cx="${C}" cy="${C + 3}" r="197" filter="url(#cl-blur)"/>
      <circle cx="${C}" cy="${C}" r="197" fill="url(#cl-chrome)"/>
      <circle class="cl-rim" cx="${C}" cy="${C}" r="187"/>
      <circle class="cl-face" cx="${C}" cy="${C}" r="184"/>
      <path class="cl-track" d="${arc(R_TICK + 4, A0, A0 + SWEEP)}"/>
      ${ticks}
      ${seg(100, 1, 't')}${seg(80, -1, 'b')}
      ${lbl(100, 155, 'C')}${lbl(140 - 0.8, 155, 'H')}${lbl(80, 155, '−')}${lbl(40 + 0.8, 155, '+')}
      <text class="cl-side" data-k="cl-temp" x="${f(tcx)}" y="${f(tcy)}">—</text>
      <text class="cl-side-u" x="${f(tcx)}" y="${f(tcy + 12)}">°C</text>
      <text class="cl-side" data-k="cl-batt" x="${f(bcx)}" y="${f(bcy)}">—</text>
      <text class="cl-side-u" x="${f(bcx)}" y="${f(bcy + 12)}">V</text>
      ${lamps}
      <g class="cl-lcd">
        <rect class="cl-lcd-bg" x="146" y="266" width="108" height="56" rx="9"/>
        ${bars}
        <text class="cl-lcd-big" data-k="cl-rpm" x="151" y="302">----</text>
        <text class="cl-lcd-s end" x="249" y="302">rot/min</text>
        <text class="cl-lcd-clk" data-k="cl-clk" x="151" y="316">--:--</text>
        <text class="cl-lcd-clk end" data-k="cl-trip" x="249" y="316">— km</text>
      </g>
      <g transform="translate(${C} ${C})" filter="url(#cl-nsh)"><g class="cl-needle" data-k="cl-needle" style="transform: rotate(${A0}deg)">
        <path d="M44 -4.2L170 -1.3Q173 0 170 1.3L44 4.2Z"/>
      </g></g>
      <circle cx="${C}" cy="${C}" r="49" fill="url(#cl-hub)" class="cl-hub"/>
      <circle class="cl-hub-ring" cx="${C}" cy="${C}" r="49"/>
      <text class="cl-spd" data-k="cl-spd" x="${C}" y="${C + 12}">—</text>
      <text class="cl-spd-u" x="${C}" y="${C + 28}">km/h</text>
      <text class="cl-spd-src" data-k="cl-src" x="${C}" y="${C - 27}"></text>
      <circle cx="${C}" cy="${C}" r="184" fill="url(#cl-glass)" pointer-events="none"/>
    </svg>`;
    this.svg = this.host.firstElementChild;
    this.el = {};
    this.svg.querySelectorAll('[data-k]').forEach((e) => (this.el[e.dataset.k] = e));
    this.seg = {};
    this.svg.querySelectorAll('[data-s]').forEach((e) => (this.seg[e.dataset.s] = e));
    this.bars = [...this.svg.querySelectorAll('[data-b]')];
    this.lamps = {};
    this.svg.querySelectorAll('[data-lamp]').forEach((e) => (this.lamps[e.dataset.lamp] = e));
  }

  _txt(k, v) {
    if (this._last[k] !== v) {
      this._last[k] = v;
      this.el[k].textContent = v;
    }
  }

  // fr: 0..1 (sau null), redFrom: de la ce fractie segmentele sunt rosii (null = niciunul)
  _cres(cls, fr, { redFrom = null, alarm = false } = {}) {
    const n = fr === null ? 0 : Math.round(Math.max(0, Math.min(1, fr)) * 8);
    const key = `${cls}:${n}:${redFrom}:${alarm}`;
    if (this._last[cls] === key) return;
    this._last[cls] = key;
    for (let i = 0; i < 8; i++) {
      const e = this.seg[`${cls}${i}`];
      e.classList.toggle('on', i < n);
      e.classList.toggle('red', (redFrom !== null && (i + 0.5) / 8 >= redFrom) || (alarm && i < n));
    }
  }

  update(d) {
    // viteza: acul si cifrele din butuc
    const v = d.speed;
    const ang = v === null ? A0 : this._ang(v);
    const tr = `rotate(${ang.toFixed(1)}deg)`;
    if (this._last.tr !== tr) {
      this._last.tr = tr;
      this.el['cl-needle'].style.transform = tr;
    }
    this._txt('cl-spd', v === null ? '—' : String(Math.round(v)));
    this._txt('cl-src', d.speedSrc || '');
    this.svg.classList.toggle('stale', !!d.stale);

    // LCD: turatia (cifre + bargraf), ceasul, parcursul
    const rpm = d.rpm;
    this._txt('cl-rpm', rpm === null ? '----' : String(Math.round(rpm / 10) * 10));
    const nOn = rpm === null ? 0 : Math.round((Math.max(0, Math.min(this.rpmMax, rpm)) / this.rpmMax) * this.bars.length);
    if (this._last.nOn !== nOn) {
      this._last.nOn = nOn;
      this.bars.forEach((b, i) => b.classList.toggle('on', i < nOn));
    }
    this._txt('cl-clk', d.clock || '--:--');
    this._txt('cl-trip', d.trip || '— km');

    // semilunile
    const t = d.temp;
    this._txt('cl-temp', t === null ? '—' : `${Math.round(t)}°`);
    const tLo = 30;
    const tHi = 130;
    this._cres('t', t === null ? null : (t - tLo) / (tHi - tLo), { redFrom: d.tempWarn ? (d.tempWarn - tLo) / (tHi - tLo) : null, alarm: d.lamps && d.lamps.temp === 'red' });
    const b = d.batt;
    this._txt('cl-batt', b === null ? '—' : b.toLocaleString('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
    this._cres('b', b === null ? null : (b - 10.5) / (15 - 10.5), { alarm: d.lamps && d.lamps.batt === 'red' });

    // martorii: off · on (culoarea martorului) · blue (motor rece) · hidden (ABS fara modul ABS)
    const L = d.lamps || {};
    const vis = LAMPS.filter(([k]) => L[k] !== 'hidden').map(([k]) => k);
    const lay = vis.join(',');
    if (this._last.lay !== lay) {
      this._last.lay = lay;
      vis.forEach((k, i) => {
        const [x, y] = pt(270 + (i - (vis.length - 1) / 2) * 22, 92);
        this.lamps[k].setAttribute('transform', `translate(${f(x - 12)} ${f(y - 12)})`);
      });
    }
    for (const [k] of LAMPS) {
      const s = this.selfTestUntil > performance.now() ? 'on' : L[k] || 'off';
      if (this._last[`l-${k}`] === s) continue;
      this._last[`l-${k}`] = s;
      const e = this.lamps[k];
      e.classList.toggle('lit', s !== 'off' && s !== 'hidden');
      e.classList.toggle('blue', s === 'blue');
      e.classList.toggle('gone', s === 'hidden');
    }
  }

  // Verificarea martorilor si a acului, ca la punerea contactului.
  selfTest(ms = 1600) {
    this.selfTestUntil = performance.now() + ms;
    const n = this.el['cl-needle'];
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    n.classList.add('sweep');
    n.style.transform = `rotate(${A0 + SWEEP}deg)`;
    this._last.tr = '';
    setTimeout(() => {
      n.style.transform = `rotate(${A0}deg)`;
      setTimeout(() => n.classList.remove('sweep'), ms / 2);
    }, ms / 2);
  }
}
