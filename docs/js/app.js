// Controlerul aplicatiei Piaggio MIU: navigare, conectare (BLE / USB / demo), starea globala.
// Logica de diagnoza (identificare, profil, descoperire, citire, erori) e in session.js (testata in Node).
import { board, boardFromHello, setBoard } from './board.js';
import { ElecTest } from './electrical.js';
import { Gps } from './gps.js';
import { icon } from './icons.js';
import { BleLink, DemoLink, SerialLink } from './link.js';
import { METRICS } from './metrics.js';
import { Model } from './model.js';
import { Moto } from './moto.js';
import { Recorder } from './recorder.js';
import { Session } from './session.js';
import { ProfileStore, loadSettings, saveSettings } from './store.js';
import { Trip } from './trip.js';
import { $, $$, closeModal, confirmBox, h, modal, setText, toast } from './ui.js';
import { esc, fmt } from './util.js';
import { VIEWS } from './views/index.js';
import { Wizard } from './wizard.js';

const settings = loadSettings();
settings.board = setBoard(settings.board).id; // pinii din schema si din mesaje urmeaza placa interfetei
const model = new Model({ settings });
const profiles = new ProfileStore();
const rec = new Recorder(model);

async function linkSend(cmd) {
  if (!ctx.link || ctx.link.state !== 'open') throw new Error('Interfața nu e conectată.');
  return ctx.link.send(cmd);
}

const session = new Session({ model, profiles, settings, send: linkSend, save: () => saveSettings(settings) });
const isDemo = () => !!(ctx.link && ctx.link.kind === 'demo');

const ctx = {
  settings,
  model,
  profiles,
  session,
  rec,
  link: null,
  save: () => saveSettings(settings),
  send: (cmd) => session.send(cmd),
  connect: chooseAndConnect,
  connectKind: connect,
  disconnect,
  startPoll: () => session.startPoll(),
  stopPoll: () => session.stopPoll(),
  replan: () => session.replanSoon(300),
  isDemo,
  go: (r) => (location.hash = `#/${r}`),
  toast,
  modal,
  confirm: confirmBox,
  isDark: () => document.documentElement.dataset.theme === 'dark',
};
ctx.wizard = new Wizard({ model, session, demo: isDemo });
ctx.moto = new Moto({ model, session }); // restul motocicletei: modulele de pe linia K
ctx.elec = new ElecTest({ model, session, demo: isDemo }); // bateria si incarcarea (divizorul de pe A1 / GPIO35)
ctx.gps = new Gps({ model }); // viteza din GPS-ul telefonului, cand MIU nu o da
ctx.trip = new Trip({ model }); // parcursul (cursa), din viteza
ctx.gps.on('fix', () => (dirty = true));
ctx.gps.on('state', (s) => {
  dirty = true;
  if (s === 'on') acquireWake();
  else if (!keepAwake()) releaseWake();
});
ctx.moto.on('task', () => (acquireWake(), (dirty = true)));
ctx.moto.on('done', () => (dirty = true));
window.pmiu = ctx; // pentru depanare din consola

// Sarcinile paginii Motocicleta nu supravietuiesc unei legaturi noi / inchise.
function resetTasks() {
  ctx.wizard.cancel();
  ctx.moto.reset();
  ctx.elec.reset();
}

// jurnal de trafic pentru terminalul din Laborator
ctx.term = [];
const termPush = (dir, text) => {
  ctx.term.push({ dir, text, time: Date.now() });
  if (ctx.term.length > 600) ctx.term.splice(0, 100);
  model.emit('term');
};
model.on('tx', (cmd) => termPush('tx', cmd));
model.on('rawline', (l) => termPush('dm', l));

