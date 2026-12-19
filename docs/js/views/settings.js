import { BOARDS, BOARD_IDS, board, boardFromHello, setBoard } from '../board.js';
import { icon } from '../icons.js';
import { PROFILE_APP, exportProfile, importProfile, validateProfile } from '../profiles.js';
import { download } from '../recorder.js';
import { ADC_DEFAULTS, VBAT_DEFAULTS, adcValue, ntcMv, vbatVolts } from '../sensors.js';
import { DEFAULTS, idb } from '../store.js';
import { SPEED_MAX, speedMaxOf } from '../bord.js';
import { esc, fmt } from '../util.js';
import { APP_VERSION } from '../version.js';
import { PAINTS } from './bord.js';

// Adresa depozitului, dedusa din adresa GitHub Pages (utilizator.github.io/depozit/).
function repoUrl() {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
  if (!m) return null;
  const seg = location.pathname.split('/').filter(Boolean)[0];
  return `https://github.com/${m[1]}/${seg || `${m[1]}.github.io`}`;
}

const mb = (b) => `${(b / 1048576).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} MB`;
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const fileName = (s) => (s || 'miu').replace(/[^\w-]+/g, '_').slice(0, 40);

const ADC_FIELDS = {
  ntc: [
    ['r25', 'R25 (Ω)', 'rezistența sondei la 25 °C'],
    ['beta', 'Beta (K)', 'din fișa sondei, de obicei 3435–3950'],
    ['rp', 'Rezistor spre 3V3 (Ω)', 'cel din montaj (2200)'],
    ['vref', 'Tensiune 3V3 (mV)', 'măsurată pe placă, de obicei 3300'],
    ['off', 'Corecție (°C)', 'se adună la rezultat'],
  ],
  linear: [
    ['a', 'Pantă a', 'valoare = a × mV + b'],
    ['b', 'Decalaj b', ''],
  ],
};

