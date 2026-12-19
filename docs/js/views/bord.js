// Bordul: ceasul rotund (viteza, turatia, temperatura, bateria, martorii) si, pe intelesul oricui,
// starea scuterului, erorile active, motorul, bateria si cursa. Totul din datele reale (MIU, interfata,
// GPS-ul telefonului); unde lipseste o valoare, bordul o arata ca lipsa, nu o inventeaza.
import { bordState, speedMaxOf, speedSrcText } from '../bord.js';
import { Cluster } from '../cluster.js';
import { icon } from '../icons.js';
import { ktestVerdict } from '../ktest.js';
import { srcLabel } from '../metrics.js';
import { durStr, esc, fmt } from '../util.js';
import { atIdle, linkState, mval, refs } from './common.js';
import { board } from '../board.js';

// Culorile scuterului (caroseria din spatele ceasului).
export const PAINTS = [
  ['menta', 'Verde mentă', '#a9d8c6'],
  ['bleu', 'Bleu', '#a9c9e2'],
  ['bej', 'Bej', '#e6dac0'],
  ['alb', 'Alb', '#f2f0ea'],
  ['rosu', 'Roșu', '#a5262b'],
  ['bleumarin', 'Bleumarin', '#1f2c47'],
  ['negru', 'Negru', '#17181b'],
];
const paintOf = (s) => (PAINTS.some(([k]) => k === s.paint) ? s.paint : 'menta');

const arrow = icon('arrow', 15, 1.9);
const hhmm = () => new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false });

const GPS_TXT = {
  off: 'Oprit. Pornește-l dacă MIU nu dă viteza; poziția nu se salvează și nu pleacă de pe telefon.',
  asking: 'Aștept permisiunea și primul semnal GPS…',
  on: 'Activ',
  weak: 'Semnal GPS slab — sub cerul liber merge mai bine.',
  denied: 'Ai refuzat accesul la locație: permite-l din setările browserului pentru această pagină, apoi pornește din nou.',
  unavailable: 'Browserul nu oferă locația (Geolocation).',
};

