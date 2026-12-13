import { kwpStatus, nrcText, obdCode, obdText, searchUrl } from '../dtc.js';
import { icon } from '../icons.js';
import { esc, timeStr } from '../util.js';

// Folosite si de pagina Motocicleta (erorile altor module: ABS etc.).
export function errLine(rec, who = 'ECU') {
  if (!rec) return '';
  if (rec.nrc) return `${who} a refuzat cererea: ${nrcText(rec.nrc)}.`;
  if (rec.err) return `Fără răspuns (${rec.err}).`;
  return '';
}

export function codeRow(c, st, extra = '', { lamp = 'martor motor aprins', q = 'Piaggio MIU' } = {}) {
  const code = obdCode(c);
  const t = obdText(code);
  const s = st === null ? null : kwpStatus(st);
  const lines = [];
  if (s) lines.push(`${esc(s.text)}${s.mil ? ` · <b>${esc(lamp)}</b>` : ''}${s.pendingTest ? ' · test neterminat' : ''}`);
  if (s && s.symptom.length) lines.push(esc(s.symptom.join('; ')));
  if (extra) lines.push(extra);
  if (!t.exact) lines.push('descriere generală (cod specific producătorului sau nelistat)');
  return `<div class="dtc"><span class="dtc-code ${s ? (s.present ? 'on' : '') : ''}">${code}</span>
    <div><div class="dtc-t">${esc(t.text || code)}</div><div class="dtc-s">${lines.join('<br>')}${s ? ` · stare 0x${s.hex}` : ''}</div>
    ${t.tip ? `<div class="dtc-s" style="margin-top:4px">${icon('help', 12)} ${esc(t.tip)}</div>` : ''}</div>
    <a class="btn sm" target="_blank" rel="noopener" href="${searchUrl(`${code} ${q}`)}">${icon('ext', 13)} Caută</a></div>`;
}

