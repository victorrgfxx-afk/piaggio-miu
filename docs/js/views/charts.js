import { StripChart } from '../charts.js';
import { icon } from '../icons.js';
import { METRICS } from '../metrics.js';
import { esc, fmt } from '../util.js';

// [marime, punctat] — punctat = valoarea ceruta / de referinta
const PRESETS = {
  rpm: { title: 'Turație și țintă ralanti', series: [['rpm'], ['rpmIdleSp', true]] },
  tps: { title: 'Clapetă', series: [['tpsPct']] },
  inj: { title: 'Timp de injecție', series: [['inj']] },
  lambda: { title: 'Sondă lambda', series: [['lambdaV']] },
  corr: { title: 'Corecție lambda și autoadaptare', series: [['lambdaCorr'], ['lamAdapt', true]] },
  temps: { title: 'Temperaturi: motor și ulei', series: [['eng'], ['oil', true]] },
  adv: { title: 'Avans aprindere', series: [['adv']] },
  batt: { title: 'Baterie', series: [['batt']] },
};

export default {
  id: 'grafice',
  label: 'Grafice',
  icon: 'chart',
  section: 'diag',
  eyebrow: 'Evoluție în timp',
  title: 'Vezi cum respiră motorul.',
  sub: 'Linia plină = valoarea actuală, linia punctată = ținta (ex. ralantiul cerut de MIU) sau mărimea pereche. Treci cu degetul / mouse-ul peste grafic pentru valori exacte.',

  mount(root, ctx) {
    const { model, settings } = ctx;
    let win = 30000;
    let paused = false;
    let frozenNow = 0;
    const list = [...(settings.charts || Object.keys(PRESETS))].filter((k) => PRESETS[k]);
    for (const k of settings.pins || []) if (METRICS[k]) list.push(`pin:${k}`);
    const preset = (k) => (k.startsWith('pin:') ? { title: METRICS[k.slice(4)].name, series: [[k.slice(4)]] } : PRESETS[k]);
    root.innerHTML = `<div class="btns" style="margin-bottom:var(--gap);align-items:center">
        <div class="seg" data-win>${[
          [30000, '30 s'],
          [120000, '2 min'],
          [600000, '10 min'],
        ]
          .map(([v, l]) => `<button data-w="${v}" class="${v === win ? 'on' : ''}">${l}</button>`)
          .join('')}</div>
        <button class="btn sm" data-pause>${icon('stop', 14)} Pauză</button>
        <button class="btn sm" data-cfg>${icon('sliders', 14)} Grafice afișate</button>
      </div>
      <div class="grid">${list
        .map((k) => `<article class="card chart-card s6" data-ch="${k}"><div class="chart-head"><b>${esc(preset(k).title)}</b><div class="chart-vals" data-vals></div></div><div data-cv></div></article>`)
        .join('')}</div>`;

    const items = [...root.querySelectorAll('[data-ch]')].map((el) => ({ el, p: preset(el.dataset.ch), sc: new StripChart(el.querySelector('[data-cv]'), { height: 170 }), vals: el.querySelector('[data-vals]') }));

    root.querySelectorAll('[data-w]').forEach((b) =>
      b.addEventListener('click', () => {
        win = +b.dataset.w;
        root.querySelectorAll('[data-w]').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    const pb = root.querySelector('[data-pause]');
    pb.addEventListener('click', () => {
      paused = !paused;
      frozenNow = model.now();
      pb.innerHTML = paused ? `${icon('play', 14)} Continuă` : `${icon('stop', 14)} Pauză`;
    });
    root.querySelector('[data-cfg]').addEventListener('click', async () => {
      const cur = new Set(settings.charts || Object.keys(PRESETS));
      const v = await ctx.modal({
        title: 'Grafice afișate',
        body: `<div>${Object.entries(PRESETS)
          .map(([k, p]) => `<label class="opt"><span><b>${esc(p.title)}</b></span><span class="switch"><input type="checkbox" value="${k}" ${cur.has(k) ? 'checked' : ''}><i></i></span></label>`)
          .join('')}</div><p class="muted" style="margin-top:12px">Parametrii fixați din „Parametri live” apar sub aceste grafice.</p>`,
        actions: [
          { label: 'Renunță', value: null },
          { label: 'Salvează', kind: 'dark', value: (box) => [...box.querySelectorAll('input:checked')].map((i) => i.value) },
        ],
      });
      if (v) {
        settings.charts = v;
        ctx.save();
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
    });

    let alive = true;
    const draw = () => {
      if (!alive) return;
      const now = paused ? frozenNow : model.now();
      for (const it of items) {
        const series = it.p.series.map(([key, dash]) => ({ ring: model.metrics.get(key).hist, dash, color: dash ? 'muted' : 'ink' }));
        const m0 = METRICS[it.p.series[0][0]];
        const hv = it.sc.draw(series, now, win, { min: m0.min, max: m0.max, dec: m0.dec });
        const parts = it.p.series.map(([key, dash], i) => {
          const m = METRICS[key];
          const v = hv ? hv[i] : model.metric(key).v;
          return `<span><i class="sw ${dash ? 'dash' : ''}"></i>${esc(m.short || m.name)} <b>${v === null || v === undefined ? '—' : fmt(v, m.dec)}</b> ${esc(m.unit)}</span>`;
        });
        if (hv && hv.ago !== undefined) parts.push(`<span>acum ${fmt(hv.ago / 1000, 1)} s</span>`);
        const html = parts.join('');
        if (it.vals.dataset.h !== html) {
          it.vals.innerHTML = html;
          it.vals.dataset.h = html;
        }
      }
      setTimeout(() => requestAnimationFrame(draw), 66);
    };
    draw();
    return {
      update() {},
      destroy() {
        alive = false;
      },
    };
  },
};