export default {
  id: 'bord',
  label: 'Bord',
  icon: 'gauge',
  section: 'diag',
  eyebrow: 'Bordul scuterului',
  title: 'Pe drum, cu datele reale.',
  sub(ctx) {
    const s = linkState(ctx);
    if (s === 'off') return 'Viteza, turația, temperatura, bateria și martorii, ca pe bordul scuterului, plus erorile explicate pe înțeles. Conectează interfața sau încearcă modul demo.';
    if (s === 'opening' || s === 'idle') return 'Interfața răspunde. Pune contactul: verific interfața, apoi caut MIU-ul.';
    if (s === 'connecting' || s === 'info') return 'Caut și identific MIU-ul pe linia K…';
    if (s === 'error') return 'MIU nu răspunde: verifică contactul, masa și firul K (detalii în Ajutor › Depanare).';
    if (s === 'lost') return 'Legătura cu MIU s-a pierdut — reconectez automat.';
    if (s === 'scanning') return 'ECU nou: caut o singură dată identificatorii de date (10–60 s).';
    const p = ctx.model.profile;
    const nf = p ? Object.values(p.lids || {}).reduce((a, L) => a + (L.fields || []).length, 0) : 0;
    return nf ? `Date live de la MIU · profil „${p.name}”.` : 'MIU conectat, dar datele live nu sunt mapate încă: pagina Învățare le găsește o singură dată.';
  },

  mount(root, ctx) {
    const { model, settings } = ctx;
    const redline = settings.redline || 8500;
    root.innerHTML = `<div class="grid">
      <article class="card bord s7" data-k="hero" data-paint="${paintOf(settings)}">
        <div class="bord-top">
          <span class="chip"><i data-k="dot"></i><span data-k="sttxt">Deconectat</span></span>
          <span class="chip" data-k="demo" hidden>DEMO — date simulate</span>
        </div>
        <div class="bord-dial" data-k="dial"></div>
        <div class="bord-bar">
          <button class="pill" data-k="main"><span data-k="maintxt">Conectare</span><span class="go" data-k="mainic">${arrow}</span></button>
          <div class="paints" role="radiogroup" aria-label="Culoarea scuterului">${PAINTS.map(([k, n, c]) => `<button role="radio" data-paint="${k}" title="${n}" aria-label="${n}" style="--c:${c}"></button>`).join('')}</div>
        </div>
      </article>

      <article class="card s5 bsum" data-k="sum">
        <div class="bsum-h"><span class="bsum-ic" data-k="sumic"></span><div><div class="eyebrow">Pe scurt</div><div class="bsum-t" data-k="sumt">—</div></div></div>
        <p class="bsum-p" data-k="sump"></p>
        <ul class="blit" data-k="lit"></ul>
        <div class="bsum-codes" data-k="codes"></div>
        <div class="btns" style="margin-top:12px">
          <button class="btn sm dark" data-k="dtcread">${icon('refresh', 13)} Citește erorile</button>
          <a class="btn sm" href="#/erori">${icon('alert', 13)} Toate erorile</a>
        </div>
        <div class="bsum-kt" data-k="kt"></div>
      </article>

      <article class="card s4 bc">
        <div class="card-h"><span class="card-t">Motor</span><a class="arrow-chip" href="#/panou" aria-label="Panou tehnic">${arrow}</a></div>
        <div class="bc-big num"><span data-k="m-v">—</span><small>°C</small></div>
        <div class="bc-st" data-k="m-s">—</div>
        <dl class="kv" data-k="m-kv"></dl>
      </article>
      <article class="card s4 bc">
        <div class="card-h"><span class="card-t">Baterie</span><a class="arrow-chip" href="#/moto" aria-label="Testul bateriei">${arrow}</a></div>
        <div class="bc-big num"><span data-k="b-v">—</span><small>V</small></div>
        <div class="bc-st" data-k="b-s">—</div>
        <p class="card-sub" data-k="b-p" style="margin-top:6px"></p>
      </article>
      <article class="card s4 bc">
        <div class="card-h"><span class="card-t">Cursă</span><button class="btn sm" data-k="t-reset">${icon('refresh', 13)} Resetează</button></div>
        <div class="bc-big num"><span data-k="t-km">0</span><small>km</small></div>
        <dl class="kv" data-k="t-kv"></dl>
        <div class="opt bc-gps"><div><b>Viteză din GPS</b><span data-k="g-s"></span></div><button class="btn sm" data-k="g-btn"></button></div>
      </article>
    </div>`;

    const r = refs(root);
    const cl = new Cluster(r.dial, { speedMax: speedMaxOf(settings), rpmMax: Math.max(9000, Math.ceil((redline + 1000) / 1000) * 1000), redline });

    // culoarea
    const paintUi = () => root.querySelectorAll('.paints button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.paint === paintOf(settings))));
    root.querySelectorAll('.paints button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.paint = b.dataset.paint;
        ctx.save();
        r.hero.dataset.paint = settings.paint;
        paintUi();
      }),
    );
    paintUi();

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
    r.dtcread.addEventListener('click', () => ctx.send('DTC').catch((e) => ctx.toast(e.message, 'bad')));
    r['t-reset'].addEventListener('click', async () => {
      if (ctx.trip.d.km > 0.05 && !(await ctx.confirm('Resetez cursa?', 'Distanța, timpul și vitezele cursei încep de la zero.', 'Resetează'))) return;
      ctx.trip.reset();
      update();
    });
    r['g-btn'].addEventListener('click', () => {
      if (ctx.gps.running) {
        ctx.gps.stop();
        settings.gps = false;
      } else {
        settings.gps = ctx.gps.start();
      }
      ctx.save();
      update();
    });

    let wasConn = model.connected();
    const html = {};
    const put = (k, h) => {
      if (html[k] !== h) {
        html[k] = h;
        r[k].innerHTML = h;
      }
    };
    const txt = (k, t) => {
      if (r[k].textContent !== t) r[k].textContent = t;
    };

    const update = () => {
      const s = linkState(ctx);
      const B = bordState(model, settings);
      // starea legaturii
      const st = {
        off: ['Deconectat', '', 'Conectare', 'arrow'],
        opening: ['Deschid legătura…', 'busy', 'Aștept…', 'arrow'],
        idle: ['Interfață conectată', 'ok', 'Conectează MIU', 'arrow'],
        connecting: ['Caut MIU…', 'busy', 'Caut MIU…', 'refresh'],
        connected: ['MIU conectat', 'ok', 'Pornește citirea', 'play'],
        polling: ['Date live', 'ok', 'Oprește citirea', 'stop'],
        scanning: ['Caut identificatori', 'busy', 'Scanare…', 'refresh'],
        info: ['Identificare ECU', 'busy', 'Identificare…', 'refresh'],
        lost: ['MIU pierdut — reconectez', 'warn', 'Oprește', 'stop'],
        error: ['MIU nu răspunde', 'bad', 'Reîncearcă', 'refresh'],
        modscan: ['Scanez modulele', 'busy', 'Scanare…', 'refresh'],
        vcap: ['Captură tensiune', 'busy', 'Captură…', 'refresh'],
      }[s] || [s, '', 'Conectare', 'arrow'];
      r.dot.className = st[1];
      txt('sttxt', st[0]);
      txt('maintxt', st[2]);
      if (r.mainic.dataset.ic !== st[3]) {
        r.mainic.innerHTML = icon(st[3], 16, 2);
        r.mainic.dataset.ic = st[3];
      }
      r.main.disabled = ['connecting', 'opening', 'scanning', 'info', 'modscan', 'vcap'].includes(s);
      r.demo.hidden = !(ctx.link && model.st.demo);
      if (B.connected && !wasConn) cl.selfTest();
      wasConn = B.connected;

      // ceasul
      const sp = model.metric('speed');
      const speed = sp && sp.v !== null && !(sp.stale && sp.age > 15000) ? sp.v : null;
      const km = ctx.trip.d.km;
      cl.update({
        speed,
        speedSrc: speed === null ? '' : speedSrcText(sp.src),
        stale: speed !== null && sp.stale,
        rpm: B.rpm,
        temp: B.eng,
        tempWarn: B.tempWarn,
        batt: B.batt,
        lamps: B.lamps,
        clock: hhmm(),
        trip: `${fmt(km, km < 100 ? 1 : 0)} km`,
      });

      // pe scurt
      r.sum.dataset.level = B.level;
      const ic = { ok: 'check', warn: 'alert', bad: 'alert', unk: 'help' }[B.level];
      if (r.sumic.dataset.ic !== ic) {
        r.sumic.innerHTML = icon(ic, 18, 2.2);
        r.sumic.dataset.ic = ic;
      }
      txt('sumt', B.title);
      txt('sump', B.text);
      put('lit', B.connected ? (B.lit.length ? B.lit.map((l) => `<li class="${l.tone}"><i></i><span>${esc(l.text)}</span></li>`).join('') : '<li class="none"><i></i><span>Niciun martor aprins.</span></li>') : '');
      const shown = B.codes.slice(0, 4);
      put(
        'codes',
        shown
          .map((c) => {
            const x = c.x;
            const ride = x.ride ? (x.now ? `<span class="ride ${x.ride.tone}"><i></i>${esc(x.ride.label)}</span>` : `<span class="ride ${x.sev === 2 ? 'warn' : 'ok'}"><i></i>Nu e activ acum</span>`) : x.now ? '' : '<span class="ride ok"><i></i>Nu e activ acum</span>';
            return `<a class="bcode" href="#/erori"><span class="dtc-code ${x.now && c.st ? 'on' : ''}">${c.code}</span><span class="bcode-t"><b>${esc(x.text || c.code)}</b>${ride}</span></a>`;
          })
          .join('') + (B.codes.length > shown.length ? `<p class="card-sub">și încă ${B.codes.length - shown.length} — vezi toate erorile.</p>` : ''),
      );
      r.dtcread.disabled = !model.connected() || ['scanning', 'info'].includes(model.st.s);
      const kt = model.ktest ? ktestVerdict(model.ktest, settings.vbat && settings.vbat.on ? settings.vbat : null) : null;
      put(
        'kt',
        kt
          ? `<a href="#/info" class="bsum-ktl ${kt.level}">${icon(kt.ok ? 'check' : 'alert', 13, 2.2)} ${esc(kt.title)}${kt.demo ? ' (demo)' : ''} · verificată la ${new Date(model.ktest.time).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}</a>`
          : model.dev && !model.dev.ktest
            ? '<span class="card-sub">Autotestul interfeței cere firmware 1.2 (pagina Firmware).</span>'
            : '',
      );

      // motor
      txt('m-v', B.eng === null ? '—' : fmt(B.eng, 0));
      const mst = B.lamps.temp === 'red' ? ['bad', 'Prea cald — oprește în siguranță'] : B.eng === null ? ['', model.connected() ? 'Temperatura nu e mapată încă (Învățare)' : 'Aștept datele MIU'] : B.eng < 40 ? ['info', 'Rece — mergi ușor până se încălzește'] : ['ok', 'Cald, la temperatura de mers'];
      r['m-s'].className = `bc-st ${mst[0]}`;
      txt('m-s', mst[1]);
      const rpmv = mval(model, 'rpm');
      const target = mval(model, 'rpmIdleSp');
      const tps = mval(model, 'tpsPct');
      const oil = mval(model, 'oil');
      const iat = mval(model, 'iat');
      const fan = model.flag('fFan');
      const rows = [];
      if (rpmv.v !== null) rows.push(['Turație', `${rpmv.txt} rot/min${atIdle(model) && target.v !== null ? ` · ralanti, ținta MIU ${target.txt}` : ''}`]);
      if (tps.v !== null) rows.push(['Clapetă', `${fmt(tps.v, 0)} %`]);
      if (oil.v !== null) rows.push(['Ulei', `${oil.txt} °C`]);
      if (iat.v !== null) rows.push(['Aer admisie', `${iat.txt} °C`]);
      if (fan && !fan.stale) rows.push(['Ventilator', fan.v ? 'pornit' : 'oprit']);
      put('m-kv', rows.map(([k, v]) => `<dt>${k}</dt><dd class="num">${esc(v)}</dd>`).join(''));

      // baterie
      txt('b-v', B.batt === null ? '—' : fmt(B.batt, 1));
      const bv = B.battV;
      r['b-s'].className = `bc-st ${bv ? bv.level : ''}`;
      txt('b-s', bv ? bv.title : model.connected() || model.vbat ? 'Tensiunea nu e disponibilă' : 'Aștept datele');
      const bsrc = model.metric('batt');
      txt('b-p', bv ? `${bv.text}${bsrc && bsrc.src ? ` Sursa: ${srcLabel(bsrc.src) === 'ESP32' ? `interfața (${board().bat})` : srcLabel(bsrc.src)}.` : ''}` : `Vine de la MIU (dacă e mapată) sau de la interfață, cu divizorul pe ${board().bat} (Setări).`);

      // cursa
      const T = ctx.trip;
      txt('t-km', fmt(km, km < 100 ? 1 : 0));
      const avg = T.avgKmh();
      put(
        't-kv',
        [
          ['În mers', T.d.movingMs ? durStr(T.d.movingMs) : '—'],
          ['Viteză medie', avg === null ? '—' : `${fmt(avg, 0)} km/h`],
          ['Viteză maximă', T.d.maxKmh ? `${fmt(T.d.maxKmh, 0)} km/h` : '—'],
          ['Din', T.srcText() || (speed === null ? 'aștept viteza (MIU sau GPS)' : '—')],
        ]
          .map(([k, v]) => `<dt>${k}</dt><dd class="num">${esc(v)}</dd>`)
          .join(''),
      );
      const g = ctx.gps;
      const gs = g.state === 'on' && g.acc !== null ? `Activ · precizie ±${fmt(g.acc, 0)} m${sp && sp.src && !sp.src.gps && speed !== null ? ' · viteza vine de la MIU' : ''}` : GPS_TXT[g.state] || g.state;
      txt('g-s', gs);
      txt('g-btn', g.running ? 'Oprește' : 'Pornește');
      r['g-btn'].disabled = g.state === 'unavailable';
    };
    update();
    return { update };
  },
};
