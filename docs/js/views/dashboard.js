import { Bars, Donut, LineChart, Ring, bucket } from '../charts.js';
import { Gauge } from '../gauge.js';
import { icon } from '../icons.js';
import { FLAGS, srcLabel } from '../metrics.js';
import { fmt } from '../util.js';
import { linkState, mval, pct, refs, setBar, setVal } from './common.js';

const arrow = icon('arrow', 15, 1.9);

function stat(key, title, unit, dark = false, href = '#/live') {
  return `<article class="card stat s3 ${dark ? 'dark' : ''}" data-stat="${key}">
    <div class="card-h"><span class="card-t">${title}</span><a class="arrow-chip" href="${href}" aria-label="Detalii">${arrow}</a></div>
    <div class="big num"><span data-k="${key}-v">—</span><small data-k="${key}-u">${unit}</small></div>
    <div class="stat-foot"><div><span class="delta num" data-k="${key}-d">—</span> <span class="card-sub" data-k="${key}-s"></span></div><div class="bar"><i data-k="${key}-b"></i></div></div>
  </article>`;
}

const TEMPS = [
  ['eng', 'Motor', -20, 130],
  ['oil', 'Ulei motor', -20, 150],
  ['iat', 'Aer admisie', -20, 70],
];

const TILES = [
  ['speed', 'Viteză', 'gauge', 'km/h'],
  ['batt', 'Baterie', 'battery', 'V'],
  ['baro', 'Atmosferică', 'mountain', 'mbar'],
  ['stepper', 'Stepper ralanti', 'sliders', 'pași'],
  ['hours', 'Ore motor', 'clock', 'h'],
  ['starts', 'Porniri', 'key', ''],
];

// Turatia "la ralanti": clapeta inchisa (bit MIU sau sub 2 %) si sub tinta + 700 rot/min.
function atIdle(model) {
  const rpm = mval(model, 'rpm').v;
  const sp = mval(model, 'rpmIdleSp').v;
  if (rpm === null || sp === null || rpm < 300) return false;
  const closed = model.flag('fClosed');
  const tps = mval(model, 'tpsPct').v;
  const isClosed = closed && !closed.stale ? closed.v === 1 : tps !== null ? tps < 2 : false;
  return isClosed && rpm < sp + 700;
}

