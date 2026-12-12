import { icon } from '../icons.js';
import { download, toCsv } from '../recorder.js';
import { idb } from '../store.js';
import { dateTimeStr, durStr, esc, timeStr } from '../util.js';

export default {
  id: 'jurnal',
  label: 'Jurnal',
  icon: 'db',
  section: 'diag',
  eyebrow: 'Înregistrări',
  title: 'Păstrează fiecare drum.',
  sub: 'Înregistrează sesiuni (toți parametrii + răspunsurile brute 21 xx) în telefon/calculator și exportă-le în CSV pentru Excel sau analiză.',

  mount(root, ctx) {
    const { rec, settings, model } = ctx;
    root.innerHTML = `<div class="grid">
      <article class="card s12">
        <div class="card-h" style="flex-wrap:wrap">
          <div><div class="card-t">Înregistrare</div><div class="card-sub" data-recst></div></div>
          <div class="btns">
            <label class="field" style="grid-auto-flow:column;align-items:center;gap:8px"><span>Rată</span>
              <select class="input" data-rate style="width:auto;height:34px">${[1, 2, 5, 10].map((r) => `<option value="${r}" ${settings.recRate === r ? 'selected' : ''}>${r} / s</option>`).join('')}</select></label>
            <label class="field" style="grid-auto-flow:column;align-items:center;gap:8px"><span>CSV</span>
              <select class="input" data-sep style="width:auto;height:34px"><option value="," ${settings.csvSep === ',' ? 'selected' : ''}>standard (, și .)</option><option value=";" ${settings.csvSep === ';' ? 'selected' : ''}>Excel RO (; și ,)</option></select></label>
            <button class="btn dark" data-rec></button>
          </div>
        </div>
      </article>
      <article class="card s8"><div class="card-h"><span class="card-t">Sesiuni salvate</span><span class="card-sub" data-cnt></span></div><div data-list style="margin-top:8px"></div></article>
      <article class="card s4"><div class="card-h"><span class="card-t">Mesaje interfață</span><button class="btn sm" data-logcsv>${icon('file', 13)} Export</button></div><div data-logs style="margin-top:10px;max-height:520px;overflow:auto"></div></article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    $('[data-rate]').addEventListener('change', (e) => {
      settings.recRate = +e.target.value;
      ctx.save();
    });
    $('[data-sep]').addEventListener('change', (e) => {
      settings.csvSep = e.target.value;
      ctx.save();
    });
    $('[data-rec]').addEventListener('click', async () => {
      if (rec.active) {
        const m = await rec.stop();
        ctx.toast(`Salvat: ${m.rows} rânduri.`);
      } else {
        await rec.start(settings.recRate || 5);
        ctx.toast('Înregistrare pornită.');
      }
      list();
    });
    $('[data-logcsv]').addEventListener('click', () => {
      const lines = ['ora;nivel;mesaj', ...model.logs.map((l) => `${new Date(l.time).toISOString()};${l.t === 'err' ? 'eroare' : l.l};${String(l.m).replace(/;/g, ',')}`)];
      download(`piaggio-miu-mesaje-${Date.now()}.csv`, lines.join('\r\n'));
    });

    const list = async () => {
      let ss = [];
      try {
        ss = await idb.sessions();
      } catch (e) {
        $('[data-list]').innerHTML = `<div class="note bad">${icon('alert', 16)}<div>Stocarea locală nu e disponibilă: ${esc(e.message)}</div></div>`;
        return;
      }
      $('[data-cnt]').textContent = ss.length ? `${ss.length} sesiuni` : '';
      $('[data-list]').innerHTML = ss.length
        ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Început</th><th>Durată</th><th class="r">Rânduri</th><th>Legătură</th><th></th></tr></thead><tbody>${ss
            .map(
              (s) => `<tr><td>${dateTimeStr(s.start)}</td><td>${s.end ? durStr(s.end - s.start) : '<span class="chip"><i class="bad"></i>în curs</span>'}</td><td class="r num">${s.rows}</td><td class="muted">${esc(s.link || '')}</td>
              <td class="r"><div class="btns" style="justify-content:flex-end"><button class="btn sm" data-csv="${s.id}">${icon('file', 13)} CSV</button><button class="btn sm danger" data-del="${s.id}" aria-label="Șterge">${icon('trash', 13)}</button></div></td></tr>`,
            )
            .join('')}</tbody></table></div>`
        : '<div class="empty"><b>Nicio sesiune</b>Pornește citirea live, apoi „Pornește înregistrarea”.</div>';
    };
    root.addEventListener('click', async (e) => {
      const c = e.target.closest('[data-csv]');
      const d = e.target.closest('[data-del]');
      if (c) {
        const ss = await idb.sessions();
        const meta = ss.find((s) => s.id === c.dataset.csv);
        const rows = await idb.rows(meta.id);
        const d0 = new Date(meta.start);
        const name = `piaggio-miu-${d0.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
        download(name, toCsv(meta, rows, settings.csvSep || ','));
      } else if (d) {
        if (!(await ctx.confirm('Ștergi sesiunea?', 'Datele înregistrate se pierd definitiv.', 'Șterge', true))) return;
        await idb.remove(d.dataset.del);
        list();
      }
    });
    list();

    let lastLogs = -1;
    const update = () => {
      $('[data-rec]').innerHTML = rec.active ? `${icon('stop', 15)} Oprește înregistrarea` : `${icon('record', 15)} Pornește înregistrarea`;
      $('[data-recst]').textContent = rec.active ? `Înregistrez de ${durStr(rec.elapsed())} · ${rec.active.meta.rows} rânduri` : 'Oprită.';
      if (model.logs.length !== lastLogs) {
        lastLogs = model.logs.length;
        $('[data-logs]').innerHTML = model.logs.length
          ? model.logs
              .slice(-150)
              .reverse()
              .map((l) => `<div style="padding:8px 0;border-bottom:1px solid var(--line-soft);font-size:12.5px"><span class="muted mono">${timeStr(new Date(l.time))}</span> <span class="src ${l.t === 'err' || l.l === 'e' ? 'adc' : l.l === 'w' ? 'miu' : ''}">${l.t === 'err' ? l.c : l.l}</span> ${esc(l.m)}</div>`)
              .join('')
          : '<div class="empty">Niciun mesaj încă.</div>';
      }
    };
    return { update };
  },
};