export default {
  id: 'erori',
  label: 'Erori',
  icon: 'alert',
  badge: true,
  section: 'diag',
  eyebrow: 'Coduri de eroare',
  title: 'Citește și șterge erorile.',
  sub: 'Memoria de erori a MIU (KWP2000, cu starea fiecărui cod: prezent acum / memorat, martor aprins, simptom) și, dacă ECU-ul răspunde la OBD, codurile OBD standard.',

  mount(root, ctx) {
    const { model } = ctx;
    root.innerHTML = `<div class="grid">
      <article class="card s12">
        <div class="card-h" style="flex-wrap:wrap">
          <div><div class="card-t">Memoria de erori</div><div class="card-sub" data-when>Necitită încă.</div></div>
          <div class="btns">
            <button class="btn dark" data-read>${icon('refresh', 15)} Citește erorile</button>
            <button class="btn danger" data-clear>${icon('trash', 15)} Șterge erorile</button>
          </div>
        </div>
        <div class="note" style="margin-top:14px">${icon('help', 16)}<div>Șterge erorile cu <b>motorul oprit și contactul pus</b>. După ștergere aplicația le citește din nou: ce rămâne e un defect <b>prezent acum</b> (rezolvă-l întâi). Un cod „memorat” care revine după un drum arată un defect intermitent (mufă, fir, masă). Erorile ABS-ului și ale celorlalte module: pagina <a href="#/moto">Motocicletă</a>.</div></div>
      </article>
      <article class="card s8"><div class="card-h"><span class="card-t">MIU (KWP2000)</span><span class="badge" data-nk>0</span></div><div data-kwp class="empty"><b>Nicio citire</b>Apasă „Citește erorile”.</div></article>
      <article class="card s4"><div class="card-h"><span class="card-t">OBD standard</span><span class="badge" data-no>0</span></div><div data-obd class="empty"><b>Nicio citire</b>Apasă „Citește erorile”.</div></article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    let reading = false;
    let readT = null;
    let seen = model.dtc.done;

    const busy = () => ['scanning', 'info'].includes(model.st.s) || ctx.wizard.state === 'capture' || ctx.wizard.state === 'settle';
    const read = async (cmd = 'DTC') => {
      try {
        reading = true;
        seen = model.dtc.done;
        clearTimeout(readT);
        readT = setTimeout(() => (reading = false), 15000);
        await ctx.send(cmd);
      } catch (e) {
        reading = false;
        ctx.toast(e.message, 'bad');
      }
      update();
    };
    $('[data-read]').addEventListener('click', () => read('DTC'));
    $('[data-clear]').addEventListener('click', async () => {
      const ok = await ctx.confirm('Ștergere erori', 'Motorul trebuie să fie <b>oprit</b>, contactul <b>pus</b>. Se șterge memoria de erori a MIU (și codurile OBD, dacă ECU-ul le are). Defectele prezente acum revin imediat.', 'Șterge', true);
      if (ok) read('CLEAR');
    });

    const update = () => {
      const d = model.dtc;
      if (d.done !== seen) reading = false;
      const can = model.connected() && !busy();
      $('[data-read]').disabled = reading || !can;
      $('[data-clear]').disabled = reading || !can;
      $('[data-when]').textContent = reading
        ? 'Citesc…'
        : d.done
          ? `Citită la ${timeStr(new Date(Date.now() - (model.now() - d.done)))}${d.clrKwp && d.clrKwp.at >= d.done - 5000 ? (d.clrKwp.ok ? ' · după ștergere' : ' · ștergerea a fost refuzată') : ''}`
          : model.connected()
            ? busy()
              ? 'Aștept să se termine scanarea / identificarea / înregistrarea…'
              : 'Necitită încă.'
            : 'Conectează-te la MIU ca să citești erorile.';

      // MIU
      const k = d.kwp;
      const kEl = $('[data-kwp]');
      let html;
      if (!k) html = '<b>Nicio citire</b>Apasă „Citește erorile”.';
      else if (!k.list) html = `<b>Fără listă</b>${esc(errLine(k))}`;
      else if (!k.list.length) html = '<b>Nicio eroare memorată</b>Memoria MIU e goală.';
      else {
        const present = k.list.filter((x) => kwpStatus(x.s).present);
        const rest = k.list.filter((x) => !kwpStatus(x.s).present);
        html = [...present, ...rest].map((x) => codeRow(x.c, x.s)).join('');
        html += `<p class="card-sub" style="margin-top:12px">Codurile vin în format SAE J2012 (P0xxx generice); starea e decodată după ISO 14230-3. Cerere: <span class="mono">${esc(k.q || '')}</span>${k.n > k.list.length ? ` · ECU raportează ${k.n} coduri, afișate ${k.list.length}` : ''}.</p>`;
      }
      if (d.clrKwp && !d.clrKwp.ok && d.clrKwp.at >= (d.done || 0) - 5000) html = `<div class="note bad" style="margin-bottom:10px">${icon('alert', 16)}<div>Ștergerea a fost refuzată: ${esc(errLine(d.clrKwp))}${d.clrKwp.nrc === '22' ? ' Oprește motorul, lasă contactul pus și reîncearcă.' : ''}</div></div>${html}`;
      if (kEl.dataset.h !== html) {
        kEl.innerHTML = html;
        kEl.dataset.h = html;
        kEl.className = k && k.list && k.list.length ? '' : 'empty';
      }
      $('[data-nk]').textContent = String(k && k.list ? k.list.length : 0);

      // OBD
      const oEl = $('[data-obd]');
      const o3 = d.obd3;
      const o7 = d.obd7;
      let oh;
      if (!o3 && !o7) oh = model.connected() && model.ecu.obdOk === false ? '<b>Indisponibil</b>ECU-ul nu răspunde la OBD — normal la MIU. Erorile sunt în lista MIU.' : '<b>Nicio citire</b>Apasă „Citește erorile”.';
      else {
        const l3 = (o3 && o3.list) || [];
        const l7 = ((o7 && o7.list) || []).filter((c) => !l3.some((x) => x.c === c.c));
        if (!l3.length && !l7.length) oh = o3 && !o3.list ? `<b>OBD indisponibil</b>${esc(errLine(o3))}` : '<b>Niciun cod OBD</b>Nici memorat, nici în așteptare.';
        else oh = l3.map((c) => codeRow(c.c, null, 'memorat (mod 03)')).join('') + l7.map((c) => codeRow(c.c, null, 'în așteptare (mod 07)')).join('');
      }
      if (oEl.dataset.h !== oh) {
        oEl.innerHTML = oh;
        oEl.dataset.h = oh;
        oEl.className = oh.startsWith('<b>') ? 'empty' : '';
      }
      $('[data-no]').textContent = String(((o3 && o3.list) || []).length);
    };
    return { update };
  },
};
