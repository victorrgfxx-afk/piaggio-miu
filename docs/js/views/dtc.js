import { explain, kwpStatus, nrcText, obdCode, searchUrl } from '../dtc.js';
import { icon } from '../icons.js';
import { esc, timeStr } from '../util.js';

// Folosite si de pagina Motocicleta (erorile altor module: ABS etc.).
export function errLine(rec, who = 'ECU') {
  if (!rec) return '';
  if (rec.nrc) return `${who} a refuzat cererea: ${nrcText(rec.nrc)}.`;
  if (rec.err) return `Fără răspuns (${rec.err}).`;
  return '';
}

// Un cod de eroare, pe intelesul oricui: ce componenta, cat de grav e, ce simti la condus si ce faci.
export function codeRow(c, st, extra = '', { lamp = 'martor motor aprins', q = 'Piaggio MIU' } = {}) {
  const code = obdCode(c);
  const s = st === null || st === undefined ? null : kwpStatus(st);
  const x = explain(code, s);
  const lines = [];
  if (s) lines.push(`${esc(s.text)}${s.mil ? ` · <b>${esc(lamp)}</b>` : ''}${s.pendingTest ? ' · test neterminat' : ''}`);
  if (s && s.symptom.length) lines.push(esc(s.symptom.join('; ')));
  if (extra) lines.push(extra);
  if (!x.exact) lines.push('descriere generală (cod specific producătorului sau nelistat)');
  let ride = '';
  const ex = [];
  if (x.ride && x.now) {
    ride = `<span class="ride ${x.ride.tone}"><i></i>${esc(x.ride.label)}</span>`;
    if (x.eff) ex.push(`<p><b>Ce simți:</b> ${esc(x.eff)}</p>`);
    ex.push(`<p><b>Ce faci:</b> ${esc(x.ride.text)}</p>`);
  } else if (x.ride) {
    ride = `<span class="ride ${x.sev === 2 ? 'warn' : 'ok'}"><i></i>Nu e activ acum</span>`;
    if (x.eff) ex.push(`<p><b>Când apare:</b> ${esc(x.eff)}</p>`);
    ex.push(`<p>Defectul a apărut și a dispărut — de obicei o mufă, un fir sau o masă care face contact prost. Șterge erorile și urmărește dacă revine. Dacă revine: <b>${esc(x.ride.label.toLowerCase())}</b>.</p>`);
  } else if (!x.now) ex.push('<p>Acum nu e prezent: de obicei o mufă, un fir sau o masă care face contact prost. Șterge erorile și urmărește dacă revine.</p>');
  if (x.tip) ex.push(`<p>${icon('help', 12)} <b>Verifică:</b> ${esc(x.tip)}</p>`);
  return `<div class="dtc" data-code="${code}" data-sev="${x.sev === null ? '' : x.sev}"><span class="dtc-code ${s ? (s.present ? 'on' : '') : ''}">${code}</span>
    <div><div class="dtc-t">${esc(x.text || code)} ${ride}</div><div class="dtc-s">${lines.join('<br>')}${s ? ` · stare 0x${s.hex}` : ''}</div>
    ${ex.length ? `<div class="dtc-x">${ex.join('')}</div>` : ''}</div>
    <a class="btn sm" target="_blank" rel="noopener" href="${searchUrl(`${code} ${q}`)}">${icon('ext', 13)} Caută</a></div>`;
}

// Codurile ledului imobilizatorului (manualul de service Vespa GTS 250 i.e., diagnoza imobilizatorului).
export const IMMO_BLINK = [
  [1, 'Linia serială nu e detectată', 'cablajul dintre imobilizator (antena de la contact) și calculator'],
  [2, 'Calculatorul nu vede semnalul transponderului', 'antena din jurul contactului sau o cheie fără transponder'],
  [3, 'Calculatorul nu recunoaște cheia', 'cheie neprogramată pentru acest scuter'],
];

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
      <article class="card s12" data-immo>
        <div class="card-h"><div><div class="card-t">Motorul nu pornește și ledul cheii clipește?</div><div class="card-sub">Ledul imobilizatorului de pe bord dă un cod: numără clipirile după ce pui contactul. Apoi ledul rămâne aprins și motorul nu pornește.</div></div></div>
        <ul class="blink">${IMMO_BLINK.map(([n, t, w]) => `<li><span class="blink-n" aria-label="${n} ${n === 1 ? 'clipire' : 'clipiri'}">${'<i></i>'.repeat(n)}</span><div><b>${n} ${n === 1 ? 'clipire' : 'clipiri'} — ${esc(t)}</b><span>Verifică: ${esc(w)}.</span></div></li>`).join('')}</ul>
        <p class="card-sub" style="margin-top:10px">Codurile sunt din manualul de service Vespa GTS 250 i.e.; pe alte modele pot diferi — verifică manualul modelului tău. O cheie nouă se programează la service, cu cheia master.</p>
      </article>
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
