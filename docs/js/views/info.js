import { icon } from '../icons.js';
import { ktestVerdict } from '../ktest.js';
import { PIDS, pidHex } from '../obd.js';
import { asciiOf, esc, hexToBytes, timeStr } from '../util.js';
import { ktestList } from './common.js';
import { boardFromHello } from '../board.js';

// Optiunile 1A xx din KWP2000 (ISO 14230-3 / SSF 14230-3); aceleasi nume ca identificatorii UDS F187…F19D.
const OPT = {
  80: 'tabel de identificare ECU',
  81: 'tabel de scalare a identificării',
  86: 'specific producătorului',
  87: 'număr de piesă (producător vehicul)',
  88: 'număr software (producător vehicul)',
  89: 'versiune software (producător vehicul)',
  '8A': 'furnizor sistem',
  '8B': 'data fabricației ECU',
  '8C': 'număr de serie ECU',
  90: 'VIN',
  91: 'număr hardware (producător vehicul)',
  92: 'număr hardware (furnizor)',
  93: 'versiune hardware (furnizor)',
  94: 'număr software (furnizor)',
  95: 'versiune software (furnizor)',
  96: 'omologare / normă de poluare',
  97: 'denumire sistem / tip motor',
  98: 'cod atelier / serie tester',
  99: 'data programării',
  '9A': 'atelier de calibrare',
  '9B': 'data calibrării',
  '9C': 'software echipament de calibrare',
  '9D': 'data montării ECU',
};