export default {
  id: 'setari',
  label: 'Setări',
  icon: 'gear',
  section: 'tools',
  eyebrow: 'Preferințe',
  title: 'Aplicația, pe gustul tău.',
  sub: 'Aspect, bord, scuter, profilul MIU, senzorul propriu, tensiunea bateriei, comportament la conectare și datele salvate în acest browser.',

  mount(root, ctx) {
    const { settings, profiles, model, session } = ctx;
    const repo = repoUrl();
    root.innerHTML = `<div class="grid">
      <article class="card s6"><div class="card-t">Aspect</div>
        <div class="opt"><div><b>Temă</b><span>Automat urmează setarea telefonului / calculatorului.</span></div>
          <div class="seg" data-theme>${[
            ['light', 'Luminoasă'],
            ['dark', 'Întunecată'],
            ['auto', 'Automat'],
          ]
            .map(([v, l]) => `<button data-v="${v}" class="${settings.theme === v ? 'on' : ''}">${l}</button>`)
            .join('')}</div></div>
        <div class="opt"><div><b>Mod expert</b><span>Arată în Laborator comenzile care pot scrie în ECU (RAW!).</span></div><span class="switch"><input type="checkbox" data-expert ${settings.expert ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Zona roșie a turometrului</b><span>Turația de la care arcul devine roșu (rot/min).</span></div><input class="input" data-redline type="number" min="3000" max="15000" step="250" value="${settings.redline || DEFAULTS.redline}" style="width:100px"></div>
      </article>
      <article class="card s6"><div class="card-t">Bord</div>
        <div class="opt"><div><b>Culoarea scuterului</b><span>Caroseria din spatele ceasului; o schimbi și direct din Bord.</span></div><select class="input" data-bpaint style="width:auto">${PAINTS.map(([k, n]) => `<option value="${k}" ${(settings.paint || 'menta') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="opt"><div><b>Scala vitezometrului</b><span>Până la ce viteză merge scala (km/h).</span></div>
          <div class="seg" data-spmax>${SPEED_MAX.map((v) => `<button data-v="${v}" class="${speedMaxOf(settings) === v ? 'on' : ''}">${v}</button>`).join('')}</div></div>
        <div class="opt"><div><b>Martorul de temperatură</b><span>Se aprinde roșu la eroarea de supraîncălzire raportată de MIU (P0217). Opțional, și peste un prag ales de tine din manualul modelului; gol = fără prag.</span></div><input class="input" data-tempwarn type="number" min="60" max="160" step="1" placeholder="°C" value="${settings.tempWarn ?? ''}" style="width:90px"></div>
      </article>
      <article class="card s6"><div class="card-t">Scuter</div>
        <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px">
          <label class="field"><span>Nume</span><input class="input" data-vname maxlength="40" value="${esc(settings.vehicle.name)}"></label>
          <label class="field"><span>Motor / calculator</span><input class="input" data-vengine maxlength="60" value="${esc(settings.vehicle.engine)}"></label>
        </div>
        <p class="card-sub" style="margin-top:10px">Apare în bara laterală și în fișierele CSV exportate.</p>
      </article>
      <article class="card s6"><div class="card-t">Profil MIU</div>
        <p class="card-sub">Profilul spune ce octet din răspunsurile 21 xx e fiecare valoare. „Automat” îl alege după identificarea ECU-ului.</p>
        <label class="field" style="margin-top:12px"><span>Profil folosit</span><select class="input" data-prof></select></label>
        <dl class="kv" data-profinfo style="margin-top:14px"></dl>
        <div class="btns" style="margin-top:14px">
          <button class="btn sm" data-pexport>${icon('save', 13)} Exportă profilul</button>
          <button class="btn sm" data-pedit>${icon('learn', 13)} Editează în Învățare</button>
          <button class="btn sm danger" data-pdel>${icon('trash', 13)} Șterge profilul</button>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Senzor extern (<span data-pin="oil">${esc(board().oil)}</span>)</div>
        <p class="card-sub">De obicei o sondă NTC pentru temperatura uleiului (montaj în Ajutor). Apare ca „Temperatură ulei” dacă MIU nu o trimite.</p>
        <div class="opt"><div><b>Tip</b><span>NTC = termistor cu divizor; liniar = senzor cu ieșire în tensiune.</span></div>
          <div class="seg" data-amode>${[
            ['none', 'Fără'],
            ['ntc', 'NTC'],
            ['linear', 'Liniar'],
          ]
            .map(([v, l]) => `<button data-v="${v}">${l}</button>`)
            .join('')}</div></div>
        <div class="grid" data-afields style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px"></div>
        <dl class="kv" data-apreview style="margin-top:14px"></dl>
      </article>
      <article class="card s6"><div class="card-t">Tensiune baterie (<span data-pin="bat">${esc(board().bat)}</span>)</div>
        <p class="card-sub">Divizorul de 100 kΩ / 10 kΩ (+ 100 nF) de pe +12 V al mufei de diagnoză spre pinul <span data-pin="bat">${esc(board().bat)}</span> (montaj în <a href="#/ajutor">Ajutor</a>). Pentru testul bateriei, al demarorului și al încărcării din pagina <a href="#/moto">Motocicletă</a>.</p>
        <div class="opt"><div><b>Divizor montat</b><span data-vbstate>Interfața trimite tensiunea de 2 ori pe secundă.</span></div><span class="switch"><input type="checkbox" data-vbon ${settings.vbat && settings.vbat.on ? 'checked' : ''}><i></i></span></div>
        <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px">
          <label class="field"><span>Raportul divizorului</span><input class="input" data-vbratio inputmode="decimal"><small class="card-sub">(R3 + R4) / R4 — 11 pentru 100 k / 10 k</small></label>
          <div class="field"><span>Calibrare cu multimetrul (V)</span><div style="display:flex;gap:6px"><input class="input" data-vbmeas inputmode="decimal" placeholder="ex. 12,64" style="min-width:0"><button class="btn sm" data-vbcal>Calibrează</button></div><small class="card-sub">tensiunea la bornele bateriei, măsurată acum</small></div>
        </div>
        <dl class="kv" data-vbprev style="margin-top:14px"></dl>
        <div class="btns" style="margin-top:12px"><button class="btn sm" data-vbreset>${icon('refresh', 13)} Fără calibrare</button></div>
      </article>
      <article class="card s6"><div class="card-t">Conectare</div>
        <div class="opt"><div><b>Placa interfeței</b><span>Schema, pinii și pașii din Firmware urmează placa. Firmware-ul 1.2.1 sau mai nou o spune singur la conectare.</span></div><select class="input" data-board style="width:auto">${BOARD_IDS.map((k) => `<option value="${k}" ${settings.board === k ? 'selected' : ''}>${esc(BOARDS[k].name)}</option>`).join('')}</select></div>
        <div class="opt"><div><b>Citire live automată</b><span>Pornește citirea parametrilor imediat ce MIU răspunde.</span></div><span class="switch"><input type="checkbox" data-autopoll ${settings.autoPoll ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Citește erorile la conectare</b><span>O singură dată, ca să vezi imediat dacă MIU are coduri memorate.</span></div><span class="switch"><input type="checkbox" data-autodtc ${settings.autoDtc !== false ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Caută singur identificatorii 21 xx</b><span>La un MIU fără profil, scanează 21 01…FE la prima conectare (cam un minut).</span></div><span class="switch"><input type="checkbox" data-autoscan ${settings.autoScan !== false ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Ecran mereu aprins</b><span>Cât timp citirea live rulează (dacă browserul permite).</span></div><span class="switch"><input type="checkbox" data-wake ${settings.wake ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Mod demo</b><span>Firmware-ul real, rulat în browser cu un simulator MIU. Bun de încercat fără scuter.</span></div><button class="btn sm" data-demo>${icon('demo', 14)} Pornește</button></div>
      </article>
      <article class="card s6"><div class="card-t">Date salvate în acest browser</div>
        <dl class="kv" data-store style="margin-top:14px"></dl>
        <div class="btns" style="margin-top:14px">
          <button class="btn sm" data-persist>${icon('save', 13)} Protejează datele</button>
          <button class="btn sm" data-export>${icon('save', 13)} Exportă setările</button>
          <button class="btn sm" data-import>${icon('file', 13)} Importă</button>
          <button class="btn sm danger" data-wipe>${icon('trash', 13)} Șterge tot</button>
        </div>
        <p class="card-sub" style="margin-top:10px">Exportul conține setările și profilurile MIU făcute de tine. Înregistrările le exporți din Jurnal, în CSV.</p>
      </article>
      <article class="card s6"><div class="card-t">Instalare ca aplicație</div>
        <div data-install style="margin-top:10px"></div>
      </article>
      <article class="card s6"><div class="card-t">Despre</div>
        <dl class="kv" style="margin-top:14px">
          <dt>Aplicație</dt><dd>Piaggio MIU ${esc(APP_VERSION)}</dd>
          <dt>Firmware interfață</dt><dd data-fw>—</dd>
          <dt>Compatibil</dt><dd>Chrome / Edge pe Android, Windows, macOS, Linux, ChromeOS (Bluetooth și USB). iPhone: Bluetooth doar prin browserul Bluefy.</dd>
          <dt>Font</dt><dd>Inter (SIL Open Font License 1.1)</dd>
          ${repo ? `<dt>Cod sursă</dt><dd><a href="${esc(repo)}" target="_blank" rel="noopener">${esc(repo.replace('https://', ''))}</a></dd>` : ''}
        </dl>
        <p class="card-sub" style="margin-top:12px">Folosire pe propria răspundere. Nu e afiliată cu Piaggio sau Magneti Marelli.</p>
      </article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    const onChange = (sel, fn) => $(sel).addEventListener('change', fn);

    // ---------------------------------------------------------- aspect, scuter, conectare
    root.querySelectorAll('[data-theme] button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.theme = b.dataset.v;
        ctx.save();
        ctx.applyTheme();
        root.querySelectorAll('[data-theme] button').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    onChange('[data-expert]', (e) => {
      settings.expert = e.target.checked;
      ctx.save();
    });
    onChange('[data-redline]', (e) => {
      const v = num(e.target.value);
      settings.redline = v && v >= 3000 && v <= 15000 ? Math.round(v / 250) * 250 : DEFAULTS.redline;
      e.target.value = settings.redline;
      ctx.save();
    });
    onChange('[data-board]', (e) => {
      settings.board = setBoard(e.target.value).id;
      ctx.save();
      root.querySelectorAll('[data-pin]').forEach((el) => (el.textContent = board()[el.dataset.pin] || el.textContent));
    });
    onChange('[data-bpaint]', (e) => {
      settings.paint = e.target.value;
      ctx.save();
    });
    root.querySelectorAll('[data-spmax] button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.speedMax = Number(b.dataset.v);
        ctx.save();
        root.querySelectorAll('[data-spmax] button').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    onChange('[data-tempwarn]', (e) => {
      const v = num(e.target.value);
      settings.tempWarn = v !== null && v >= 60 && v <= 160 ? Math.round(v) : null;
      e.target.value = settings.tempWarn ?? '';
      ctx.save();
      if (v !== null && settings.tempWarn === null) ctx.toast('Pragul trebuie să fie între 60 și 160 °C.', 'warn');
    });
    const saveVehicle = () => {
      settings.vehicle.name = $('[data-vname]').value.trim() || DEFAULTS.vehicle.name;
      settings.vehicle.engine = $('[data-vengine]').value.trim() || DEFAULTS.vehicle.engine;
      ctx.save();
      const av = document.getElementById('veh-avatar');
      if (av) av.textContent = settings.vehicle.name[0].toUpperCase();
    };
    onChange('[data-vname]', saveVehicle);
    onChange('[data-vengine]', saveVehicle);
    for (const [sel, key] of [
      ['[data-autopoll]', 'autoPoll'],
      ['[data-autodtc]', 'autoDtc'],
      ['[data-autoscan]', 'autoScan'],
      ['[data-wake]', 'wake'],
    ])
      onChange(sel, (e) => {
        settings[key] = e.target.checked;
        ctx.save();
      });
    $('[data-demo]').addEventListener('click', () => {
      ctx.connectKind('demo');
      ctx.go('bord');
    });

    // ---------------------------------------------------------- profil MIU
    const selected = () => {
      const id = settings.profileId || 'auto';
      if (id === 'auto') return model.profile;
      if (id === 'none') return null;
      return profiles.get(id);
    };
    const profUi = () => {
      const sel = $('[data-prof]');
      const id = settings.profileId || 'auto';
      const opts = [
        ['auto', 'Automat (după identificarea ECU)'],
        ['none', 'Fără profil (doar octeți bruți)'],
        ...profiles.all().map((p) => [p.id, p.builtin ? `${p.name} (încorporat)` : p.name]),
      ];
      if (!opts.some(([v]) => v === id)) opts.push([id, `${id} (lipsă)`]);
      sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}" ${v === id ? 'selected' : ''}>${esc(l)}</option>`).join('');
      const p = selected();
      const lids = p ? Object.keys(p.lids || {}) : [];
      const fields = p ? lids.reduce((a, k) => a + ((p.lids[k].fields || []).length), 0) : 0;
      const rows = [
        ['Activ acum', model.profile ? model.profile.name : 'niciunul'],
        ['ECU identificat', model.ecu.text ? model.ecu.text.replace(/\s+/g, ' ').slice(0, 80) : 'încă nu (conectează-te)'],
      ];
      if (p) rows.push(['Identificatori', lids.length ? lids.map((k) => `21 ${k}`).join(', ') : '—'], ['Valori mapate', String(fields)]);
      $('[data-profinfo]').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
      $('[data-pexport]').disabled = !p;
      $('[data-pdel]').disabled = !p || !!p.builtin;
    };
    profUi();
    const offProfile = model.on('profile', profUi);
    onChange('[data-prof]', (e) => {
      settings.profileId = e.target.value;
      ctx.save();
      if (session.identDone) {
        session.selectProfile();
        ctx.replan();
      }
      profUi();
    });
    $('[data-pexport]').addEventListener('click', () => {
      const p = selected();
      if (p) download(`profil-miu-${fileName(p.name)}.json`, JSON.stringify(exportProfile(p), null, 2), 'application/json');
    });
    $('[data-pedit]').addEventListener('click', () => ctx.go('invatare'));
    $('[data-pdel]').addEventListener('click', async () => {
      const p = selected();
      if (!p || p.builtin) return;
      const ok = await ctx.confirm('Șterg profilul?', `„${p.name}” se șterge din acest browser. Exportă-l înainte dacă vrei să-l păstrezi.`, 'Șterge', true);
      if (!ok) return;
      profiles.remove(p.id);
      if (settings.profileId === p.id) settings.profileId = 'auto';
      if (settings.lastProfileId === p.id) settings.lastProfileId = null;
      ctx.save();
      if (model.profile && model.profile.id === p.id) {
        session.selectProfile();
        ctx.replan();
      }
      profUi();
      ctx.toast('Profil șters.');
    });

    // ---------------------------------------------------------- senzor extern
    const adcUi = () => {
      const c = { ...ADC_DEFAULTS, ...settings.adc };
      root.querySelectorAll('[data-amode] button').forEach((b) => b.classList.toggle('on', b.dataset.v === c.mode));
      const list = ADC_FIELDS[c.mode] || [];
      $('[data-afields]').innerHTML = list
        .map(([k, l, hint]) => `<label class="field"><span>${l}</span><input class="input" data-ak="${k}" inputmode="decimal" value="${esc(String(c[k]))}">${hint ? `<small class="card-sub">${hint}</small>` : ''}</label>`)
        .join('');
      $('[data-afields]').hidden = !list.length;
      root.querySelectorAll('[data-ak]').forEach((inp) => inp.addEventListener('change', saveAdc));
      lastPrev = null;
    };
    const saveAdc = () => {
      const c = { ...ADC_DEFAULTS, ...settings.adc };
      const bad = [];
      root.querySelectorAll('[data-ak]').forEach((inp) => {
        const k = inp.dataset.ak;
        const v = num(inp.value);
        const ok =
          v !== null &&
          ((k === 'r25' && v >= 100 && v <= 1e6) ||
            (k === 'beta' && v >= 1000 && v <= 8000) ||
            (k === 'rp' && v >= 100 && v <= 1e6) ||
            (k === 'vref' && v >= 3000 && v <= 3600) ||
            (k === 'off' && Math.abs(v) <= 30) ||
            (k === 'a' && v !== 0) ||
            k === 'b');
        if (ok) c[k] = v;
        else bad.push(inp.closest('label').querySelector('span').textContent);
        inp.value = String(c[k]);
      });
      settings.adc = c;
      ctx.save();
      if (bad.length) ctx.toast(`Valoare invalidă: ${bad.join(', ')} (am păstrat-o pe cea veche).`, 'warn');
      lastPrev = null;
    };
    root.querySelectorAll('[data-amode] button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.adc = { ...ADC_DEFAULTS, ...settings.adc, mode: b.dataset.v };
        ctx.save();
        ctx.replan(); // A=1 in comanda POLL doar cand senzorul e activ
        adcUi();
      }),
    );
    let lastPrev = null;
    const preview = () => {
      const c = { ...ADC_DEFAULTS, ...settings.adc };
      const a = model.adc && model.now() - model.adc.at < 5000 ? model.adc : null; // ceasul modelului (performance.now)
      const rows = [];
      if (c.mode === 'none') rows.push(['Stare', 'oprit']);
      else {
        if (a) {
          const v = adcValue(a.mv, c);
          rows.push(['Acum', `${fmt(a.mv, 0)} mV → ${v === null ? (c.mode === 'ntc' ? 'fir întrerupt sau scurt' : '—') : `${fmt(v, 1)}${c.mode === 'ntc' ? ' °C' : ''}`}`]);
        } else rows.push(['Acum', model.st && model.st.s === 'polling' ? 'aștept prima citire…' : 'pornește citirea live ca să vezi valoarea']);
        if (c.mode === 'ntc') rows.push(['Verificare', [60, 90, 120].map((t) => `${t} °C ≈ ${fmt(ntcMv(t, c) / 1000, 2)} V`).join(' · ')]);
      }
      const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
      if (html !== lastPrev) {
        lastPrev = html;
        $('[data-apreview]').innerHTML = html;
      }
    };
    adcUi();
    preview();

    // ---------------------------------------------------------- tensiunea bateriei (A1 pe Nano, GPIO35 pe DevKit)
    const vbc = () => ({ ...VBAT_DEFAULTS, ...(settings.vbat || {}) });
    const vbNow = () => (model.vbat && model.now() - model.vbat.at < 3000 ? model.vbat : null);
    const vbSync = () => {
      // interfata tine minte setarea; in demo intrarea e mereu activa
      if (ctx.link && ctx.link.state === 'open' && model.dev && model.dev.vbat && !ctx.isDemo()) ctx.send(`CFG vb=${vbc().on ? 1 : 0}`).catch((e) => ctx.toast(e.message, 'bad'));
    };
    const vbUi = () => {
      const c = vbc();
      $('[data-vbratio]').value = String(c.ratio).replace('.', ',');
      $('[data-vbon]').checked = !!c.on;
      lastVb = null;
    };
    onChange('[data-vbon]', (e) => {
      settings.vbat = { ...vbc(), on: e.target.checked };
      ctx.save();
      vbSync();
      lastVb = null;
    });
    onChange('[data-vbratio]', (e) => {
      const v = num(e.target.value);
      if (v === null || v < 2 || v > 30) ctx.toast('Raport invalid (între 2 și 30; 11 pentru 100 k / 10 k): am păstrat valoarea veche.', 'warn');
      else {
        settings.vbat = { ...vbc(), ratio: v, cal: 1 };
        ctx.save();
        ctx.toast('Raport salvat (calibrarea a fost resetată).');
      }
      vbUi();
    });
    $('[data-vbcal]').addEventListener('click', () => {
      const m = num($('[data-vbmeas]').value);
      const a = vbNow();
      if (!a) return ctx.toast('Nu primesc tensiunea de la interfață: conectează-te și pornește „Divizor montat”.', 'warn');
      if (m === null || m < 8 || m > 16) return ctx.toast('Scrie tensiunea măsurată la baterie, între 8 și 16 V.', 'warn');
      const c = vbc();
      const raw = vbatVolts(a.mv, { ...c, cal: 1 });
      const cal = raw > 0 ? m / raw : 0;
      if (!(cal >= 0.8 && cal <= 1.2)) return ctx.toast(`Diferență prea mare (${fmt(raw, 2)} V citit față de ${fmt(m, 2)} V măsurat): verifică rezistențele divizorului și raportul.`, 'bad', 8000);
      settings.vbat = { ...c, cal: Math.round(cal * 10000) / 10000 };
      ctx.save();
      $('[data-vbmeas]').value = '';
      ctx.toast(`Calibrat: ×${fmt(cal, 3)}.`);
      lastVb = null;
    });
    $('[data-vbreset]').addEventListener('click', () => {
      settings.vbat = { ...vbc(), cal: 1 };
      ctx.save();
      lastVb = null;
    });
    let lastVb = null;
    const vbPreview = () => {
      const c = vbc();
      const a = vbNow();
      const demo = ctx.isDemo();
      const rows = [];
      if (model.dev && !model.dev.vbat) rows.push(['Interfața', `firmware ${model.dev.fw} fără intrarea de tensiune (actualizează-l din Firmware)`]);
      else if (a) {
        const k = demo ? VBAT_DEFAULTS : c;
        rows.push(['Acum', `${fmt(a.mv, 0)} mV pe pin → ${fmt(vbatVolts(a.mv, k), 2)} V`]);
      } else rows.push(['Acum', !ctx.link ? 'interfața nu e conectată' : demo || c.on ? 'aștept tensiunea…' : 'oprit']);
      rows.push(['Calibrare', demo ? 'în demo: fără (simulatorul e „cablat” exact 1:11)' : c.cal === 1 ? 'fără (×1)' : `×${fmt(c.cal, 4)}`]);
      rows.push(['Domeniu', `până la ≈ ${fmt((2450 * c.ratio) / 1000, 0)} V (ADC precis până la 2450 mV pe pin)`]);
      const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
      if (html !== lastVb) {
        lastVb = html;
        $('[data-vbprev]').innerHTML = html;
        const st = $('[data-vbstate]');
        const t = demo ? 'În modul demo intrarea e mereu activă.' : 'Interfața trimite tensiunea de 2 ori pe secundă; nu porni fără divizor (pinul ar rămâne în aer).';
        if (st.textContent !== t) st.textContent = t;
      }
    };
    vbUi();
    vbPreview();

    // ---------------------------------------------------------- stocare
    const storeInfo = async () => {
      const el = $('[data-store]');
      if (!el) return;
      const rows = [];
      try {
        const ss = await idb.sessions();
        rows.push(['Înregistrări', `${ss.length} sesiuni, ${ss.reduce((a, s) => a + (s.rows || 0), 0).toLocaleString('ro-RO')} rânduri`]);
      } catch {
        rows.push(['Înregistrări', 'indisponibile (IndexedDB blocat)']);
      }
      rows.push(['Profiluri MIU', `${profiles.user.length} făcute de tine`]);
      if (navigator.storage && navigator.storage.estimate) {
        try {
          const e = await navigator.storage.estimate();
          rows.push(['Spațiu folosit', `${mb(e.usage || 0)} din ${mb(e.quota || 0)}`]);
        } catch {
          /* */
        }
      }
      let persisted = null;
      if (navigator.storage && navigator.storage.persisted) {
        try {
          persisted = await navigator.storage.persisted();
        } catch {
          persisted = null;
        }
      }
      rows.push(['Protejate', persisted === null ? 'necunoscut' : persisted ? 'da — browserul nu le șterge singur' : 'nu — browserul le poate șterge dacă rămâne fără spațiu']);
      const pb = $('[data-persist]');
      if (pb) pb.hidden = persisted !== false;
      el.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
    };
    storeInfo();
    $('[data-persist]').addEventListener('click', async () => {
      const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist().catch(() => false) : false;
      ctx.toast(ok ? 'Datele sunt protejate.' : 'Browserul a refuzat (instalează aplicația sau folosește-o mai des, apoi reîncearcă).', ok ? '' : 'warn', 6000);
      storeInfo();
    });
    $('[data-export]').addEventListener('click', () => {
      const data = { app: PROFILE_APP, kind: 'settings', v: 1, at: new Date().toISOString(), settings, profiles: profiles.user };
      download(`piaggio-miu-setari-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
    });
    $('[data-import]').addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/json,.json';
      inp.addEventListener('change', async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        try {
          const d = JSON.parse(await f.text());
          if (d && d.app === PROFILE_APP && d.kind === 'profile') {
            // un fisier de profil, exportat din Invatare sau de aici
            const v = importProfile(d);
            if (!v.profile || !Object.keys(v.profile.lids).length) throw new Error(v.errors[0] || 'profil gol');
            profiles.save(v.profile);
            settings.profileId = v.profile.id;
            ctx.save();
            if (session.identDone) session.useProfile(v.profile);
            ctx.toast(`Profil importat: ${v.profile.name}${v.errors.length ? ` (${v.errors.length} câmpuri ignorate)` : ''}.`);
            profUi();
            storeInfo();
            return;
          }
          if (!d || d.app !== PROFILE_APP || d.kind !== 'settings' || typeof d.settings !== 'object') throw new Error('nu e un fișier Piaggio MIU');
          const s = d.settings;
          for (const k of Object.keys(DEFAULTS)) if (k in s) settings[k] = s[k];
          settings.vehicle = { ...DEFAULTS.vehicle, ...(s.vehicle || {}) };
          settings.adc = { ...DEFAULTS.adc, ...(s.adc || {}) };
          settings.vbat = { ...DEFAULTS.vbat, ...(s.vbat || {}) };
          if (!Array.isArray(settings.pins)) settings.pins = [];
          if (!Array.isArray(settings.charts)) settings.charts = [...DEFAULTS.charts];
          let n = 0;
          for (const p of Array.isArray(d.profiles) ? d.profiles : []) {
            const v = validateProfile(p);
            if (v.profile) {
              profiles.save(v.profile);
              n++;
            }
          }
          ctx.save();
          ctx.applyTheme();
          ctx.toast(`Setări importate${n ? `, plus ${n} profiluri` : ''}.`);
          if (session.identDone) session.selectProfile();
          ctx.replan();
          ctx.go('setari');
        } catch (e) {
          ctx.toast(`Import eșuat: ${e.message}`, 'bad');
        }
      });
      inp.click();
    });
    $('[data-wipe]').addEventListener('click', async () => {
      const ok = await ctx.confirm('Șterg toate datele?', 'Se șterg setările, profilurile MIU făcute de tine și toate înregistrările din acest browser. Nu se poate anula.', 'Șterge tot', true);
      if (!ok) return;
      try {
        if (ctx.rec.active) await ctx.rec.stop();
        for (const s of await idb.sessions()) await idb.remove(s.id);
      } catch {
        /* */
      }
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('pmiu.'))
          .forEach((k) => localStorage.removeItem(k));
      } catch {
        /* */
      }
      location.reload();
    });

    // ---------------------------------------------------------- instalare (PWA)
    const installBox = () => {
      const el = $('[data-install]');
      if (!el) return;
      const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
      let html;
      if (standalone) html = `<div class="note">${icon('check', 16)}<div>Rulează ca aplicație instalată.</div></div>`;
      else if (ctx.installPrompt) html = `<p class="card-sub">Se deschide ca o aplicație separată, cu iconiță, și merge și fără internet.</p><div class="btns" style="margin-top:12px"><button class="btn dark" data-inst>${icon('plus', 14)} Instalează aplicația</button></div>`;
      else
        html = `<p class="card-sub">Chrome / Edge: meniul <b>⋮</b> → <b>Instalează aplicația</b> (pe Android: <b>Adaugă pe ecranul de pornire</b>). Aplicația merge apoi și fără internet.</p>`;
      const off = sw ? 'pregătită' : location.protocol === 'file:' ? 'indisponibilă (deschis ca fișier)' : /[?&]nosw/.test(location.search) ? 'dezactivată (?nosw)' : 'se pregătește… (reîncarcă o dată)';
      html += `<p class="card-sub" style="margin-top:12px">Funcționare offline: <b>${off}</b></p>`;
      el.innerHTML = html;
      const b = el.querySelector('[data-inst]');
      if (b)
        b.addEventListener('click', async () => {
          const p = ctx.installPrompt;
          ctx.installPrompt = null;
          try {
            await p.prompt();
            await p.userChoice;
          } catch {
            /* */
          }
          installBox();
        });
    };
    installBox();

    let lastFw = null;
    return {
      update() {
        const d = model.dev;
        const fw = d ? `${d.dev || 'PiaggioMIU'} ${d.fw}${d.demo ? ' (demo)' : boardFromHello(d.board) ? ` · ${d.board}` : ''}` : ctx.link ? 'aștept răspuns…' : 'neconectată';
        if (fw !== lastFw) {
          lastFw = fw;
          const el = $('[data-fw]');
          if (el) el.textContent = fw;
        }
        const bs = $('[data-board]'); // placa poate fi schimbata de HELLO (firmware 1.2.1+)
        if (bs && bs.value !== settings.board && document.activeElement !== bs) bs.value = settings.board;
        preview();
        vbPreview();
      },
      destroy() {
        if (offProfile) offProfile();
      },
    };
  },
};