// ------------------------------------------------------------------ legatura
function chooseAndConnect() {
  const ble = BleLink.supported();
  const ser = SerialLink.supported();
  const choice = (kind, ic, title, sub, ok) =>
    `<button class="choice" data-k="${kind}" ${ok ? '' : 'disabled'}><span class="ic">${icon(ic, 20)}</span><span><b>${title}</b><span>${sub}</span></span></button>`;
  modal({
    title: 'Conectare la interfață',
    body: `<p>Alege cum vorbește aplicația cu ESP32-ul de pe scuter.</p>
      ${choice('ble', 'bt', 'Bluetooth', ble ? 'Fără fir, de pe telefon sau laptop (PiaggioMIU).' : 'Browserul nu are Web Bluetooth: folosește Chrome sau Edge (Android, Windows, macOS, Linux). Pe iPhone: aplicația Bluefy.', ble)}
      ${choice('serial', 'usb', 'Cablu USB', ser ? 'ESP32 legat la calculator (Chrome / Edge pe desktop).' : 'Browserul nu are Web Serial: folosește Chrome sau Edge pe calculator.', ser)}
      ${choice('demo', 'demo', 'Mod demo', 'Firmware-ul real rulează în browser cu un simulator MIU. Fără scuter.', DemoLink.supported())}`,
    actions: [],
    onMount: (box) =>
      $$('.choice', box).forEach((b) =>
        b.addEventListener('click', () => {
          closeModal();
          connect(b.dataset.k);
        }),
      ),
  });
}

let helloTimer = null;

async function connect(kind) {
  if (ctx.link) await disconnect(true);
  const L = kind === 'ble' ? new BleLink() : kind === 'serial' ? new SerialLink() : new DemoLink();
  ctx.link = L;
  resetTasks();
  model.reset();
  session.reset();
  L.on('line', (line) => {
    if (line[0] === '{') {
      termPush('rx', line);
      model.handle(line);
    } else model.emit('rawline', line);
  });
  L.on('state', (s, info) => onLinkState(L, s, info));
  try {
    await L.open();
  } catch (e) {
    if (ctx.link === L) ctx.link = null;
    if (!/selectat/.test(e.message)) toast(`Conectare eșuată: ${e.message}`, 'bad');
    chrome();
    return;
  }
  settings.lastLink = kind;
  ctx.save();
  greet(kind === 'serial' ? 3 : 1);
}

// HELLO (repetat pe USB: ESP32 poate reporni la deschiderea portului)
function greet(tries) {
  clearTimeout(helloTimer);
  const t0 = model.lines;
  session.hello(isDemo()).catch(() => {});
  if (tries > 1)
    helloTimer = setTimeout(() => {
      if (!model.dev && model.lines === t0) greet(tries - 1);
    }, 1600);
}

function onLinkState(L, s, info) {
  if (L !== ctx.link) return;
  if (s === 'open' && info && info.reconnected) {
    toast('Bluetooth reconectat.');
    greet(1);
  } else if (s === 'reconnecting') {
    toast('Legătura Bluetooth s-a pierdut — reconectez…', 'warn');
  } else if (s === 'closed') {
    if (info && info.lost) toast('Interfața s-a deconectat.', 'warn');
    ctx.link = null;
    resetTasks();
    model.st = { ...model.st, s: 'idle' };
    session.reset();
    releaseWake();
  }
  chrome();
}

// foreign: alta interfata decat PiaggioMIU (nu-i trimitem nici DISCONNECT)
async function disconnect(silent = false, foreign = false) {
  const L = ctx.link;
  session.reset();
  session.pollWanted = false;
  resetTasks();
  if (!L) return;
  try {
    if (L.state === 'open' && !foreign) await L.send('DISCONNECT').catch(() => {});
    await L.close();
  } catch {
    /* */
  }
  ctx.link = null;
  releaseWake();
  if (!silent) toast('Deconectat.');
  chrome();
  if (!silent) setTimeout(applyUpdate, 500);
}

// Placa interfetei, spusa de firmware-ul 1.2.1+ in HELLO: o tinem minte, iar pinii din aplicatie o urmeaza.
function onBoard(name) {
  const id = boardFromHello(name); // null: firmware vechi sau simulatorul din demo
  if (!id || id === settings.board) return;
  settings.board = setBoard(id).id;
  ctx.save();
  $$('[data-pin]').forEach((el) => (el.textContent = board()[el.dataset.pin] || el.textContent));
  if (currentView && (currentView.id === 'ajutor' || currentView.id === 'firmware')) route();
  toast(`Placa interfeței: ${board().name}. Schema și pinii din aplicație s-au potrivit după ea.`, '', 6000);
}