export default {
  id: 'info',
  label: 'Info ECU',
  icon: 'chip',
  section: 'diag',
  eyebrow: 'Identificare',
  title: 'Cine e calculatorul tău.',
  sub: 'Răspunsurile de identificare ale MIU (serviciul 1A 80…9F), parametrii legăturii K-line găsiți automat, profilul folosit și, dacă există, PID-urile OBD.',

  mount(root, ctx) {
    const { model } = ctx;
    root.innerHTML = `<div class="grid">
      <article class="card s12" data-ktcard><div class="card-h"><div><span class="card-t">Autotestul interfeței</span><div class="card-sub">Fără calculator: linia K, transceiverul L9637D, ecoul la viteza liniei și alimentarea. Rulează singur la fiecare conectare.</div></div><button class="btn sm dark" data-kt>${icon('refresh', 14)} Testează interfața</button></div><div data-ktres style="margin-top:12px"></div></article>
      <article class="card s6"><div class="card-h"><span class="card-t">Legătură</span><button class="btn sm dark" data-read>${icon('refresh', 14)} Identifică din nou</button></div><dl class="kv" data-link style="margin-top:14px"></dl></article>
      <article class="card s6"><div class="card-h"><span class="card-t">Identificare MIU (1A xx)</span></div><div data-ident style="margin-top:14px"></div></article>
      <article class="card s6"><div class="card-h"><span class="card-t">Profil</span><a class="btn sm" href="#/invatare">${icon('learn', 13)} Învățare</a></div><dl class="kv" data-prof style="margin-top:14px"></dl></article>
      <article class="card s6"><div class="card-h"><span class="card-t">PID-uri OBD suportate</span><span class="card-sub" data-pc></span></div><div data-pids style="margin-top:12px"></div></article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    $('[data-read]').addEventListener('click', () => ctx.send('INFO').catch((e) => ctx.toast(e.message, 'bad')));
    $('[data-kt]').addEventListener('click', () => ctx.session.ktest().catch((e) => ctx.toast(e.message, 'bad')));
    let lastKt = '';

    let last = '';
    const update = () => {
      const m = model;
      const L = ctx.link;
      // autotestul interfetei
      const kv0 = m.ktest ? ktestVerdict(m.ktest, ctx.settings.vbat && ctx.settings.vbat.on ? ctx.settings.vbat : null) : null;
      const ktOn = !!(L && L.state === 'open' && m.dev && m.dev.ktest);
      const busy = ['connecting', 'scanning', 'info', 'modscan', 'vcap'].includes(m.st.s);
      const ktHtml = kv0
        ? `<div class="note ${kv0.level}">${icon(kv0.ok ? (kv0.level === 'warn' ? 'alert' : 'check') : 'alert', 16)}<div><b>${esc(kv0.title)}${kv0.demo ? ' (simulat în demo)' : ''}</b><br>${esc(kv0.text)}</div></div>${ktestList(kv0)}<p class="card-sub" style="margin-top:8px">Ultimul test: ${timeStr(new Date(m.ktest.time))}. Testul oprește legătura cu MIU câteva secunde, apoi reconectează singur.</p>`
        : `<div class="empty"><b>${L ? (m.dev && !m.dev.ktest ? 'Firmware vechi' : 'Încă netestată') : 'Neconectată'}</b>${L ? (m.dev && !m.dev.ktest ? `Autotestul are nevoie de firmware ${'1.2'} sau mai nou: actualizează din pagina Firmware.` : 'Apasă „Testează interfața”.') : 'Conectează interfața prin Bluetooth sau USB (sau pornește demo-ul).'}</div>`;
      const ktKey = `${ktHtml}|${ktOn}|${busy}`;
      if (ktKey !== lastKt) {
        lastKt = ktKey;
        $('[data-ktres]').innerHTML = ktHtml;
        $('[data-kt]').disabled = !ktOn || busy;
      }
      const kb = m.ecu.kb;
      const prof = m.cfg && kb && kb.kp >= 0 && m.cfg.profiles ? m.cfg.profiles[kb.kp] : null;
      const kv = [
        ['Interfață', L ? `${{ ble: 'Bluetooth', serial: 'USB', demo: 'Demo (WebAssembly)' }[L.kind]} — ${esc(L.label || '')}` : 'neconectată'],
        ['Firmware', m.dev ? `${esc(m.dev.dev)} ${esc(m.dev.fw)} (protocol ${m.dev.proto})${boardFromHello(m.dev.board) ? ` · ${esc(m.dev.board)}` : ''}` : '—'],
        ['Stare', esc(m.st.s)],
        ['Legătură MIU', esc(m.st.link || '—')],
        ['Protocol găsit', prof ? esc(prof) : kb ? `#${kb.kp}` : m.st.demo ? 'simulator' : '—'],
        ['Inițializare', kb ? `${esc(kb.init)} · adresă ECU ${esc(kb.ecu)} · țintă ${esc(kb.tgt)}` : '—'],
        ['Octeți cheie (KB1 KB2)', kb ? `<span class="mono">${esc(kb.d.replace(/(..)(..)/, '$1 $2'))}</span>${kb.kwp ? ' · KWP2000' : ''}` : '—'],
        ['Antet / lungime', kb ? `${kb.hdr === 'noaddr' ? 'fără adrese' : 'cu adrese'} · ${kb.len === 'byte' ? 'octet de lungime' : 'în octetul de format'}` : '—'],
        ['Viteză', kb ? `${kb.bd} baud` : '—'],
        ['Pauze P3 / P4', kb ? `${kb.p3} ms / ${kb.p4} ms` : m.st.p3 ? `${m.st.p3} ms / —` : '—'],
        ['Sesiune diagnoză (10 81)', kb ? (kb.sess ? 'acceptată' : 'nu e necesară / refuzată') : '—'],
        ['OBD (01 00)', m.ecu.obdOk === null ? '—' : m.ecu.obdOk ? 'răspunde' : 'nu răspunde (normal la MIU)'],
        ['VIN', m.ecu.vin ? `<span class="mono">${esc(m.ecu.vin)}</span>` : '—'],
        ['Citiri / erori', `${m.stat.rq || 0} / ${m.stat.err || 0}`],
      ];
      let id = '<div class="empty"><b>Necitit</b>Conectează-te: identificarea se face automat.</div>';
      if (m.ecu.ident.size) {
        id = `<dl class="kv">${[...m.ecu.ident.keys()]
          .sort()
          .map((o) => {
            const d = m.ecu.ident.get(o);
            const b = hexToBytes(d);
            const a = asciiOf(b);
            return `<dt>1A ${esc(o)}<br><small class="muted">${esc(OPT[o] || '')}</small></dt><dd><span class="mono">${esc(a.replace(/\./g, '').trim() ? a : '')}</span><br><small class="mono muted" style="word-break:break-all">${esc(d.replace(/(..)/g, '$1 ').trim())}</small></dd>`;
          })
          .join('')}</dl><p class="card-sub" style="margin-top:12px">Compară cu eticheta de pe calculator (sub șa / lângă baterie). Textul de identificare e folosit la alegerea automată a profilului.</p>`;
      }
      const p = m.profile;
      const pk = p
        ? [
            ['Nume', esc(p.name)],
            ['Tip', p.builtin ? 'încorporat' : 'al tău (salvat în browser)'],
            ['Se potrivește după', p.match && p.match.length ? p.match.map(esc).join(', ') : '—'],
            ['Identificatori', Object.keys(p.lids || {}).map((x) => `21 ${x}`).join(', ') || '—'],
            ['Câmpuri mapate', String(Object.values(p.lids || {}).reduce((a, L) => a + (L.fields || []).length, 0))],
          ]
        : [['Profil', 'niciunul']];
      const sup = m.ecu.obdsup;
      const pids = sup ? [...sup].filter((x) => x % 32 !== 0).sort((a, b) => a - b) : [];
      const html = `${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}|${id}|${pk.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}|${pids
        .map((x) => `<span class="chip" style="margin:0 6px 6px 0" title="${esc(PIDS[x] ? PIDS[x].name : '')}"><b class="mono">${pidHex(x)}</b>&nbsp;${esc(PIDS[x] ? PIDS[x].name : 'nedecodat de aplicație')}</span>`)
        .join('')}`;
      if (html === last) return;
      last = html;
      const [a, b, c, d] = html.split('|');
      $('[data-link]').innerHTML = a;
      $('[data-ident]').innerHTML = b;
      $('[data-prof]').innerHTML = c;
      $('[data-pids]').innerHTML = d || `<div class="empty"><b>${m.ecu.obdOk === false ? 'Fără OBD' : 'Necunoscut'}</b>${m.ecu.obdOk === false ? 'MIU răspunde doar la KWP2000 — toate valorile vin din 21 xx.' : 'Lista apare după conectare.'}</div>`;
      $('[data-pc]').textContent = sup ? `${pids.length} PID-uri` : '';
      $('[data-read]').disabled = !m.connected() || m.st.s === 'scanning' || m.st.s === 'info';
    };
    return { update };
  },
};
