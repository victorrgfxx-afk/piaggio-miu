import { Spark, bucket } from '../charts.js';
import { icon } from '../icons.js';
import { fieldLabel } from '../learn.js';
import { GROUPS, METRICS, srcLabel } from '../metrics.js';
import { PIDS, pidHex } from '../obd.js';
import { srcChip } from '../ui.js';
import { bytesToHex, esc, fmt } from '../util.js';
import { setVal } from './common.js';
import { board } from '../board.js';

export function srcText(model, s) {
  if (!s) return '';
  if (s.p) {
    const p = model.profile;
    for (const [lid, L] of Object.entries((p && p.lids) || {})) {
      const f = (L.fields || []).find((x) => x.key === s.p);
      if (f) return fieldLabel(lid, f);
    }
    return 'profil MIU';
  }
  if (s.o !== undefined) return `PID ${pidHex(s.o)}`;
  if (s.calc === 'tpsPct') {
    const r = model.tpsRange();
    return r ? `din unghiul clapetei · ${r.confirmed ? 'interval din profil' : 'interval învățat din mers'}` : 'din unghiul clapetei';
  }
  if (s.calc === 'duty') return 'din timpul de injecție și turație';
  if (s.adc) return `senzor propriu · ${board().oil}`;
  if (s.adcRaw) return board().oil;
  return '';
}

const stTxt = (s) =>
  ({
    live: '<span class="chip"><i class="ok"></i>live</span>',
    stale: '<span class="chip"><i class="warn"></i>vechi</span>',
    unsup: '<span class="chip"><i class="bad"></i>nesuportat</span>',
    none: '<span class="chip"><i></i>—</span>',
  })[s];