// mesaje pentru utilizator
model.on('msg', (m) => {
  if (m.t === 'hello') {
    clearTimeout(helloTimer);
    onBoard(m.board);
  }
  else if (m.t === 'st') onDeviceState(m);
  else if (m.t === 'err') toast(`${m.c}: ${m.m}`, 'warn');
  else if (m.t === 'log' && (m.l === 'w' || m.l === 'e')) toast(m.m, m.l === 'e' ? 'bad' : 'warn', 6000);
  else if (m.t === 'clr') {
    const who = m.m ? `modulului 0x${m.m}` : m.src === 'kwp' ? 'MIU' : 'OBD';
    toast(m.ok ? `Erorile ${who} au fost șterse.` : `Ștergerea erorilor ${who} a fost refuzată${m.nrc ? ` (NRC ${m.nrc}${m.nrc === '22' ? ': oprește motorul, lasă contactul pus' : ''})` : m.err ? ` (${m.err})` : ''}.`, m.ok ? '' : 'bad', 6000);
  }
  dirty = true;
});
session.on('notice', (kind, text) => toast(text, kind === 'ok' ? '' : kind, 8000));
session.on('wrongdev', (dev) => {
  toast(`„${dev}” nu e o interfață Piaggio MIU. M-am deconectat fără să-i trimit vreo comandă: alege „PiaggioMIU” din listă.`, 'bad', 10000);
  disconnect(true, true);
});
session.on('profile', () => (dirty = true));
model.on('state', () => (dirty = true));

// ecranul ramane aprins cat citeste live sau cat lucreaza la o sarcina lunga (scanare, captura, module)
const keepAwake = () => ['polling', 'modscan', 'vcap'].includes(model.st.s) || ctx.moto.busy() || ctx.elec.busy() || ctx.gps.state === 'on';
function onDeviceState(m) {
  if (keepAwake()) acquireWake();
  else if (m.s !== 'scanning' && m.s !== 'info') releaseWake();
}

// ------------------------------------------------------------------ ecran mereu aprins
let wake = null;
async function acquireWake() {
  if (!settings.wake || wake || !('wakeLock' in navigator) || document.hidden) return;
  try {
    wake = await navigator.wakeLock.request('screen');
    wake.addEventListener('release', () => (wake = null));
  } catch {
    wake = null;
  }
}
function releaseWake() {
  if (wake) wake.release().catch(() => {});
  wake = null;
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && keepAwake()) acquireWake();
  if (document.hidden) ctx.trip.flush();
});
window.addEventListener('pagehide', () => ctx.trip.flush());

// ------------------------------------------------------------------ navigare
let current = null;
let currentView = null;
let dirty = true;

function buildNav() {
  const nav = $('#nav');
  const sec = (label, items) =>
    `<div class="nav-label">${label}</div>${items
      .map((v) => `<a href="#/${v.id}" data-r="${v.id}"><span class="ic">${icon(v.icon, 17)}</span><span class="lbl">${v.label}</span>${v.badge ? '<span class="badge" data-badge></span>' : ''}</a>`)
      .join('')}`;
  nav.innerHTML = sec('Diagnoză', VIEWS.filter((v) => v.section === 'diag')) + '<div class="nav-sep"></div>' + sec('Unelte', VIEWS.filter((v) => v.section === 'tools'));
  const tabs = ['bord', 'panou', 'erori', 'moto'];
  $('#tabbar').innerHTML =
    tabs
      .map((id) => VIEWS.find((v) => v.id === id))
      .map((v) => `<a href="#/${v.id}" data-r="${v.id}"><span class="ic">${icon(v.icon, 18)}</span>${v.tab || v.label}${v.badge ? '<i class="dot" hidden></i>' : ''}</a>`)
      .join('') + `<a href="#" id="tab-more"><span class="ic">${icon('menu', 18)}</span>Meniu</a>`;
  $('#tab-more').addEventListener('click', (e) => {
    e.preventDefault();
    $('#side').classList.add('open');
  });
}

