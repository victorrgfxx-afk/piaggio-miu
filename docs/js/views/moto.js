// Pagina Motocicleta: diagnoza intregii motociclete, nu doar a calculatorului de motor.
//   1. diagnoza automata: erorile MIU, scanarea modulelor de pe linia K, identificarea si erorile fiecaruia
//   2. modulele gasite, cu citire / stergere de erori pe rand (sesiune CONNECT @xx)
//   3. testul ghidat al instalatiei electrice (baterie, demaror, incarcare), din tensiunea de pe divizor (A1 / GPIO35)
//   4. raportul text, de copiat sau de descarcat
// Logica (pasi, asteptari, verdicte) e in moto.js si electrical.js, testate in Node; aici doar afisarea.
import { kwpStatus, nrcText } from '../dtc.js';
import { CRANK_MIN, ELEC_SOURCES, ELEC_STEPS, fmtV } from '../electrical.js';
import { icon } from '../icons.js';
import { buildReport, roleFromText } from '../moto.js';
import { download } from '../recorder.js';
import { durStr, esc, fmt, timeStr } from '../util.js';
import { APP_VERSION } from '../version.js';
import { codeRow, errLine } from './dtc.js';
import { board } from '../board.js';

const hex2 = (a) => String(a || '').toUpperCase().padStart(2, '0');
// durata unei adrese la scanare (ms): linia K reala (fast init masurat in testele firmware-ului; 5 baud =
// W5 300 ms + adresa 9 x 200 ms + asteptarea raspunsului 530 ms) si simulatorul din modul demo
const PER_ADDR = { F: 554, S: 2640 };
const PER_ADDR_DEMO = { F: 120, S: 600 };
const WIZ_BUSY = ['prep', 'settle', 'capture'];

function parseAddr(s) {
  const t = String(s || '')
    .trim()
    .replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,2}$/i.test(t)) return null;
  const v = parseInt(t, 16);
  return v >= 1 && v <= 0xef ? v : null;
}

function addrCount(from, to) {
  let n = 0;
  for (let x = from; x <= to; x++) n += x !== 0x33;
  return n;
}

const note = (kind, ic, html) => `<div class="note ${kind}" style="margin-top:12px">${icon(ic, 16)}<div>${html}</div></div>`;
const vchip = (vd) => (vd ? `<span class="chip"><i class="${vd.level}"></i>${esc(vd.title)}</span>` : '');

// Tensiunea in timpul pornirii: banda min / max pe 100 ms, pragul de 9,6 V, momentul minimului.
function crankSvg(r) {
  const env = Array.isArray(r.env) ? r.env : [];
  const pts = env.map((e, i) => (e && Number.isFinite(e[0]) && Number.isFinite(e[1]) ? { i, lo: e[0], hi: e[1] } : null)).filter(Boolean);
  if (pts.length < 2) return '';
  const W = 300;
  const H = 96;
  const vmin = Math.min(CRANK_MIN, ...pts.map((p) => p.lo)) - 0.4;
  const vmax = Math.max(13, ...pts.map((p) => p.hi)) + 0.3;
  const n = env.length;
  const x = (i) => (((i + 0.5) / n) * W).toFixed(1);
  const y = (v) => (H - ((v - vmin) / (vmax - vmin)) * H).toFixed(1);
  const band = [...pts.map((p) => `${x(p.i)},${y(p.hi)}`), ...pts.reverse().map((p) => `${x(p.i)},${y(p.lo)}`)].join(' ');
  const ty = y(CRANK_MIN);
  const mx = Number.isFinite(r.tmin) && r.ms ? Math.min(W, (r.tmin / r.ms) * W).toFixed(1) : null;
  return `<svg class="vchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Tensiunea la pornire: minim ${esc(fmtV(r.min, 2))}">
      <line class="thr" x1="0" x2="${W}" y1="${ty}" y2="${ty}"/>
      <polygon class="band" points="${band}"/>
      ${mx !== null ? `<line class="mk" x1="${mx}" x2="${mx}" y1="0" y2="${H}"/>` : ''}
    </svg>
    <div class="vchart-l"><span>0 s</span><span>${fmt((r.ms || 0) / 1000, 0)} s</span></div>
    <div class="card-sub" style="margin-top:2px">Linia roșie: pragul de ${esc(fmtV(CRANK_MIN))}.${mx !== null ? ` Linia verticală: minimul, la ${fmt(r.tmin / 1000, 1)} s.` : ''}</div>`;
}

