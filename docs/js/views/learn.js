// Pagina Invatare: harta octetilor MIU. Asistent ghidat (clapeta, turatie, baterie, temperaturi),
// explorator de octeti cu editor de campuri, profiluri (copie, export, import, scanare).
import { icon } from '../icons.js';
import { fieldLabel } from '../learn.js';
import { METRICS, FLAGS, fieldTargets } from '../metrics.js';
import { autoProfile, coverage, exportProfile, fieldRaw, fieldValue, importProfile, isBit, removeField, setField } from '../profiles.js';
import { download } from '../recorder.js';
import { bytesToHex, esc, fmt, hex2 } from '../util.js';
import { EXPERIMENTS } from '../wizard.js';

const TARGETS = fieldTargets();
const tname = (k) => (METRICS[k] ? METRICS[k].name : FLAGS[k] || k);
const tunit = (k) => (METRICS[k] ? METRICS[k].unit : '');
const tdec = (k) => (METRICS[k] ? METRICS[k].dec : 0);

// Profil in care se poate scrie: copie a celui incorporat, sau unul nou din identificatorii vazuti.
export function editable(ctx) {
  const m = ctx.model;
  let p = m.profile;
  if (!p) p = autoProfile(m.ecu.text, new Map([...m.lids].map(([id, e]) => [id, { n: e.bytes.length }])));
  else if (p.builtin) p = ctx.profiles.copyOf(p, `${p.name.replace(/\s*\(.*\)$/, '')} — al meu`);
  return structuredClone(p);
}

export function commit(ctx, p) {
  ctx.profiles.save(p);
  ctx.settings.profileId = p.id;
  ctx.settings.lastProfileId = p.id;
  ctx.save();
  ctx.session.useProfile(p);
}

function candInfo(expId, key, c) {
  if (expId === 'tps') return `închis ${fmt(c.lo, 0)} → deschis ${fmt(c.hi, 0)} (brut)`;
  if (expId === 'rpm') return `ralanti ≈ ${fmt(c.idleRpm, 0)} · turat ≈ ${fmt(c.revRpm, 0)} rot/min · scală ×${c.k}`;
  if (expId === 'batt') return `oprit ≈ ${fmt(c.vOff, 2)} V · pornit ≈ ${fmt(c.vRun, 2)} V`;
  if (expId === 'temp') return `${fmt(c.start, 0)} → ${fmt(c.end, 0)} °C · codare ${c.field.a === 1 ? '' : `${c.field.a} × `}brut ${c.field.b < 0 ? '−' : '+'} ${Math.abs(c.field.b)}`;
  return '';
}