function route() {
  const id = (location.hash.match(/^#\/([\w-]+)/) || [])[1] || VIEWS[0].id;
  const v = VIEWS.find((x) => x.id === id) || VIEWS[0];
  if (current && current.destroy) current.destroy();
  currentView = v;
  $$('[data-r]').forEach((a) => a.classList.toggle('active', a.dataset.r === v.id));
  setText($('#crumb'), v.label);
  setText($('#eyebrow'), v.eyebrow);
  setText($('#title'), v.title);
  document.title = `${v.label} — Piaggio MIU`;
  const root = $('#view');
  root.innerHTML = '';
  current = v.mount(root, ctx) || {};
  $('#side').classList.remove('open');
  dirty = true;
  tick(true);
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ elemente comune (bara laterala)
function linkLabel() {
  const L = ctx.link;
  if (!L) return { name: 'Nicio interfață', sub: 'Bluetooth · USB · Demo', ic: 'link' };
  const kind = { ble: 'Bluetooth', serial: 'USB', demo: 'Demo' }[L.kind];
  const fw = model.dev ? `FW ${model.dev.fw}` : L.state === 'open' ? 'aștept răspuns…' : L.state;
  return { name: L.kind === 'demo' ? 'Simulator MIU' : L.label || 'PiaggioMIU', sub: `${fw} · ${kind}`, ic: { ble: 'bt', serial: 'usb', demo: 'demo' }[L.kind] };
}

function stateText() {
  const s = model.st.s;
  if (!ctx.link) return ['deconectat', ''];
  if (ctx.link.state !== 'open') return [ctx.link.state === 'reconnecting' ? 'reconectare' : 'deschid…', 'busy'];
  if (model.st.m) {
    // sesiune cu alt modul (pagina Motocicleta)
    const a = `0x${String(model.st.m).toUpperCase()}`;
    return { connecting: [`caut modulul ${a}…`, 'busy'], connected: [`modulul ${a}`, 'on'], info: [`identific ${a}`, 'busy'], error: [`${a} nu răspunde`, 'err'] }[s] || [`modulul ${a}`, 'busy'];
  }
  return (
    {
      idle: ['interfață ok', 'on'],
      connecting: ['caut MIU…', 'busy'],
      connected: ['MIU conectat', 'on'],
      polling: ['citire live', 'on'],
      scanning: ['scanare', 'busy'],
      info: ['identificare', 'busy'],
      lost: ['MIU pierdut', 'busy'],
      error: ['MIU nu răspunde', 'err'],
      modscan: ['scanez modulele', 'busy'],
      vcap: ['captură tensiune', 'busy'],
    }[s] || [s, '']
  );
}
ctx.stateText = stateText;

function chrome() {
  const s = model.st.s;
  const linkOpen = ctx.link && ctx.link.state === 'open';
  const st = stateText();
  setText($('#cta-txt'), linkOpen || (ctx.link && ctx.link.state !== 'closed') ? 'Deconectare' : 'Conectare');
  const ci = linkOpen ? 'x' : 'plus';
  if ($('#cta-ic').dataset.ic !== ci) {
    $('#cta-ic').innerHTML = icon(ci, 16, 2);
    $('#cta-ic').dataset.ic = ci;
  }
  setText($('#cta-state'), st[0]);
  $('#cta-dot').className = st[1];
  const hz = s === 'polling' ? model.stat.hz : 0;
  setText($('#rate-v'), fmt(hz || 0, 1));
  const ll = linkLabel();
  setText($('#dev-name'), ll.name);
  setText($('#dev-sub'), ll.sub);
  if ($('#dev-ic').dataset.ic !== ll.ic) {
    $('#dev-ic').innerHTML = icon(ll.ic, 16);
    $('#dev-ic').dataset.ic = ll.ic;
  }
  const n = model.dtcCount();
  $$('[data-badge]').forEach((b) => {
    b.textContent = n ? String(n) : '';
    b.hidden = !n;
    b.className = `badge ${n ? 'dark' : ''}`;
    b.closest('a').classList.toggle('has-badge', !!n);
  });
  $$('#tabbar .dot').forEach((d) => (d.hidden = !n));
  $('#rec-btn').style.color = rec.active ? 'var(--bad)' : '';
  $('#rec-btn').title = rec.active ? 'Oprește înregistrarea' : 'Pornește înregistrarea';
  if (currentView) setText($('#subtitle'), typeof currentView.sub === 'function' ? currentView.sub(ctx) : currentView.sub || '');
  setText($('#veh-name'), settings.vehicle.name);
  setText($('#veh-engine'), settings.vehicle.engine);
}

let lastFull = 0;
function tick(force = false) {
  const now = performance.now();
  if (!force && !dirty && now - lastFull < 1000) return;
  if (document.hidden && !force) return;
  dirty = false;
  lastFull = now;
  chrome();
  if (current && current.update) {
    try {
      current.update();
    } catch (e) {
      console.error(e);
    }
  }
}
setInterval(() => tick(false), 120);

// ------------------------------------------------------------------ cautare rapida (Ctrl+K)
function palette() {
  closeModal();
  const items = [
    ...VIEWS.map((v) => ({ t: v.label, s: 'pagină', run: () => ctx.go(v.id) })),
    ...Object.entries(METRICS).map(([k, m]) => ({ t: m.name, s: 'parametru', run: () => ctx.go(`live?${k}`) })),
    { t: 'Conectare…', s: 'acțiune', run: () => chooseAndConnect() },
    { t: 'Mod demo', s: 'acțiune', run: () => connect('demo') },
    { t: 'Bordul scuterului (viteză, martori, erori pe înțeles)', s: 'pagină', run: () => ctx.go('bord') },
    { t: 'Viteză din GPS (pornește / oprește)', s: 'acțiune', run: () => (ctx.gps.running ? ctx.gps.stop() : ctx.gps.start(), (settings.gps = ctx.gps.running), ctx.save(), ctx.go('bord')) },
    { t: 'Citește erorile', s: 'acțiune', run: () => (ctx.go('erori'), ctx.send('DTC').catch((e) => toast(e.message, 'bad'))) },
    { t: 'Învață harta MIU (asistent)', s: 'acțiune', run: () => ctx.go('invatare') },
    { t: 'Diagnoza întregii motociclete (module, ABS, raport)', s: 'acțiune', run: () => ctx.go('moto') },
    { t: 'Testul bateriei și al încărcării', s: 'acțiune', run: () => ctx.go('moto') },
    { t: 'Pornește citirea live', s: 'acțiune', run: () => session.startPoll().catch((e) => toast(e.message, 'bad')) },
  ];
  const scrim = h('<div class="scrim"></div>');
  const box = h(`<div class="palette" role="dialog" aria-label="Căutare"><input placeholder="Caută parametri, pagini, acțiuni…" aria-label="Caută"><ul></ul></div>`);
  document.body.append(scrim, box);
  const input = $('input', box);
  const ul = $('ul', box);
  let sel = 0;
  let list = items;
  const close = () => {
    scrim.remove();
    box.remove();
  };
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const render = () => {
    const q = norm(input.value.trim());
    list = items.filter((i) => !q || norm(i.t).includes(q)).slice(0, 12);
    sel = Math.min(sel, list.length - 1);
    ul.innerHTML = list.map((i, k) => `<li class="${k === sel ? 'sel' : ''}" data-k="${k}"><span>${esc(i.t)}</span><small>${i.s}</small></li>`).join('');
  };
  input.addEventListener('input', () => ((sel = 0), render()));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') sel = Math.min(list.length - 1, sel + 1);
    else if (e.key === 'ArrowUp') sel = Math.max(0, sel - 1);
    else if (e.key === 'Enter' && list[sel]) {
      close();
      list[sel].run();
      return;
    } else if (e.key === 'Escape') return close();
    else return;
    e.preventDefault();
    render();
  });
  ul.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    close();
    list[+li.dataset.k].run();
  });
  scrim.addEventListener('click', close);
  render();
  input.focus();
}