export default {
  id: 'moto',
  label: 'Motocicletă',
  tab: 'Moto',
  icon: 'scooter',
  section: 'diag',
  eyebrow: 'Toată motocicleta',
  title: 'Diagnoza întregii motociclete.',
  sub: 'Calculatorul de motor, celelalte module de pe linia K (ABS și altele, dacă au diagnoză), bateria, demarorul și încărcarea — apoi un raport de păstrat sau de trimis la service.',

  mount(root, ctx) {
    const { model, settings } = ctx;
    const M = ctx.moto;
    const E = ctx.elec;
    root.innerHTML = `<div class="grid">
      <article class="card s12">
        <div data-fh></div>
        <div data-fb></div>
      </article>
      <article class="card s7">
        <div class="card-h" style="flex-wrap:wrap">
          <div><div class="card-t">2 · Modulele de pe linia K</div><div class="card-sub">Fiecare calculator care răspunde pe aceeași linie K, cu identificarea și erorile lui.</div></div>
          <div class="btns" data-mh></div>
        </div>
        <details class="adv" style="margin-top:10px"><summary>Avansat: plaja de adrese și inițializarea</summary>
          <div class="btns" style="margin-top:10px;align-items:end">
            <div class="field"><span>Inițializare</span><div class="seg" data-init><button data-v="F" class="on">Fast init</button><button data-v="S">5 baud</button></div></div>
            <label class="field"><span>De la (hex)</span><input class="input mono" data-from value="01" maxlength="4" style="width:76px" autocomplete="off"></label>
            <label class="field"><span>Până la (hex)</span><input class="input mono" data-to value="EF" maxlength="4" style="width:76px" autocomplete="off"></label>
          </div>
          <p class="card-sub" data-est style="margin-top:8px"></p>
        </details>
        <div data-mb></div>
      </article>
      <article class="card s5">
        <div class="card-h">
          <div><div class="card-t">3 · Instalația electrică</div><div class="card-sub">Bateria, demarorul și încărcarea (stator + regulator).</div></div>
          <div class="vnow" data-vnow title="Tensiunea măsurată de interfață pe +12 V al mufei de diagnoză">—</div>
        </div>
        <div data-eb></div>
        <details class="adv" style="margin-top:12px"><summary>Pragurile și sursele lor</summary>
          <p class="card-sub" style="margin-top:8px">Repaus (AGM): ≥ 12,8 V plină · 12,5–12,8 V bună · 12,0–12,5 V parțial descărcată · &lt; 12,0 V descărcată. Demaror: minimul susținut ≥ ${esc(fmtV(CRANK_MIN))}. Încărcare la ~5000 rot/min: 14,0–15,0 V cu luminile stinse, 13,0–14,5 V cu ele aprinse; peste 15,2 V regulatorul e defect. Pragurile exacte ale modelului tău sunt în manualul lui de service.</p>
          <ul class="srcs">${ELEC_SOURCES.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></li>`).join('')}</ul>
        </details>
      </article>
      <article class="card s12">
        <div class="card-h" style="flex-wrap:wrap">
          <div><div class="card-t">4 · Raportul</div><div class="card-sub">Text simplu, de lipit într-un mesaj sau de salvat. Se completează pe măsură ce faci testele.</div></div>
          <div class="btns"><button class="btn" data-copy>${icon('copy', 14)} Copiază</button><button class="btn dark" data-dl>${icon('save', 14)} Descarcă .txt</button></div>
        </div>
        <pre class="report" data-report></pre>
      </article>
      <article class="card s12"><div class="card-t">Ce acoperă și ce nu</div>
        <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:10px">
          <div class="card-sub"><b>Acoperă:</b> erorile, identificarea și valorile live ale calculatorului de motor (MIU); orice alt modul care răspunde cu KWP2000 pe aceeași linie K (de exemplu ABS-ul, la modelele care îl au cu diagnoză pe linia K); bateria în repaus și la demaror; încărcarea (statorul și regulatorul) — testul electric cere divizorul de tensiune de pe ${esc(board().bat)} (2 rezistențe și un condensator, schema în <a href="#/ajutor">Ajutor</a>).</div>
          <div class="card-sub"><b>Nu acoperă:</b> partea mecanică (compresie, jocul supapelor, cureaua și rolele variatorului, ambreiajul, frânele, anvelopele, suspensiile); modulele de pe alt fir sau pe CAN (de exemplu MIU G4 / Euro 5); testele de actuatori (injector, pompă, ventilator), nepublicate pentru MIU; becurile și consumatorii, care se verifică vizual. Verdictele electrice sunt orientative: un multimetru la bornele bateriei și manualul de service rămân referința.</div>
        </div>
      </article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    const put = (el, html) => {
      if (el && el._h !== html) {
        el._h = html;
        el.innerHTML = html;
      }
    };
    const linkOpen = () => !!(ctx.link && ctx.link.state === 'open');
    let slow = false;
    let elecTouched = false;

    // ---------------------------------------------------------- ce impiedica pornirea unei sarcini
    const motoBlock = () => {
      if (!linkOpen()) return 'Conectează interfața (Bluetooth, USB sau modul demo).';
      if (!model.dev) return 'Aștept răspunsul interfeței…';
      if (!model.dev.mods) return `Firmware-ul interfeței (${esc(model.dev.fw)}) nu are scanarea modulelor: actualizează-l din pagina <a href="#/firmware">Firmware</a> (1.1.0 sau mai nou).`;
      if (E.busy()) return 'Testul electric e în curs.';
      if (WIZ_BUSY.includes(ctx.wizard.state)) return 'Asistentul de învățare e în curs (pagina Învățare).';
      if (!model.st.m && ['scanning', 'info'].includes(model.st.s)) return 'Aștept să termine identificarea / scanarea calculatorului de motor…';
      return null;
    };
    const elecBlock = () => {
      if (M.busy()) return 'Diagnoza modulelor e în curs.';
      if (model.modscan.running) return 'Scanarea modulelor e în curs.';
      if (WIZ_BUSY.includes(ctx.wizard.state)) return 'Asistentul de învățare e în curs (pagina Învățare).';
      if (!model.st.m && ['scanning', 'info'].includes(model.st.s)) return 'Aștept să termine identificarea calculatorului de motor…';
      return null;
    };
    const elecState = () => {
      if (!linkOpen()) return 'nolink';
      if (!model.dev) return 'wait';
      if (!model.dev.vbat) return 'nofw';
      if (!(model.st.demo || ctx.isDemo()) && !(settings.vbat && settings.vbat.on)) return 'off';
      if (!E.available() && !E.busy()) return 'nodata';
      return 'ok';
    };

    // ---------------------------------------------------------- 1. diagnoza automata
    const renderFull = () => {
      const T = M.task;
      const block = motoBlock();
      put(
        $('[data-fh]'),
        `<div class="card-h" style="flex-wrap:wrap">
          <div><div class="card-t">1 · Diagnoza automată</div><div class="card-sub">Erorile calculatorului de motor → scanarea modulelor de pe linia K (≈ ${model.st.demo ? 'jumătate de minut în demo' : '2 minute'}) → identificarea și erorile fiecărui modul găsit → înapoi la motor.</div></div>
          <div class="btns">${
            T
              ? `<button class="btn" data-abort>${icon('stop', 14)} Oprește</button>`
              : `${M.away ? `<button class="btn" data-back ${linkOpen() ? '' : 'disabled'}>${icon('arrow', 14)} Înapoi la motor</button>` : ''}<button class="btn dark" data-full ${block ? 'disabled' : ''}>${icon('play', 14)} Diagnoză completă</button>`
          }</div>
        </div>`,
      );
      let b = '';
      if (T) {
        const p = M.progress();
        const ms = model.modscan;
        let sub = esc(p.step);
        if (p.scan !== null) {
          const el = model.now() - ms.at;
          const left = ms.done >= 5 ? (el / ms.done) * (ms.n - ms.done) : null;
          sub += ` · adresa 0x${esc(p.cur || ms.from || '')} · ${ms.done}/${ms.n} · găsite ${ms.found}${left !== null ? ` · mai durează ≈ ${durStr(left)}` : ''}`;
        }
        b += `<div class="progress" style="margin-top:14px"><i data-fprog></i></div><p class="card-sub" style="margin-top:8px"><b>${esc(p.label)}</b> · ${sub}</p>`;
        b += `<p class="card-sub" style="margin-top:4px">Cât lucrez cu alte module, valorile live ale motorului se opresc; la final revin singur la motor.</p>`;
      } else if (block) {
        b += note(linkOpen() ? 'warn' : '', linkOpen() ? 'alert' : 'link', `${block}${linkOpen() ? '' : ' <button class="btn sm" data-conn style="margin-left:6px">Conectare</button>'}`);
      } else {
        b += note('', 'help', 'Contactul <b>pus</b>, motorul <b>oprit</b> (sau la ralanti). Unele module răspund doar cu contactul pus; motocicleta pe cric, nu în mers.');
      }
      if (!T && M.away) b += note('warn', 'alert', 'Interfața nu mai e legată la calculatorul de motor (ai lucrat cu alte module): valorile live sunt oprite. „Înapoi la motor” le repornește (se face singur și când ieși din pagină).');
      const L = M.last;
      if (!T && L && L.kind !== 'back') {
        const probs = (L.errors || []).filter((e) => e.msg);
        b += `<p class="card-sub" style="margin-top:12px">Ultima: <b>${esc(L.label)}</b> la ${timeStr(new Date(L.when))}, ${durStr(L.dur)} — ${
          L.ok && !probs.length ? 'fără probleme' : L.err === 'oprit' ? 'oprită de tine' : `${probs.length || 1} ${probs.length === 1 ? 'problemă' : 'probleme'}`
        }.</p>`;
        if (probs.length) b += `<ul class="srcs">${probs.map((e) => `<li>${esc(e.step)}: ${esc(e.msg)}</li>`).join('')}</ul>`;
        else if (!L.ok && L.err && L.err !== 'oprit') b += `<ul class="srcs"><li>${esc(L.err)}</li></ul>`;
      }
      const LB = M.lastBack;
      if (!T && LB && LB.errors.length && !model.connected() && (!L || LB.at >= L.at))
        b += note(
          'warn',
          'alert',
          `Revenirea la calculatorul de motor nu a reușit (${esc(LB.errors.map((e) => e.msg).join('; '))}). Verifică contactul și mufa de diagnoză. <button class="btn sm" data-back style="margin-left:6px" ${linkOpen() ? '' : 'disabled'}>Reîncearcă</button>`,
        );
      // rezumat: motor, module, baterie
      const k = model.dtc.kwp;
      const eng = model.engineAddrGuess();
      const others = [...model.mods.values()].filter((e) => e.a !== eng && (e.present || e.dtc));
      const modErr = others.reduce((n, e) => n + (e.dtc && e.dtc.list ? e.dtc.list.length : 0), 0);
      const modRead = others.filter((e) => e.dtc && e.dtc.list).length;
      const rr = E.results;
      const elecDone = ELEC_STEPS.filter((s) => rr[s.id]).length;
      const worst = ELEC_STEPS.map((s) => rr[s.id] && rr[s.id].verdict && rr[s.id].verdict.level).filter(Boolean);
      const elecTxt = !elecDone ? 'netestată' : worst.includes('bad') ? 'problemă' : worst.includes('warn') ? 'de urmărit' : 'în regulă';
      b += `<div class="kpi-row">
        <a class="kpi" href="#/erori" style="text-decoration:none;color:inherit"><span>Erori MIU</span><b>${k && k.list ? k.list.length : '—'}</b></a>
        <div class="kpi"><span>Alte module${model.modscan.end ? '' : ' (nescanat)'}</span><b>${model.modscan.end || others.length ? others.length : '—'}</b>${modRead ? `<span>${modErr} ${modErr === 1 ? 'eroare' : 'erori'}</span>` : ''}</div>
        <div class="kpi"><span>Instalația electrică</span><b style="font-size:15px">${elecTxt}</b>${elecDone ? `<span>${elecDone} din ${ELEC_STEPS.length} pași</span>` : ''}</div>
      </div>`;
      put($('[data-fb]'), b);
      const bar = $('[data-fprog]');
      if (bar && T) {
        const p = M.progress();
        const f = p.scan !== null ? p.scan : Math.min(1, (p.i + 1) / Math.max(1, p.n));
        bar.style.width = `${(f * 100).toFixed(1)}%`;
      }
    };

    // ---------------------------------------------------------- 2. module
    const estimate = () => {
      const f = parseAddr($('[data-from]').value);
      const t = parseAddr($('[data-to]').value);
      if (f === null || t === null) return { ok: false, txt: 'Adresele sunt în hex, între 01 și EF (de exemplu 01 și EF, sau 28 și 28 pentru una singură).' };
      const lo = Math.min(f, t);
      const hi = Math.max(f, t);
      const n = addrCount(lo, hi);
      if (!n) return { ok: false, txt: 'Adresa 33 e adresa funcțională OBD (nu un modul): alege alta.' };
      const per = (model.st.demo ? PER_ADDR_DEMO : PER_ADDR)[slow ? 'S' : 'F'];
      const all = lo === 0x01 && hi === 0xef;
      return {
        ok: true,
        from: all ? null : hex2(lo.toString(16)),
        to: all ? null : hex2(hi.toString(16)),
        txt: `${n} ${n === 1 ? 'adresă' : 'adrese'} · durează ≈ ${durStr(n * per)}${model.st.demo ? ' (demo)' : ''}. ${
          slow ? 'Init la 5 baud: mult mai lent, doar pentru module vechi care nu răspund la fast init.' : 'Fast init (ISO 14230), ca la calculatorul de motor.'
        } Adresa 33 (funcțională OBD) e sărită.`,
      };
    };
    const renderModsHead = () => {
      const block = motoBlock();
      const T = M.task;
      put(
        $('[data-mh]'),
        T && T.kind === 'scan'
          ? `<button class="btn" data-abort>${icon('stop', 14)} Oprește scanarea</button>`
          : `<button class="btn dark" data-scan ${block || T ? 'disabled' : ''}>${icon('scan', 14)} Scanează modulele</button>`,
      );
      const est = estimate();
      const ee = $('[data-est]');
      if (ee.textContent !== est.txt) ee.textContent = est.txt;
    };

    const modRow = (e, eng) => {
      const isEng = e.a === eng;
      const role = isEng ? null : roleFromText(e.text);
      const T = M.task;
      const st = T && T.steps[T.i];
      const working = !!(st && st.group === e.a);
      const sess = model.modSession() === e.a;
      const block = motoBlock();
      const title = isEng ? 'Calculatorul de motor (MIU)' : `${role ? `${role} — ` : ''}${e.text || 'modul fără text de identificare'}`;
      const meta = [];
      if (isEng && model.ecu.text) meta.push(esc(model.ecu.text));
      if (e.kwp === false) meta.push(`răspunde, dar nu cu KWP2000 (octeți cheie ${esc(e.kb.slice(0, 2) || '?')} ${esc(e.kb.slice(2) || '?')})`);
      else if (e.kb) meta.push(`KWP2000 · octeți cheie ${esc(e.kb.slice(0, 2))} ${esc(e.kb.slice(2))}`);
      if (e.init) meta.push(e.init === '5baud' ? 'init 5 baud' : 'fast init');
      if (!e.present && (e.infoAt || e.dtcDone)) meta.push('nu a răspuns la ultima scanare');
      let chips = '';
      if (working) chips = `<span class="chip"><i class="busy"></i>lucrez…</span>`;
      else if (sess) chips = `<span class="chip"><i class="ok"></i>sesiune deschisă</span>`;
      let btns;
      if (isEng) btns = `<a class="btn sm" href="#/erori">${icon('alert', 13)} Erorile MIU</a>`;
      else
        btns = `<button class="btn sm" data-read="${e.a}" ${block || T ? 'disabled' : ''}>${icon('refresh', 13)} Citește</button><button class="btn sm danger" data-clr="${e.a}" ${block || T || !(e.dtc && e.dtc.list) ? 'disabled' : ''}>${icon('trash', 13)} Șterge erorile</button>`;
      let d = '';
      if (!isEng) {
        const who = role || 'Modulul';
        if (e.nrc) d += `<div class="dtc-s" style="margin-top:6px">Refuză sesiunea de diagnoză: ${esc(nrcText(e.nrc))} (NRC ${esc(e.nrc)}).</div>`;
        if (e.err && !working) d += `<div class="dtc-s" style="margin-top:6px;color:var(--bad)">${esc(e.err)}</div>`;
        const r = e.dtc;
        if (!r) d += `<div class="dtc-s" style="margin-top:6px">${e.dtcDone ? 'Fără răspuns la citirea erorilor.' : 'Erori necitite — apasă „Citește”.'}</div>`;
        else if (!r.list) d += `<div class="dtc-s" style="margin-top:6px">${esc(errLine(r, who) || 'Fără listă de erori.')}</div>`;
        else if (!r.list.length) d += `<div class="dtc-s" style="margin-top:6px">${icon('check', 12)} Nicio eroare memorată.</div>`;
        else {
          const lamp = role === 'ABS' ? 'martor ABS aprins' : 'martor aprins';
          const q = `Piaggio ${role || 'modul'}`;
          const pres = r.list.filter((x) => (kwpStatus(x.s) || {}).present);
          const rest = r.list.filter((x) => !(kwpStatus(x.s) || {}).present);
          d += `<div class="mod-dtc">${[...pres, ...rest].map((x) => codeRow(x.c, x.s === undefined ? null : x.s, '', { lamp, q })).join('')}</div>`;
        }
        const c = e.clr;
        if (c && c.at >= (e.dtcDone || 0) - 5000)
          d += c.ok
            ? note('ok', 'check', 'Erorile au fost șterse; ce apare mai sus e citit după ștergere (un cod „prezent acum” e un defect activ).')
            : note('bad', 'alert', `Ștergerea a fost refuzată: ${esc(errLine(c, who) || 'fără răspuns')}`);
      }
      return `<div class="mod"><div class="mod-h"><span class="mod-a ${isEng ? 'eng' : ''}">0x${e.a}</span>
        <div><div class="dtc-t">${esc(title)} ${chips}</div><div class="dtc-s">${meta.join(' · ') || '&nbsp;'}</div></div>
        <div class="btns">${btns}</div></div>${d}</div>`;
    };

    const renderMods = () => {
      renderModsHead();
      const ms = model.modscan;
      const eng = model.engineAddrGuess();
      const list = [...model.mods.values()].filter((e) => e.present || e.infoAt || e.dtcDone || e.dtc).sort((a, b) => a.a.localeCompare(b.a));
      let h = '';
      if (ms.running) {
        h += `<div class="progress" style="margin-top:14px"><i data-mprog></i></div><p class="card-sub" style="margin-top:6px">Scanez 0x${esc(ms.from)}–0x${esc(ms.to)}${ms.init === '5baud' ? ' (5 baud)' : ''}: adresa 0x${esc(ms.cur || ms.from)} · ${ms.done}/${ms.n} · găsite ${ms.found}</p>`;
      } else if (ms.end) {
        h += `<p class="card-sub" style="margin-top:12px">Ultima scanare: 0x${esc(ms.from)}–0x${esc(ms.to)}${ms.init === '5baud' ? ' la 5 baud' : ''}, ${ms.found} ${ms.found === 1 ? 'modul răspunde' : 'module răspund'}${ms.abort ? ` — <b>oprită înainte de final</b>${ms.err ? ` (${esc(ms.err)})` : ''}` : ''}.</p>`;
      }
      if (list.length) h += `<div style="margin-top:6px">${list.map((e) => modRow(e, eng)).join('')}</div>`;
      if (ms.end && !ms.running && !list.some((e) => e.a !== eng))
        h += `<div class="empty" style="padding:22px 10px"><b>Niciun alt modul pe linia K</b>Răspunde doar calculatorul de motor — normal pe scuterele fără ABS. Dacă motocicleta are ABS cu diagnoză și nu apare aici, poate avea linia K pe alt pin sau pe altă mufă: vezi schema electrică a modelului.</div>`;
      else if (!list.length && !ms.running)
        h += `<div class="empty" style="padding:22px 10px"><b>Nicio scanare încă</b>„Scanează modulele” încearcă fiecare adresă 01–EF (≈ ${model.st.demo ? '30 s în demo' : '2 minute'}). Sau pornește diagnoza completă, de mai sus.</div>`;
      if (list.some((e) => roleFromText(e.text) === 'ABS'))
        h += `<p class="card-sub" style="margin-top:10px">La multe sisteme ABS de motocicletă martorul rămâne aprins după punerea contactului până la ~5 km/h (autotestul senzorilor de roată): e normal. Un cod care revine după un drum scurt e un defect real (senzor de roată, inel dințat, mufă).</p>`;
      put($('[data-mb]'), h);
      const bar = $('[data-mprog]');
      if (bar) bar.style.width = `${ms.n ? ((ms.done / ms.n) * 100).toFixed(1) : 0}%`;
    };

    // ---------------------------------------------------------- 3. instalatia electrica
    const rpmNow = () => {
      const r = model.metric('rpm');
      return r && !r.stale && Number.isFinite(r.v) ? r.v : null;
    };
    const renderElec = () => {
      const es = elecState();
      const block = elecBlock();
      const v = E.now();
      const vt = E.state === 'capture' ? 'captură…' : v === null ? '—' : fmtV(v, 2);
      const vn = $('[data-vnow]');
      if (vn.textContent !== vt) vn.textContent = vt;
      let h = '';
      if (es === 'nolink') h += note('', 'link', 'Conectează interfața ca să măsori tensiunea bateriei.');
      else if (es === 'wait') h += note('', 'clock', 'Aștept răspunsul interfeței…');
      else if (es === 'nofw') h += note('warn', 'alert', `Firmware-ul interfeței (${esc(model.dev.fw)}) nu are intrarea de tensiune: actualizează-l din pagina <a href="#/firmware">Firmware</a> (1.1.0 sau mai nou).`);
      else if (es === 'off')
        h += note(
          'warn',
          'battery',
          `Montează divizorul de tensiune pe ${esc(board().bat)} (100 kΩ + 10 kΩ + 100 nF, schema în <a href="#/ajutor">Ajutor</a>), apoi pornește-l în <a href="#/setari">Setări → Tensiune baterie</a>. Fără el, aplicația nu poate măsura bateria.`,
        );
      else if (es === 'nodata') h += note('', 'clock', `Aștept tensiunea de la interfață… Dacă nu apare în câteva secunde, verifică divizorul și firul spre ${esc(board().bat)}.`);
      else if (block) h += note('warn', 'alert', esc(block));
      if (E.error) h += note('bad', 'alert', esc(E.error));
      if (model.st.demo) h += `<p class="card-sub" style="margin-top:10px">Demo: asistentul comandă simulatorul (oprește motorul, îl pornește, turează) — nu ai nimic de făcut.</p>`;
      const can = es === 'ok' && !block;
      h += '<div class="steps" style="margin-top:12px">';
      ELEC_STEPS.forEach((s, i) => {
        const r = E.results[s.id];
        const cur = !!(E.step && E.step.id === s.id);
        let val = '';
        if (r) val = s.id === 'crank' ? `minim ${fmtV(r.min, 2)}` : fmtV(r.v, 2);
        h += `<div class="step ${cur ? 'cur' : r ? 'done' : ''}"><span class="n">${r && !cur ? '✓' : i + 1}</span><div>
          <div class="estep-h"><b>${esc(s.title)}</b>${r && !cur ? `<span class="estep-v">${esc(val)} ${vchip(r.verdict)}</span>` : ''}</div>
          <div style="margin-top:2px">${esc(s.say)}</div>`;
        if (s.id === 'rev')
          h += `<div class="seg" data-lights style="margin-top:8px"><button data-v="0" class="${E.lights ? '' : 'on'}">Lumini stinse</button><button data-v="1" class="${E.lights ? 'on' : ''}">Lumini aprinse</button></div>
            <div class="warnbox" style="margin-top:8px">${icon('alert', 13)} ${esc(s.warn)}</div>`;
        if (s.id === 'idle' || s.id === 'rev') h += `<div class="card-sub" data-erpm style="margin-top:6px"></div>`;
        if (cur) {
          h += `<div class="progress" style="margin-top:10px"><i data-eprog></i></div>
            <div class="btns" style="margin-top:8px;align-items:center"><button class="btn sm" data-estop>${icon('stop', 13)} Oprește</button><span class="card-sub" data-etxt></span></div>`;
        } else {
          if (r && r.verdict) h += `<div class="card-sub" style="margin-top:6px">${esc(r.verdict.text)}</div>`;
          if (r && r.rpmWarn) h += `<div class="warnbox" style="margin-top:6px">${esc(r.rpmWarn)}</div>`;
          if (r && s.id === 'crank') h += crankSvg(r);
          if (s.note && !r) h += `<div class="card-sub" style="margin-top:4px">${esc(s.note)}</div>`;
          h += `<div class="btns" style="margin-top:8px"><button class="btn sm ${r ? '' : 'dark'}" data-estart="${s.id}" ${can ? '' : 'disabled'}>${icon(s.capture ? 'record' : 'play', 13)} ${r ? 'Repetă' : s.capture ? 'Pornește captura' : 'Măsoară'}</button></div>`;
        }
        h += '</div></div>';
      });
      h += '</div>';
      if (ELEC_STEPS.some((s) => E.results[s.id])) h += `<div class="btns"><button class="btn sm" data-ereset>${icon('trash', 13)} Șterge rezultatele</button></div>`;
      put($('[data-eb]'), h);
      // progres si turatie, fara a reconstrui pasii
      const bar = $('[data-eprog]');
      if (bar) bar.style.width = `${(E.progress() * 100).toFixed(1)}%`;
      const tx = $('[data-etxt]');
      if (tx) {
        const left = Math.max(0, Math.ceil(((1 - E.progress()) * E.tDur) / 1000));
        const t =
          E.state === 'settle'
            ? `Demo: pregătesc simulatorul… ${left} s`
            : E.state === 'capture'
              ? model.st.demo
                ? `Captură: demo, pornesc motorul simulat… ${left} s`
                : `Captură: pornește motorul ACUM! ${left} s`
              : `Măsor… ${left} s · ${E._samples.length} valori`;
        if (tx.textContent !== t) tx.textContent = t;
      }
      const rpm = rpmNow();
      const rt = rpm !== null ? `Turația acum: ${fmt(rpm, 0)} rot/min` : model.connected() ? 'Turația: necunoscută (citirea live nu o are)' : 'Turația: citirea live a motorului nu rulează';
      root.querySelectorAll('[data-erpm]').forEach((el) => {
        if (el.textContent !== rt) el.textContent = rt;
      });
    };

    // ---------------------------------------------------------- 4. raport
    const report = () => buildReport({ model, elec: E, moto: M, settings, app: APP_VERSION, now: new Date() });
    const renderReport = () => {
      const pre = $('[data-report]');
      const t = report();
      if (pre.textContent !== t) pre.textContent = t;
    };
    $('[data-copy]').addEventListener('click', async () => {
      const t = report();
      try {
        await navigator.clipboard.writeText(t);
        ctx.toast('Raport copiat.');
      } catch {
        // fara acces la clipboard (ex. pagina deschisa ca fisier): selectam textul, copiezi tu
        const r = document.createRange();
        r.selectNodeContents($('[data-report]'));
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        ctx.toast('Textul e selectat: copiază-l cu Ctrl+C (sau ține apăsat pe telefon).', 'warn');
      }
    });
    $('[data-dl]').addEventListener('click', () => {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      download(`raport-diagnoza-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`, `${report()}\n`, 'text/plain;charset=utf-8');
    });

    // ---------------------------------------------------------- actiuni
    const run = (ok, what) => {
      if (!ok) ctx.toast(`${what}: altă sarcină e în curs.`, 'warn');
      update();
    };
    root.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button');
      if (!b || b.disabled || !root.contains(b)) return;
      if (b.matches('[data-full]')) run(M.full(), 'Diagnoza completă');
      else if (b.matches('[data-abort]')) M.abort();
      else if (b.matches('[data-back]')) run(M.back(), 'Înapoi la motor');
      else if (b.matches('[data-conn]')) ctx.connect();
      else if (b.matches('[data-scan]')) {
        const est = estimate();
        if (!est.ok) return ctx.toast(est.txt, 'warn');
        run(M.scan({ slow, from: est.from, to: est.to }), 'Scanarea');
      } else if (b.dataset.read) run(M.read(b.dataset.read), 'Citirea');
      else if (b.dataset.clr) {
        const e = model.mods.get(b.dataset.clr);
        const role = e ? roleFromText(e.text) : null;
        const ok = await ctx.confirm(
          `Ștergi erorile ${role ? `${role}-ului` : 'modulului'} 0x${esc(b.dataset.clr)}?`,
          `Motocicleta <b>pe loc</b>, contactul <b>pus</b>, motorul <b>oprit</b>. Se șterge memoria de erori a acestui modul; defectele prezente acum revin imediat. Aplicația le citește din nou după ștergere.`,
          'Șterge',
          true,
        );
        if (ok) run(M.clear(b.dataset.clr), 'Ștergerea');
      } else if (b.closest('[data-init]')) {
        slow = b.dataset.v === 'S';
        root.querySelectorAll('[data-init] button').forEach((x) => x.classList.toggle('on', x === b));
        update();
      } else if (b.closest('[data-lights]')) {
        E.lights = b.dataset.v === '1';
        update();
      } else if (b.dataset.estart) {
        if (b.dataset.estart === 'crank' && !model.st.demo) {
          const rpm = rpmNow();
          if (rpm !== null && rpm > 250) return ctx.toast('Motorul merge: oprește-l, apoi pornește captura și dă la demaror.', 'warn');
        }
        elecTouched = true;
        try {
          E.start(b.dataset.estart);
        } catch (e) {
          ctx.toast(e.message, 'bad');
        }
        update();
      } else if (b.matches('[data-estop]')) {
        E.stop(true);
        update();
      } else if (b.matches('[data-ereset]')) {
        E.reset();
        update();
      }
    });
    root.querySelectorAll('[data-from], [data-to]').forEach((i) => i.addEventListener('input', () => renderModsHead()));

    const update = () => {
      renderFull();
      renderMods();
      renderElec();
      renderReport();
    };
    const offs = [
      M.on('task', update),
      M.on('step', update),
      M.on('done', (L) => {
        update();
        if (L && L.kind === 'full') ctx.toast(L.ok ? 'Diagnoza completă s-a terminat — vezi raportul.' : `Diagnoza completă: ${L.err || 'oprită'}.`, L.ok ? '' : 'warn', 6000);
      }),
      M.on('reset', update),
      E.on('state', update),
      E.on('result', update),
      E.on('error', update),
    ];
    update();
    return {
      update,
      destroy() {
        offs.forEach((f) => f());
        // celelalte pagini sunt despre motor: la iesire, inapoi la el
        if (M.busy()) M.autoBack = true;
        else if (M.away && linkOpen()) M.back();
        if (E.busy()) E.stop(true);
        else if (elecTouched && model.st.demo && linkOpen()) ctx.send('SIM thr=0 auto=1').catch(() => {});
      },
    };
  },
};