export default {
  id: 'invatare',
  label: 'Învățare',
  tab: 'Învățare',
  icon: 'learn',
  section: 'diag',
  eyebrow: 'Harta MIU',
  title: 'Învață ce trimite MIU-ul tău.',
  sub: 'Magneti Marelli nu publică harta octeților MIU. Asistentul compară răspunsurile 21 xx în situații cunoscute și propune octeții potriviți; tu confirmi cu valoarea live în față. Cât stai pe pagină, toți identificatorii se citesc la fiecare ciclu.',

  mount(root, ctx) {
    const { model, session, wizard: wz } = ctx;
    const q = (location.hash.split('?')[1] || '').trim().toUpperCase();
    let lid = /^[0-9A-F]{2}$/.test(q) ? q : null;
    let selOff = null;
    root.innerHTML = `<div class="grid">
      <article class="card s12" data-profcard></article>
      <article class="card s12" data-wiz></article>
      <article class="card s7"><div class="card-h"><span class="card-t">Explorator de octeți</span><span class="card-sub" data-lsz></span></div>
        <div class="lid-tabs" data-tabs style="margin-top:12px"></div>
        <div class="bytes" data-bytes style="margin-top:12px"></div>
        <p class="card-sub" style="margin-top:10px">Portocaliu = se schimbă acum · punct = octet mapat. Atinge un octet ca să-l mapezi. Valorile mici sub hex: zecimal și min–max din ultimele ~2 minute.</p>
      </article>
      <article class="card s5" data-editor></article>
    </div>`;
    const $ = (s) => root.querySelector(s);

    session.setLearn(true);

    // ------------------------------------------------------------ profil
    const renderProfile = () => {
      const p = model.profile;
      const nl = p ? Object.keys(p.lids || {}).length : 0;
      const nf = p ? Object.values(p.lids || {}).reduce((a, L) => a + (L.fields || []).length, 0) : 0;
      $('[data-profcard]').innerHTML = `<div class="card-h" style="flex-wrap:wrap;gap:12px">
          <div><div class="card-t">Profil: ${p ? esc(p.name) : 'niciunul'}</div>
          <div class="card-sub">${p ? `${nl} identificatori · ${nf} câmpuri mapate${p.builtin ? ' · încorporat (se modifică o copie)' : ''}${p.note ? ` · ${esc(p.note)}` : ''}` : 'Niciun profil activ. Scanează identificatorii sau importă un profil.'}</div></div>
          <div class="btns">
            <button class="btn dark" data-scan ${model.connected() ? '' : 'disabled'}>${icon('scan', 14)} Scanează 21 01…FE</button>
            <button class="btn" data-exp ${p ? '' : 'disabled'}>${icon('save', 14)} Exportă</button>
            <button class="btn" data-imp>${icon('upload', 14)} Importă</button>
          </div></div>`;
    };
    $('[data-profcard]').addEventListener('click', async (e) => {
      if (e.target.closest('[data-scan]')) {
        if (!(await ctx.confirm('Scanez identificatorii?', 'Întreb MIU-ul, pe rând, de identificatorii 21 01…FE (doar citire, ~10–60 s). Cei găsiți se adaugă în profil. Motorul poate fi oprit; contactul trebuie pus.', 'Scanează'))) return;
        session.discover({ into: editable(ctx) }).catch((er) => ctx.toast(er.message, 'bad'));
      } else if (e.target.closest('[data-exp]')) {
        const p = model.profile;
        download(`profil-miu-${(p.name || 'miu').replace(/[^\w-]+/g, '_').slice(0, 40)}.json`, JSON.stringify(exportProfile(p), null, 2), 'application/json');
      } else if (e.target.closest('[data-imp]')) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'application/json,.json';
        inp.addEventListener('change', async () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          try {
            const r = importProfile(JSON.parse(await f.text()));
            if (!r.profile) throw new Error(r.errors.join('; '));
            if (ctx.profiles.get(r.profile.id) && ctx.profiles.get(r.profile.id).builtin) r.profile.id = `u${Date.now().toString(36)}`;
            commit(ctx, r.profile);
            ctx.toast(r.ok ? `Profil importat: ${r.profile.name}` : `Profil importat cu ${r.errors.length} câmpuri ignorate.`, r.ok ? '' : 'warn', 7000);
          } catch (er) {
            ctx.toast(`Import eșuat: ${er.message}`, 'bad');
          }
        });
        inp.click();
      }
    });

    // ------------------------------------------------------------ asistent
    const wizEl = $('[data-wiz]');
    const liveCand = (c) => {
      const e = model.lids.get(c.lid);
      if (!e) return '—';
      const v = fieldValue(e.bytes, c.field);
      return v === null ? '—' : `${fmt(v, tdec(c.field.key) || (c.field.key === 'batt' ? 2 : 0))} ${esc(tunit(c.field.key))}`;
    };
    let candList = [];
    const renderWiz = () => {
      const st = wz.state;
      if (st === 'idle' || !wz.exp) {
        const mapped = new Set(model.profile ? Object.values(model.profile.lids || {}).flatMap((L) => (L.fields || []).map((f) => f.key)) : []);
        const done = { tps: mapped.has('tpsPct') || mapped.has('tps'), rpm: mapped.has('rpm'), batt: mapped.has('batt'), temp: mapped.has('eng') };
        wizEl.innerHTML = `<div class="card-h"><span class="card-t">Asistent</span><span class="card-sub">${ctx.isDemo() ? 'Demo: asistentul comandă singur simulatorul.' : 'Fiecare experiment durează 10–30 s (temperaturile: 3–5 min).'}</span></div>
          <div class="exp-list" style="margin-top:12px">${EXPERIMENTS.map((x) => `<button class="exp ${done[x.id] ? 'done' : ''}" data-start="${x.id}" ${model.connected() ? '' : 'disabled'}><b>${done[x.id] ? '✓ ' : ''}${esc(x.title)}</b><span>${esc(x.goal)}</span></button>`).join('')}</div>
          ${model.connected() && !model.lids.size ? `<div class="note warn" style="margin-top:12px">${icon('alert', 16)}<div>Nu vine niciun răspuns 21 xx. Scanează identificatorii (butonul de sus) înainte de asistent.</div></div>` : ''}`;
        return;
      }
      const x = wz.exp;
      const ph = wz.phase;
      const steps = x.phases.map((p, i) => `<div class="step ${i < wz.i || st === 'done' ? 'done' : i === wz.i && st !== 'done' ? 'cur' : ''}"><span class="n">${i < wz.i || st === 'done' ? '✓' : i + 1}</span><div>${esc(p.say)}</div></div>`).join('');
      let body = '';
      if (st === 'prep' || st === 'settle' || st === 'capture') {
        const ask = ph.ask && !wz.auto ? `<label class="field" style="margin-top:10px;max-width:280px"><span>${esc(ph.ask.label)}</span><input class="input" data-ask="${ph.ask.key}" inputmode="decimal" value="${esc(wz.opts[ph.ask.key] ?? '')}" placeholder="opțional"></label>` : '';
        const warn = ph.warn ? `<div class="warnbox" style="margin-top:10px">${icon('alert', 14)} ${esc(ph.warn)}</div>` : '';
        let ctl;
        if (st === 'prep') ctl = wz.auto ? `<span class="card-sub">Demo: pornesc faza…</span>` : `<button class="btn dark" data-go>${icon('record', 14)} Gata — înregistrează</button>`;
        else if (st === 'settle') ctl = `<span class="card-sub" data-prog-t>Aștept să se stabilizeze…</span>`;
        else ctl = ph.open && !wz.auto ? `<button class="btn dark" data-stop>${icon('stop', 14)} Oprește înregistrarea</button><span class="card-sub" data-prog-t></span>` : `<span class="card-sub" data-prog-t>Înregistrez…</span>`;
        body = `${warn}${ask}<div class="progress" style="margin-top:14px"><i data-prog></i></div><div class="btns" style="margin-top:12px;align-items:center">${ctl}</div><div data-peek style="margin-top:10px"></div>`;
      } else if (st === 'error') {
        body = `<div class="note bad" style="margin-top:12px">${icon('alert', 16)}<div>${esc(wz.error)}</div></div>`;
      } else if (st === 'done') {
        candList = [];
        const groups = (wz.result || [])
          .map((g) => {
            const cs = g.cands.slice(0, 5);
            const rows = cs
              .map((c, i) => {
                candList.push(c);
                return `<div class="cand ${i === 0 ? 'best' : ''}"><div><b>${esc(fieldLabel(c.lid, c.f))}</b><small>${esc(candInfo(x.id, g.key, c))}</small></div><span class="cv" data-cv="${candList.length - 1}">${liveCand(c)}</span><button class="btn sm ${i === 0 ? 'dark' : ''}" data-use="${candList.length - 1}">Folosește</button></div>`;
              })
              .join('');
            return `<div style="margin-top:14px"><div class="card-t" style="font-size:14px">${esc(g.title)}</div>${rows || '<div class="empty" style="padding:14px"><b>Niciun candidat</b>Niciun octet nu s-a comportat cum trebuia. Repetă experimentul (fazele mai clar separate) sau caută manual în explorator.</div>'}</div>`;
          })
          .join('');
        const reask = x.id === 'batt' ? `<div class="btns" style="margin-top:12px;align-items:end"><label class="field"><span>Măsurat oprit (V)</span><input class="input" data-ask="v1" inputmode="decimal" value="${esc(wz.opts.v1 ?? '')}" style="width:110px"></label><label class="field"><span>Măsurat pornit (V)</span><input class="input" data-ask="v2" inputmode="decimal" value="${esc(wz.opts.v2 ?? '')}" style="width:110px"></label><button class="btn sm" data-reanalyze>${icon('refresh', 13)} Recalculează</button></div>` : '';
        body = `<p class="card-sub" style="margin-top:10px">Candidații, în ordinea potrivirii (★ = cel mai probabil). Verifică valoarea live: trebuie să fie plauzibilă acum. „Folosește” îl salvează în profil.</p>${groups}${reask}`;
      }
      wizEl.innerHTML = `<div class="card-h" style="flex-wrap:wrap"><div><div class="card-t">${esc(x.title)}</div><div class="card-sub">${esc(x.needs)}</div></div>
        <div class="btns">${st === 'done' || st === 'error' ? `<button class="btn sm" data-again>${icon('refresh', 13)} Repetă</button><button class="btn sm" data-close>Închide</button>` : `<button class="btn sm" data-cancel>${icon('x', 13)} Renunță</button>`}</div></div>
        <div class="steps" style="margin-top:12px">${steps}</div>${body}`;
    };
    const offWiz = wz.on('change', () => renderWiz());
    wizEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.start) {
        if (!ctx.isDemo() && b.dataset.start !== 'tps' && model.metric('rpm') && model.metric('rpm').v > 6000) return ctx.toast('Turația e mare: lasă motorul la ralanti înainte de experiment.', 'warn');
        wz.start(b.dataset.start);
      } else if (b.matches('[data-go]')) wz.go();
      else if (b.matches('[data-stop]')) wz.stopCapture();
      else if (b.matches('[data-cancel]')) wz.cancel();
      else if (b.matches('[data-close]')) wz.cancel();
      else if (b.matches('[data-again]')) wz.start(wz.exp.id);
      else if (b.matches('[data-reanalyze]')) wz.reanalyze();
      else if (b.dataset.use !== undefined) {
        const c = candList[+b.dataset.use];
        if (!c) return;
        const p = setField(editable(ctx), c.lid, c.field);
        commit(ctx, p);
        ctx.toast(`${tname(c.field.key)}: ${fieldLabel(c.lid, c.f)} — salvat în profilul „${p.name}”.`);
        lid = c.lid;
        selOff = c.f.off;
        renderTabs();
        renderEditor();
      }
    });
    wizEl.addEventListener('input', (e) => {
      const i = e.target.closest('[data-ask]');
      if (i) wz.setOpt(i.dataset.ask, i.value);
    });

    // ------------------------------------------------------------ explorator
    const lidIds = () => [...new Set([...Object.keys((model.profile && model.profile.lids) || {}), ...model.lids.keys()])].sort();
    const renderTabs = () => {
      const ids = lidIds();
      if (!lid || !ids.includes(lid)) lid = ids[0] || null;
      const p = model.profile;
      $('[data-tabs]').innerHTML = ids.length
        ? ids.map((id) => `<button data-lid="${id}" class="${id === lid ? 'on' : ''}">21 ${id}<small>${(p && p.lids && p.lids[id] && p.lids[id].fields.length) || 0}</small></button>`).join('')
        : `<span class="card-sub">${model.connected() ? 'Niciun identificator încă — Scanează.' : 'Conectează-te (sau pornește demo) ca să vezi octeții.'}</span>`;
    };
    $('[data-tabs]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lid]');
      if (!b) return;
      lid = b.dataset.lid;
      selOff = null;
      renderTabs();
      renderEditor();
    });
    const bytesEl = $('[data-bytes]');
    bytesEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-off]');
      if (!b) return;
      selOff = +b.dataset.off;
      renderEditor();
      lastBytes = '';
    });

    let lastBytes = '';
    const renderBytes = () => {
      const e = lid && model.lids.get(lid);
      if (!e) {
        if (bytesEl.dataset.empty !== lid) {
          bytesEl.innerHTML = lid ? `<span class="card-sub">${model.lidStatus(lid) === 'unsup' ? 'ECU refuză acest identificator.' : 'Aștept răspuns…'}</span>` : '';
          bytesEl.dataset.empty = lid || '';
        }
        $('[data-lsz]').textContent = '';
        return;
      }
      bytesEl.dataset.empty = '';
      const hist = model.lidHist.get(lid) || [];
      const now = model.now();
      const recent = hist.filter((x) => now - x.at < 2500);
      const cov = coverage(model.profile, lid);
      const cells = e.bytes.map((v, off) => {
        let mn = v;
        let mx = v;
        for (const x of hist) {
          const y = x.b[off];
          if (y < mn) mn = y;
          if (y > mx) mx = y;
        }
        let hot = false;
        for (const x of recent) if (x.b[off] !== v) hot = true;
        return `<div class="byte ${hot ? 'hot' : ''} ${cov.has(off) ? 'mapped' : ''} ${off === selOff ? 'sel' : ''}" data-off="${off}" title="${cov.has(off) ? esc(tname(cov.get(off).key)) : 'nemapat'}"><span class="off">${off}</span><b>${hex2(v)}</b><small>${v}</small><small>${mn === mx ? '·' : `${mn}–${mx}`}</small></div>`;
      });
      const html = cells.join('');
      if (html !== lastBytes) {
        bytesEl.innerHTML = html;
        lastBytes = html;
      }
      $('[data-lsz]').textContent = `21 ${lid} · ${e.bytes.length} octeți · ${hist.length} răspunsuri`;
    };

    // ------------------------------------------------------------ editor de camp
    const edEl = $('[data-editor]');
    const draft = { key: 'rpm', len: 1, le: false, signed: false, a: 1, b: 0, bit: '' };
    const loadDraft = () => {
      const p = model.profile;
      const L = p && p.lids && p.lids[lid];
      const f = L && (L.fields || []).find((x) => x.off === selOff && !isBit(x));
      const bit = L && (L.fields || []).find((x) => x.off === selOff && isBit(x));
      if (f) Object.assign(draft, { key: f.key, len: f.len || 1, le: !!f.le, signed: !!f.signed, a: f.a ?? 1, b: f.b ?? 0, bit: '' });
      else if (bit) Object.assign(draft, { key: bit.key, len: 1, le: false, signed: false, a: 1, b: 0, bit: String(bit.bit) });
      else Object.assign(draft, { len: 1, le: false, signed: false, a: 1, b: 0, bit: '' });
    };
    const draftField = () => {
      if (draft.bit !== '') return { key: draft.key, off: selOff, bit: +draft.bit };
      const f = { key: draft.key, off: selOff, len: +draft.len, a: +draft.a, b: +draft.b };
      if (draft.le) f.le = true;
      if (draft.signed) f.signed = true;
      return f;
    };
    const renderEditor = () => {
      const p = model.profile;
      const L = p && p.lids && lid ? p.lids[lid] : null;
      const list = L && L.fields && L.fields.length
        ? L.fields.map((f) => `<div class="cand"><div><b>${esc(tname(f.key))}</b><small>${esc(fieldLabel(lid, f))}${isBit(f) ? '' : ` · ${f.a} × brut ${f.b < 0 ? '−' : '+'} ${Math.abs(f.b)}`}</small></div><span class="cv" data-fv="${esc(f.key)}">—</span><button class="btn sm danger" data-del="${esc(f.key)}" aria-label="Șterge">${icon('trash', 13)}</button></div>`).join('')
        : '<div class="empty" style="padding:14px"><b>Niciun câmp</b>Folosește asistentul sau atinge un octet.</div>';
      if (selOff === null || !lid) {
        edEl.innerHTML = `<div class="card-t">Câmpuri ${lid ? `în 21 ${lid}` : ''}</div><div style="margin-top:8px">${list}</div>`;
        return;
      }
      loadDraft();
      const opts = TARGETS.map((t) => `<option value="${t.key}" ${t.key === draft.key ? 'selected' : ''}>${esc(t.name)}${t.unit ? ` (${esc(t.unit)})` : ''}${t.bit ? ' · bit' : ''}</option>`).join('');
      edEl.innerHTML = `<div class="card-h"><span class="card-t">21 ${lid} · octet ${selOff}</span><button class="icon-btn" data-unsel aria-label="Închide">${icon('x', 16)}</button></div>
        <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px">
          <label class="field" style="grid-column:span 2"><span>Mărime</span><select class="input" data-f="key">${opts}</select></label>
          <label class="field"><span>Lungime</span><select class="input" data-f="len">${[1, 2, 4].map((n) => `<option value="${n}" ${+draft.len === n ? 'selected' : ''}>${n} octet${n > 1 ? 'i' : ''}</option>`).join('')}</select></label>
          <label class="field"><span>Bit (stări)</span><select class="input" data-f="bit"><option value="">— (valoare)</option>${[0, 1, 2, 3, 4, 5, 6, 7].map((b) => `<option value="${b}" ${draft.bit === String(b) ? 'selected' : ''}>bit ${b}</option>`).join('')}</select></label>
          <label class="field"><span>Factor a</span><input class="input" data-f="a" inputmode="decimal" value="${draft.a}"></label>
          <label class="field"><span>Decalaj b</span><input class="input" data-f="b" inputmode="decimal" value="${draft.b}"></label>
        </div>
        <div class="opt"><div><b>Little endian</b><span>Octetul mic primul (rar la KWP2000).</span></div><span class="switch"><input type="checkbox" data-f="le" ${draft.le ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Cu semn</b><span>Valori negative (complement față de 2).</span></div><span class="switch"><input type="checkbox" data-f="signed" ${draft.signed ? 'checked' : ''}><i></i></span></div>
        <div class="kpi-row"><div class="kpi"><span>Brut</span><b data-pv="raw">—</b></div><div class="kpi"><span>Valoare</span><b data-pv="val">—</b></div><div class="kpi"><span>Unitate</span><b data-pv="unit">—</b></div></div>
        <p class="card-sub" style="margin-top:8px">valoare = a × brut + b. Ex.: temperatură „brut − 40” → a = 1, b = −40; tensiune în pași de 0,1 V → a = 0,1.</p>
        <div class="btns" style="margin-top:12px"><button class="btn dark" data-save>${icon('save', 14)} Salvează în profil</button></div>
        <div class="card-t" style="margin-top:18px;font-size:14px">Câmpuri în 21 ${lid}</div><div>${list}</div>`;
    };
    edEl.addEventListener('input', (e) => {
      const i = e.target.closest('[data-f]');
      if (!i) return;
      const k = i.dataset.f;
      draft[k] = i.type === 'checkbox' ? i.checked : k === 'a' || k === 'b' ? i.value.replace(',', '.') : i.value;
      if (k === 'key') {
        const t = TARGETS.find((x) => x.key === draft.key);
        const put = (name, v) => {
          draft[name] = v;
          const el = edEl.querySelector(`[data-f="${name}"]`);
          if (el) el.value = v;
        };
        if (t && t.bit && draft.bit === '') put('bit', '0');
        if (t && !t.bit && draft.bit !== '') put('bit', '');
        // codarea uzuala a temperaturilor in calculatoarele de injectie: brut - 40 (de verificat in previzualizare)
        if (['eng', 'iat', 'oil'].includes(draft.key) && +draft.a === 1 && +draft.b === 0) put('b', '-40');
      }
    });
    edEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.matches('[data-unsel]')) {
        selOff = null;
        lastBytes = '';
        renderEditor();
      } else if (b.matches('[data-save]')) {
        const f = draftField();
        if (f.bit === undefined && (!Number.isFinite(f.a) || f.a === 0 || !Number.isFinite(f.b))) return ctx.toast('Factorul a și decalajul b trebuie să fie numere (a ≠ 0).', 'warn');
        const p = setField(editable(ctx), lid, f);
        commit(ctx, p);
        ctx.toast(`${tname(f.key)} salvat: ${fieldLabel(lid, f)}`);
        lastBytes = '';
        renderEditor();
      } else if (b.dataset.del) {
        const p = removeField(editable(ctx), lid, b.dataset.del);
        commit(ctx, p);
        lastBytes = '';
        renderEditor();
      }
    });

    const preview = () => {
      const e = lid && model.lids.get(lid);
      const p = model.profile;
      const L = p && p.lids && lid ? p.lids[lid] : null;
      if (e && L)
        for (const f of L.fields || []) {
          const el = edEl.querySelector(`[data-fv="${CSS.escape(f.key)}"]`);
          if (!el) continue;
          const v = fieldValue(e.bytes, f);
          const t = v === null ? '—' : isBit(f) ? (v ? 'da' : 'nu') : `${fmt(v, tdec(f.key))} ${tunit(f.key)}`;
          if (el.textContent !== t) el.textContent = t;
        }
      if (selOff === null || !e) return;
      const f = draftField();
      const raw = fieldRaw(e.bytes, f);
      const v = raw === null ? null : fieldValue(e.bytes, f);
      const set = (k, t) => {
        const el = edEl.querySelector(`[data-pv="${k}"]`);
        if (el && el.textContent !== t) el.textContent = t;
      };
      set('raw', raw === null ? 'prea scurt' : f.bit !== undefined ? String(raw) : `${raw} (${bytesToHex(e.bytes.slice(f.off, f.off + (f.len || 1)), '')})`);
      set('val', v === null ? '—' : f.bit !== undefined ? (v ? 'da' : 'nu') : fmt(v, Math.max(tdec(f.key), Math.abs(f.a) < 1 ? 2 : 0)));
      set('unit', tunit(f.key) || '—');
    };

    // ------------------------------------------------------------ bucla
    let lastProf = null;
    let lastConn = null;
    let peekT = 0;
    renderProfile();
    renderWiz();
    renderTabs();
    renderEditor();
    const update = () => {
      const pk = `${model.profile ? model.profile.id : ''}|${JSON.stringify(model.profile ? model.profile.lids : null)}|${model.lids.size}`;
      if (pk !== lastProf || model.connected() !== lastConn) {
        lastProf = pk;
        lastConn = model.connected();
        renderProfile();
        renderTabs();
        if (wz.state === 'idle') renderWiz();
        lastBytes = '';
      }
      renderBytes();
      preview();
      // asistent: progres, valori live ale candidatilor
      const pr = wz.progress();
      const bar = wizEl.querySelector('[data-prog]');
      if (bar) bar.style.width = `${(pr.frac * 100).toFixed(1)}%`;
      const pt = wizEl.querySelector('[data-prog-t]');
      if (pt) {
        const left = Math.max(0, (pr.dur - pr.el) / 1000);
        const t = wz.state === 'settle' ? `Aștept să se stabilizeze… ${fmt(left, 0)} s` : wz.phase && wz.phase.open && !wz.auto ? `${fmt(pr.el / 1000, 0)} s · ${pr.samples} răspunsuri${wz.canStop() ? '' : ` · minim ${fmt(wz.phase.minDur / 1000, 0)} s`}` : `Înregistrez… ${fmt(left, 0)} s · ${pr.samples} răspunsuri`;
        if (pt.textContent !== t) pt.textContent = t;
      }
      const sb = wizEl.querySelector('[data-stop]');
      if (sb) sb.disabled = !wz.canStop();
      const pe = wizEl.querySelector('[data-peek]');
      if (pe && wz.phase && wz.phase.open && performance.now() - peekT > 2000) {
        peekT = performance.now();
        const r = wz.peek();
        const g = r && r.find((x) => x.key === 'eng');
        const c = g && g.cands[0];
        pe.innerHTML = c ? `<span class="card-sub">Până acum: temperatura motorului pare să fie <b>${esc(fieldLabel(c.lid, c.f))}</b> — ${fmt(c.start, 0)} → ${fmt(c.end, 0)} °C (+${fmt(c.rise, 0)}°).</span>` : '<span class="card-sub">Încă nu se vede o creștere clară (trebuie ≥ 8 °C).</span>';
      }
      wizEl.querySelectorAll('[data-cv]').forEach((el) => {
        const c = candList[+el.dataset.cv];
        const t = c ? liveCand(c) : '—';
        if (el.textContent !== t) el.innerHTML = t;
      });
    };

    return {
      update,
      destroy() {
        offWiz();
        if (['prep', 'settle', 'capture'].includes(wz.state)) wz._learnBefore = false;
        else session.setLearn(false);
      },
    };
  },
};