// ------------------------------------------------------------------ offline, actualizari, instalare
let swWaiting = null;
function applyUpdate() {
  // versiunea noua se activeaza doar cand nu suntem legati la scuter si nu inregistram
  if (swWaiting && !ctx.link && !rec.active && !document.querySelector('.modal')) {
    swWaiting.postMessage('skip');
    swWaiting = null;
  }
}
ctx.applyUpdate = applyUpdate;

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:' || /[?&]nosw/.test(location.search)) return;
  // Pagina poate fi controlata la inceput de service worker-ul altei aplicatii de pe acelasi domeniu, daca
  // scope-ul aceleia o include (ex. un site publicat la radacina domeniului): cand cel propriu preia
  // controlul, reincarcam o data.
  let hasCtl = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hasCtl) {
      hasCtl = true; // prima instalare: nimic de reincarcat
      return;
    }
    if (!reloading) {
      reloading = true;
      location.reload();
    }
  });
  navigator.serviceWorker
    .register('sw.js')
    .then((reg) => {
      const watch = (w) => {
        if (!w) return;
        const check = () => {
          if (w.state !== 'installed' || !navigator.serviceWorker.controller) return;
          swWaiting = w;
          if (ctx.link) toast('Versiune nouă a aplicației descărcată — se aplică după deconectare.');
          applyUpdate();
        };
        if (w.state === 'installed') check();
        else w.addEventListener('statechange', check);
      };
      watch(reg.waiting);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      setInterval(() => reg.update().catch(() => {}), 3600 * 1000);
    })
    .catch((e) => console.warn('sw', e));
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // butonul de instalare e in Setari
  ctx.installPrompt = e;
});
window.addEventListener('appinstalled', () => (ctx.installPrompt = null));