export default {
  id: 'live',
  label: 'Parametri live',
  tab: 'Live',
  icon: 'activity',
  section: 'diag',
  eyebrow: 'Toți parametrii',
  title: 'Fiecare valoare, cu sursa ei.',
  sub: 'MIU = octeți din răspunsurile 21 xx, decodați după profil; OBD = PID standard (doar dacă ECU-ul răspunde la OBD); ADC = senzor propriu pe ESP32. Atinge pictograma de grafic ca să fixezi un parametru în Grafice.',

  mount(root, ctx) {
    const { model, settings } = ctx;
    settings.pins = settings.pins || [];
    const groups = Object.entries(GROUPS)
      .map(([g, title]) => {
        const keys = Object.keys(METRICS).filter((k) => METRICS[k].group === g);
        return `<article class="card live-group s6"><div class="card-h"><span class="card-t">${title}</span></div>
        ${keys
          .map(
            (k) => `<div class="live-row" data-row="${k}">
              <div class="n">${esc(METRICS[k].name)}<small data-src="${k}"></small></div>
              <div class="v num"><span data-v="${k}">—</span><small>${esc(METRICS[k].unit)}</small></div>
              <div data-sp="${k}"></div>
              <button class="pin ${settings.pins.includes(k) ? 'on' : ''}" data-pin="${k}" aria-label="Fixează în Grafice" title="Fixează în Grafice">${icon('chart', 15)}</button>
            </div>`,
          )
          .join('')}</article>`;
      })
      .join('');
    root.innerHTML = `<div class="grid">
      <article class="card s12"><div class="note">${icon('help', 16)}<div>Un MIU de scuter calculează benzina din <b>poziția clapetei și turație</b> (plus presiunea din admisie, la versiunile care au senzor). Nu are turbo și nici debitmetru (MAF); echivalentele utile sunt clapeta, timpul de injecție, umplerea injectorului și sonda lambda. Temperatura uleiului se măsoară cu un senzor NTC propriu pe ESP32 (vezi Ajutor).</div></div></article>
      ${groups}
      <article class="card s12"><div class="card-h"><span class="card-t">Răspunsuri MIU (21 xx) — brute</span><span class="card-sub" data-lsum></span></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>ID</th><th class="r">Octeți</th><th>Date (hex)</th><th class="r">Câmpuri</th><th>Stare</th><th></th></tr></thead><tbody data-ltab></tbody></table></div>
      </article>
      <article class="card s12"><div class="card-h"><span class="card-t">PID-uri OBD (mod 01)</span><span class="card-sub" data-osum></span></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>PID</th><th>Denumire</th><th class="r">Valoare</th><th>Octeți</th><th>Stare</th></tr></thead><tbody data-otab></tbody></table></div>
      </article></div>`;

    const sparks = {};
    root.querySelectorAll('[data-sp]').forEach((e) => (sparks[e.dataset.sp] = new Spark(e)));
    root.querySelectorAll('[data-pin]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.pin;
        const i = settings.pins.indexOf(k);
        if (i >= 0) settings.pins.splice(i, 1);
        else settings.pins.push(k);
        b.classList.toggle('on', i < 0);
        ctx.save();
        ctx.toast(i < 0 ? `${METRICS[k].name}: fixat în Grafice` : 'Scos din Grafice');
      }),
    );
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-learn]');
      if (b) ctx.go(`invatare?${b.dataset.learn}`);
    });
    const hl = (location.hash.split('?')[1] || '').trim();
    if (hl) {
      const row = root.querySelector(`[data-row="${hl}"]`);
      if (row) {
        setTimeout(() => row.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        row.style.background = 'var(--line-soft)';
        setTimeout(() => (row.style.background = ''), 2500);
      }
    }

    const ltab = root.querySelector('[data-ltab]');
    const otab = root.querySelector('[data-otab]');
    let tableT = 0;

    const update = () => {
      const now = model.now();
      for (const k of Object.keys(METRICS)) {
        const m = setVal(root.querySelector(`[data-v="${k}"]`), model, k);
        const se = root.querySelector(`[data-src="${k}"]`);
        const html = m.src ? `${srcChip(srcLabel(m.src))} ${esc(srcText(model, m.src))}` : '<span class="muted">indisponibil</span>';
        if (se.dataset.h !== html) {
          se.innerHTML = html;
          se.dataset.h = html;
        }
        sparks[k].update(bucket(model.metrics.get(k).hist, now, 60000, 40));
      }
      if (now - tableT < 600) return;
      tableT = now;
      const p = model.profile;
      const ids = [...new Set([...Object.keys((p && p.lids) || {}), ...model.lids.keys(), ...model.lidUnsup.keys()])].sort();
      ltab.innerHTML =
        ids
          .map((id) => {
            const e = model.lids.get(id);
            const L = p && p.lids && p.lids[id];
            const nf = L ? (L.fields || []).length : 0;
            return `<tr><td class="mono">21 ${id}</td><td class="r num">${e ? e.bytes.length : '—'}</td><td class="mono" style="word-break:break-all">${e ? esc(bytesToHex(e.bytes)) : esc(model.lidUnsup.get(id) || '')}</td><td class="r num">${nf || '—'}</td><td>${stTxt(model.lidStatus(id))}</td><td class="r"><button class="btn sm" data-learn="${id}">${icon('learn', 13)} Învățare</button></td></tr>`;
          })
          .join('') || `<tr><td colspan="6" class="muted">${model.connected() ? 'Niciun identificator citit încă. Profilul e gol? Pagina Învățare → Scanează.' : 'Apar după conectare.'}</td></tr>`;
      const live = ids.filter((id) => model.lidStatus(id) === 'live').length;
      root.querySelector('[data-lsum]').textContent = ids.length ? `${live} live · ${ids.filter((id) => model.lidStatus(id) === 'unsup').length} nesuportate` : '';

      const pids = [...new Set([...model.obd.keys(), ...(model.ecu.obdsup ? [...model.ecu.obdsup] : [])])].filter((x) => x % 32 !== 0).sort((a, b) => a - b);
      otab.innerHTML = model.st.obd
        ? pids
            .map((pid) => {
              const e = model.obd.get(pid);
              const d = PIDS[pid];
              return `<tr><td class="mono">${pidHex(pid)}</td><td>${esc(d ? d.name : 'nedecodat de aplicație')}</td><td class="r num">${e && e.v !== null ? `${fmt(e.v, d ? d.dec : 0)} ${esc(d ? d.unit : '')}` : '—'}</td><td class="mono">${e ? bytesToHex(e.bytes) : ''}</td><td>${stTxt(model.obdStatus(pid))}</td></tr>`;
            })
            .join('') || '<tr><td colspan="5" class="muted">Lista PID-urilor apare după conectare.</td></tr>'
        : `<tr><td colspan="5" class="muted">${model.connected() ? 'ECU-ul nu răspunde la OBD (01 00) — normal la MIU; toate valorile vin din 21 xx.' : 'Apar după conectare, dacă ECU-ul răspunde la OBD.'}</td></tr>`;
      root.querySelector('[data-osum]').textContent = model.ecu.obdsup ? `${model.ecu.obdsup.size} PID-uri raportate` : '';
    };
    return { update };
  },
};