export default {
  id: 'panou',
  label: 'Panou',
  icon: 'grid',
  section: 'diag',
  eyebrow: 'Date live · Magneti Marelli MIU',
  title: 'Scuterul tău, în timp real.',
  sub(ctx) {
    const s = linkState(ctx);
    const m = ctx.model;
    if (s === 'off') return 'Conectează interfața PiaggioMIU prin Bluetooth sau USB — sau încearcă modul demo, cu firmware-ul real rulând în browser.';
    if (s === 'opening') return 'Deschid legătura cu interfața…';
    if (s === 'idle') return 'Interfața răspunde. Pune contactul și conectează MIU-ul.';
    if (s === 'connecting') return 'Caut MIU-ul pe linia K (KWP2000 fast-init / 5 baud, adrese 10 / 11 / 12 / 33). Prima detecție poate dura până la ~30 s.';
    if (s === 'info') return 'Identific calculatorul (1A 80…9F) și aleg profilul…';
    if (s === 'scanning') return ctx.session.phase === 'discover' ? 'ECU nou: caut identificatorii de date 21 01…FE (o singură dată, ~10–60 s).' : 'Scanare în curs…';
    if (s === 'error') return 'MIU nu răspunde. Verifică contactul, masa și linia K — detalii în Ajutor › Depanare.';
    if (s === 'lost') return 'Legătura cu MIU s-a pierdut — reconectez automat.';
    const p = m.profile;
    const nf = p ? Object.values(p.lids || {}).reduce((a, L) => a + (L.fields || []).length, 0) : 0;
    const prof = p ? `profil „${p.name}”${nf ? '' : ' (nemapat încă)'}` : 'fără profil';
    if (s === 'polling') return `${m.st.link} · ${fmt(m.stat.hz || 0, 1)} citiri/s · ${prof}`;
    return `Conectat: ${m.st.link} · ${prof}.`;
  },

  mount(root, ctx) {
    const { model, settings } = ctx;
    root.innerHTML = `<div class="grid">
      <article class="card hero s8">
        <div class="hero-stage">
          <div class="hero-tag"><span class="chip"><i data-k="dot"></i><span data-k="sttxt">Deconectat</span></span><span class="chip" data-k="srcchip" hidden></span></div>
          <div class="gauge-stage" data-k="gauge"></div>
        </div>
        <div class="hero-bar">
          <button class="pill" data-k="main"><span data-k="maintxt">Conectare</span><span class="go" data-k="mainic">${arrow}</span></button>
          <button class="pill dark" data-k="ipill" aria-label="Ralanti actual față de țintă">
            <span class="ring-wrap" data-k="ring"><span class="num" data-k="ringtxt">—</span></span>
            <span class="pill-txt"><span class="num" data-k="iptxt">Ralanti — / — rot/min</span><small>actual / țintă MIU</small></span>
            <span class="go">${arrow}</span>
          </button>
        </div>
      </article>

      <article class="card pulse s4">
        <div class="card-h"><span class="eyebrow">Puls motor</span><a class="arrow-chip" href="#/grafice" aria-label="Grafice">${arrow}</a></div>
        <div class="big num" data-k="rpm">—</div>
        <div class="card-sub">rot/min · ultimele 60 s</div>
        <div data-k="line"></div>
        <div class="legend">
          <div class="legend-row"><span>Ralanti țintă</span><b class="num" data-k="l1">—</b><div class="bar soft"><i data-k="l1b"></i></div></div>
          <div class="legend-row"><span>Clapetă</span><b class="num" data-k="l2">—</b><div class="bar"><i data-k="l2b"></i></div></div>
          <div class="legend-row"><span>Umplere injector</span><b class="num" data-k="l3">—</b><div class="bar"><i data-k="l3b"></i></div></div>
        </div>
      </article>

      ${stat('tps', 'Clapetă accelerație', '%')}
      ${stat('idle', 'Ralanti: actual vs țintă', 'rot/min', true, '#/grafice')}
      ${stat('inj', 'Injecție (benzină)', 'ms', false, '#/grafice')}
      ${stat('oil', 'Temperatură ulei', '°C')}

      <article class="card bottom s4">
        <div class="card-h"><span class="card-t">Temperaturi</span><a class="arrow-chip" href="#/live" aria-label="Toate">${arrow}</a></div>
        <div class="rows">
          ${TEMPS.map(([k, n]) => `<div class="row"><span class="name">${n}</span><span class="val num"><span data-k="t-${k}">—</span> °C</span><div class="bar"><i data-k="t-${k}-b"></i></div></div>`).join('')}
        </div>
        <div class="card-sub" data-k="tnote" style="margin-top:10px"></div>
      </article>

      <article class="card bottom s4">
        <div class="card-h"><span class="card-t">Amestec — sondă lambda</span><a class="arrow-chip" href="#/grafice" aria-label="Grafic">${arrow}</a></div>
        <div class="donut-wrap">
          <div class="donut" data-k="donut"><div class="c"><div><b class="num" data-k="dv">—</b><span>mV</span></div></div></div>
          <div class="keys">
            <div class="key"><i></i><span>Tensiune</span><b class="num" data-k="k1">—</b></div>
            <div class="key"><i style="background:var(--ink-4)"></i><span>Corecție λ</span><b class="num" data-k="k2">—</b></div>
            <div class="key"><i style="background:transparent;border:1px solid var(--ink-4)"></i><span>Adaptare λ</span><b class="num" data-k="k3">—</b></div>
            <div class="key"><i style="background:var(--ok)"></i><span>Reglaj</span><b data-k="k4">—</b></div>
          </div>
        </div>
      </article>

      <article class="card dark bottom s4">
        <div class="card-h"><span class="card-t">Avans aprindere</span><span class="muted num" data-k="advsub"></span></div>
        <div class="big num" style="font-size:34px;margin-top:10px"><span data-k="adv">—</span><small>° RAC</small></div>
        <div data-k="bars"></div>
      </article>

      <article class="card s12"><div class="card-h"><span class="card-t">Stări raportate de MIU</span><span class="card-sub" data-k="flagsub"></span></div>
        <div class="flags" data-k="flags" style="margin-top:12px"></div>
      </article>

      ${TILES.map(([k, n, ic, u]) => `<article class="card tile s2"><span class="tic">${icon(ic, 16)}</span><span class="tl">${n}</span><span class="tv num"><span data-k="tile-${k}">—</span><small>${u}</small></span></article>`).join('')}
    </div>`;

    const r = refs(root);
    const gauge = new Gauge(r.gauge, { max: Math.max(9000, Math.ceil(((settings.redline || 8500) + 1000) / 1000) * 1000), redline: settings.redline || 8500 });
    const ring = new Ring(r.ring, { size: 38, stroke: 3.5 });
    const line = new LineChart(r.line, { w: 340, h: 128, labels: ['-60 s', '-45', '-30', '-15', 'acum'], dots: 6 });
    const donut = new Donut(r.donut, { size: 150, stroke: 14 });
    const bars = new Bars(r.bars, { w: 320, h: 150, n: 24, dark: true });

    r.main.addEventListener('click', async () => {
      const s = linkState(ctx);
      try {
        if (s === 'off') return ctx.connect();
        if (s === 'idle' || s === 'error') return await ctx.send(ctx.session.connectCmd());
        if (s === 'polling' || s === 'lost') return await ctx.stopPoll();
        if (s === 'connected') return await ctx.startPoll();
      } catch (e) {
        ctx.toast(e.message, 'bad');
      }
    });
    r.ipill.addEventListener('click', () => ctx.go('grafice'));

    const flagKeys = Object.keys(FLAGS);
    let lastFlags = '';

    const update = () => {
      const s = linkState(ctx);
      const st = {
        off: ['Deconectat', '', 'Conectare', 'arrow'],
        opening: ['Deschid legătura…', 'busy', 'Aștept…', 'arrow'],
        idle: ['Interfață conectată', 'ok', 'Conectează MIU', 'arrow'],
        connecting: ['Caut MIU…', 'busy', 'Caut MIU…', 'refresh'],
        connected: ['MIU conectat', 'ok', 'Pornește citirea', 'play'],
        polling: ['Citire live', 'ok', 'Oprește citirea', 'stop'],
        scanning: ['Caut identificatori', 'busy', 'Scanare…', 'refresh'],
        info: ['Identificare ECU', 'busy', 'Identificare…', 'refresh'],
        lost: ['MIU pierdut — reconectez', 'warn', 'Oprește', 'stop'],
        error: ['MIU nu răspunde', 'bad', 'Reîncearcă', 'refresh'],
      }[s] || [s, '', 'Conectare', 'arrow'];
      r.dot.className = st[1];
      r.sttxt.textContent = st[0];
      r.maintxt.textContent = st[2];
      if (r.mainic.dataset.ic !== st[3]) {
        r.mainic.innerHTML = icon(st[3], 16, 2);
        r.mainic.dataset.ic = st[3];
      }
      r.main.disabled = ['connecting', 'opening', 'scanning', 'info'].includes(s);
      r.srcchip.hidden = !ctx.link;
      if (ctx.link) r.srcchip.textContent = model.st.demo ? 'DEMO — date simulate' : model.st.link || ctx.link.label;

      const rpm = mval(model, 'rpm');
      const sp = mval(model, 'rpmIdleSp');
      const tps = mval(model, 'tpsPct');
      const duty = mval(model, 'duty');
      const idle = atIdle(model);

      // turometru
      gauge.update({
        rpm: rpm.v,
        tps: tps.v,
        target: sp.v,
        stale: rpm.stale,
        // scurt: intre capetele arcului interior incap ~200 px (tinta de ralanti e in pastila de jos si ca punct pe arc)
        sub: rpm.v === null ? (model.connected() ? (model.profile ? 'turație nemapată — vezi Învățare' : 'fără profil — vezi Învățare') : '') : `clapetă ${tps.v === null ? '—' : fmt(tps.v, 0)} %`,
      });

      // ralanti: actual vs tinta
      const ratio = idle && sp.v > 0 ? rpm.v / sp.v : null;
      ring.set(ratio === null ? 0 : Math.min(1, ratio));
      r.ringtxt.textContent = ratio !== null ? `${Math.round(ratio * 100)}` : '—';
      r.iptxt.textContent = `Ralanti ${idle ? fmt(rpm.v, 0) : '—'} / ${sp.v === null ? '—' : fmt(sp.v, 0)} rot/min`;

      // puls
      setVal(r.rpm, model, 'rpm');
      const now = model.now();
      line.update(bucket(model.metrics.get('rpm').hist, now, 60000, 60), 0, null);
      r.l1.textContent = sp.v !== null ? `${sp.txt} rot/min` : '—';
      setBar(r.l1b, pct(sp.v, 0, 3000));
      r.l2.textContent = tps.v !== null ? `${fmt(tps.v, 0)} %` : '—';
      setBar(r.l2b, pct(tps.v, 0, 100));
      r.l3.textContent = duty.v !== null ? `${fmt(duty.v, 1)} %` : '—';
      setBar(r.l3b, pct(duty.v, 0, 100));

      // clapeta
      const t = setVal(r['tps-v'], model, 'tpsPct', 0);
      const dt = model.delta('tpsPct', 5000);
      r['tps-d'].textContent = dt === null ? '—' : `${dt >= 0 ? '↗' : '↘'} ${fmt(Math.abs(dt), 0)}%`;
      const ang = mval(model, 'tps');
      const tv = mval(model, 'tpsV');
      const range = model.tpsRange();
      r['tps-s'].textContent =
        t.v === null
          ? model.connected()
            ? 'nemapată — asistentul din Învățare o găsește în 10 s'
            : ''
          : `${srcLabel(t.src)}${ang.v !== null ? ` · ${fmt(ang.v, 1)}°` : ''}${tv.v !== null ? ` · ${fmt(tv.v, 0)} mV` : ''}${t.src && t.src.calc && range && !range.confirmed ? ' · interval învățat din mers' : ''}`;
      setBar(r['tps-b'], pct(t.v, 0, 100));

      // ralanti (card intunecat)
      r['idle-v'].textContent = idle ? fmt(rpm.v, 0) : '—'; // in afara ralantiului comparatia n-are sens
      r['idle-v'].classList.toggle('stale', rpm.stale && rpm.v !== null);
      r['idle-u'].textContent = sp.v === null ? 'rot/min' : `/ ${fmt(sp.v, 0)} rot/min`;
      const dev = ratio === null ? null : (ratio - 1) * 100;
      const sev = dev === null ? '' : Math.abs(dev) < 5 ? 'ok' : Math.abs(dev) < 12 ? 'warn' : 'bad';
      r['idle-d'].className = `delta num ${sev}`;
      r['idle-d'].textContent = dev === null ? '—' : `${dev >= 0 ? '↗ +' : '↘ −'}${fmt(Math.abs(dev), 1)}%`;
      r['idle-s'].textContent =
        sp.v === null ? (rpm.v === null ? 'aștept date' : 'ținta de ralanti nu e mapată') : idle ? `abatere ${fmt(rpm.v - sp.v, 0)} rot/min` : rpm.v !== null ? `nu e la ralanti acum (${fmt(rpm.v, 0)} rot/min): comparația se face cu clapeta închisă` : 'aștept turația';
      setBar(r['idle-b'], ratio === null ? 0 : Math.min(100, ratio * 100));

      // injectie
      const inj = setVal(r['inj-v'], model, 'inj', 2);
      const di = model.delta('inj', 5000);
      r['inj-d'].textContent = di === null ? '—' : `${di >= 0 ? '↗' : '↘'} ${fmt(Math.abs(di), 2)}`;
      r['inj-s'].textContent = inj.v === null ? (model.connected() ? 'nemapată' : 'MIU nu are debitmetru: benzina = timpul de injecție') : duty.v !== null ? `umplere injector ${fmt(duty.v, 1)} %` : srcLabel(inj.src);
      setBar(r['inj-b'], pct(inj.v, 0, 12));

      // ulei
      const oil = setVal(r['oil-v'], model, 'oil');
      const dOil = model.delta('oil', 30000);
      r['oil-d'].textContent = dOil === null ? '—' : `${dOil >= 0 ? '↗' : '↘'} ${fmt(Math.abs(dOil), 0)}° / 30 s`;
      const eng = mval(model, 'eng');
      const adcOn = settings.adc && settings.adc.mode !== 'none';
      r['oil-s'].textContent =
        oil.v === null
          ? adcOn
            ? 'senzor extern: fără semnal (verifică firul la GPIO34)'
            : 'MIU nu o raportează — senzor NTC pe ESP32, vezi Ajutor'
          : `${srcLabel(oil.src) === 'ADC' ? 'senzor propriu (NTC)' : srcLabel(oil.src)}${eng.v !== null ? ` · motor ${eng.txt} °C` : ''}`;
      setBar(r['oil-b'], pct(oil.v, -20, 150));

      // temperaturi
      for (const [k, , lo, hi] of TEMPS) {
        const m = setVal(r[`t-${k}`], model, k);
        setBar(r[`t-${k}-b`], pct(m.v, lo, hi));
      }
      const iat = mval(model, 'iat');
      r.tnote.textContent = eng.v !== null && iat.v !== null && eng.v < 45 ? 'Motor rece: MIU îmbogățește amestecul și ține ralantiul mai sus.' : '';

      // lambda
      const lv = mval(model, 'lambdaV');
      const lc = mval(model, 'lambdaCorr');
      const la = mval(model, 'lamAdapt');
      donut.set([lv.v === null ? 0 : Math.min(1, lv.v / 1000), 0, 0]);
      r.dv.textContent = lv.txt;
      r.k1.textContent = lv.v === null ? '—' : `${lv.txt} mV`;
      r.k2.textContent = lc.v === null ? '—' : `${lc.v >= 0 ? '+' : ''}${fmt(lc.v, 1)} %`;
      r.k3.textContent = la.v === null ? '—' : `${la.v >= 0 ? '+' : ''}${fmt(la.v, 1)} %`;
      const loop = model.flag('fLoop');
      r.k4.textContent = loop && !loop.stale ? (loop.v ? 'buclă închisă' : 'buclă deschisă') : lv.v === null ? '—' : lv.v > 450 ? 'bogat' : 'sărac';

      // avans
      setVal(r.adv, model, 'adv', 1);
      r.advsub.textContent = rpm.v !== null ? `la ${fmt(rpm.v, 0)} rot/min` : '';
      bars.update(bucket(model.metrics.get('adv').hist, now, 48000, 24), null, 30, '-48 s');

      // stari
      const fl = flagKeys
        .map((k) => {
          const f = model.flag(k);
          return f ? [k, f.v, f.stale] : null;
        })
        .filter(Boolean);
      const fh = fl.map(([k, v, stale]) => `<span class="flag ${v && !stale ? 'on' : ''} ${k === 'fMil' ? 'badf' : ''}"><i></i>${FLAGS[k]}</span>`).join('');
      const html = fh || `<span class="card-sub">${model.connected() ? 'Niciun bit de stare mapat în profil (se pot adăuga din Învățare: un octet de stări, bit cu bit).' : 'Apar după conectare.'}</span>`;
      if (html !== lastFlags) {
        r.flags.innerHTML = html;
        lastFlags = html;
      }
      r.flagsub.textContent = fl.length ? `${fl.filter(([, v, s2]) => v && !s2).length} active din ${fl.length}` : '';

      for (const [k] of TILES) setVal(r[`tile-${k}`], model, k);
    };

    return { update };
  },
};