// ------------------------------------------------------------------ pornire
function applyTheme() {
  let t = settings.theme;
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  $('#theme-btn').innerHTML = icon(t === 'dark' ? 'sun' : 'moon', 18);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#121315' : '#e5e6e8');
  model.emit('theme', t);
}
ctx.applyTheme = applyTheme;

function init() {
  // textele de marca (si daca pagina a fost servita initial dintr-o alta aplicatie de pe domeniu)
  $$('.brand span, .crumbs > span:first-of-type').forEach((e) => (e.textContent = 'Piaggio MIU'));
  $('.brand-mark').innerHTML = icon('scooter', 18, 1.9);
  buildNav();
  $('#menu-btn').innerHTML = icon('menu', 18);
  $('#search-btn').innerHTML = icon('search', 18);
  $('#side-close').innerHTML = icon('menu', 18);
  $('#veh-chev').innerHTML = icon('chevron', 16);
  $('#rate-ic').innerHTML = icon('bolt', 16);
  $('#rec-btn').innerHTML = icon('record', 18);
  $('#veh-avatar').textContent = (settings.vehicle.name || 'P')[0].toUpperCase();
  applyTheme();
  $('#cta').addEventListener('click', () => (ctx.link ? disconnect() : chooseAndConnect()));
  $('#menu-btn').addEventListener('click', () => $('#side').classList.add('open'));
  $('#side-close').addEventListener('click', () => {
    if (matchMedia('(max-width: 899px)').matches) $('#side').classList.remove('open');
  });
  $('#vehicle').addEventListener('click', () => ctx.go('setari'));
  $('#device').addEventListener('click', () => (ctx.link ? ctx.go('info') : chooseAndConnect()));
  $('#search-btn').addEventListener('click', palette);
  $('#theme-btn').addEventListener('click', () => {
    settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    ctx.save();
    applyTheme();
  });
  $('#rec-btn').addEventListener('click', async () => {
    try {
      if (rec.active) {
        const m = await rec.stop();
        toast(`Înregistrare salvată (${m.rows} rânduri) — vezi Jurnal.`);
      } else {
        if (model.st.s !== 'polling') toast('Pornește citirea live ca înregistrarea să aibă date.', 'warn');
        await rec.start(settings.recRate || 5);
        toast('Înregistrare pornită.');
      }
    } catch (e) {
      toast(`Înregistrare: ${e.message}`, 'bad');
    }
    chrome();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      palette();
    }
  });
  document.addEventListener('click', (e) => {
    const side = $('#side');
    if (side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('#menu-btn, #tab-more')) side.classList.remove('open');
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => settings.theme === 'auto' && applyTheme());
  window.addEventListener('hashchange', route);
  route();
  registerSW();
  if (/[?&]demo\b/.test(location.search)) connect('demo');
  resumeGps();
}

// GPS-ul porneste singur doar daca utilizatorul l-a pornit data trecuta si permisiunea e deja data
// (fara sa cerem permisiunea la incarcarea paginii).
async function resumeGps() {
  if (!settings.gps || !navigator.permissions || !navigator.geolocation) return;
  try {
    const p = await navigator.permissions.query({ name: 'geolocation' });
    if (p.state === 'granted') ctx.gps.start();
  } catch {
    /* */
  }
}

init();
