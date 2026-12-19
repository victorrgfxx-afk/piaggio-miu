import { icon } from '../icons.js';
import { nrcText } from '../dtc.js';
import { esc, hexToBytes, timeStr } from '../util.js';
import { board } from '../board.js';

export default {
  id: 'laborator',
  label: 'Laborator',
  icon: 'flask',
  section: 'tools',
  eyebrow: 'Unelte avansate',
  title: 'Sub șa, la nivel de octet.',
  sub: 'Comenzi brute KWP2000, scanner de identificatori (21 xx valori, 1A xx identificare), setări de protocol K-line și traficul complet cu interfața.',

  mount(root, ctx) {
    const { model, settings } = ctx;
    const cfg = model.cfg || { kf: -1, kp: -1, p4: 0, p3: 0, echo: 1, sess: 1, adc: 0, ta: 0, bd: 0, profiles: [] };
    root.innerHTML = `<div class="grid">
      <article class="card s6"><div class="card-t">Comandă brută (RAW)</div>
        <p class="card-sub" style="margin:6px 0 10px">Octeții serviciului, fără antet/checksum (îi pune interfața). Implicit sunt permise doar serviciile de citire și ștergerea erorilor; scrierea / rutinele cer modul expert.</p>
        <div style="display:flex;gap:8px"><input class="input mono" data-raw placeholder="ex. 21 01" value="21 01"><button class="btn dark" data-send>Trimite</button></div>
        <div class="opt"><div><b>Mod expert (RAW!)</b><span>Permite orice serviciu — poți modifica sau bloca MIU-ul. Doar dacă știi exact ce faci.</span></div><span class="switch"><input type="checkbox" data-expert ${settings.expert ? 'checked' : ''}><i></i></span></div>
        <div data-rawout style="margin-top:6px"></div>
      </article>
      <article class="card s6"><div class="card-t">Scanner</div>
        <p class="card-sub" style="margin:6px 0 10px">Întreabă MIU-ul, pe rând, ce identificatori are (doar citire, ~0,05–0,5 s / ID). Cei găsiți cu „21” se pot adăuga în profil din pagina Învățare.</p>
        <div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap">
          <label class="field"><span>Serviciu</span><select class="input" data-svc style="width:auto"><option value="L">21 xx — valori</option><option value="I">1A xx — identificare</option></select></label>
          <label class="field"><span>De la</span><input class="input mono" data-from value="01" maxlength="2" style="width:70px"></label>
          <label class="field"><span>Până la</span><input class="input mono" data-to value="FE" maxlength="2" style="width:70px"></label>
          <button class="btn dark" data-scan>${icon('scan', 15)} Scanează</button>
        </div>
        <div class="progress" style="margin-top:14px"><i data-sprog></i></div>
        <div class="card-sub" data-sst style="margin-top:6px"></div>
        <div data-sres style="margin-top:8px;max-height:320px;overflow:auto"></div>
      </article>
      <article class="card s6"><div class="card-t">Protocol K-line</div>
        <p class="card-sub" style="margin:6px 0 4px">Implicit totul e automat (fast-init și 5 baud, adresele MIU uzuale). Schimbă doar dacă detecția nu merge.</p>
        <div class="opt"><div><b>Profil de inițializare</b><span>Forțează un protocol (altfel le încearcă pe toate, începând cu ultimul care a mers).</span></div><select class="input" data-kf style="width:auto;max-width:240px"><option value="-1">automat</option>${(cfg.profiles || []).map((p, i) => `<option value="${i}" ${cfg.kf === i ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="opt"><div><b>Adresă ECU</b><span>Hex (ex. 10, 11, 12, 33). Gol = automat.</span></div><input class="input mono" data-ta maxlength="2" value="${cfg.ta ? cfg.ta.toString(16).toUpperCase().padStart(2, '0') : ''}" style="width:80px"></div>
        <div class="opt"><div><b>Viteză (baud)</b><span>Gol = 10400 baud (standard ISO 14230). Schimbă doar dacă știi că ECU-ul tău folosește altă viteză.</span></div><input class="input" data-bd type="number" min="1200" max="65000" value="${cfg.bd && cfg.bd !== 10400 ? cfg.bd : ''}" style="width:100px"></div>
        <div class="opt"><div><b>P4 (ms între octeți)</b><span>0 = cadru continuu. Mărește (2–5) dacă ECU pierde octeți.</span></div><input class="input" data-p4 type="number" min="0" max="20" value="${cfg.p4}" style="width:90px"></div>
        <div class="opt"><div><b>P3 (ms între cereri)</b><span>0 = optimizat automat (8 / 25 / 55 ms).</span></div><input class="input" data-p3 type="number" min="0" max="250" value="${cfg.p3}" style="width:90px"></div>
        <div class="opt"><div><b>Ecou K-line</b><span>L9637D întoarce fiecare octet trimis — lasă pornit.</span></div><span class="switch"><input type="checkbox" data-echo ${cfg.echo ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Sesiune de diagnoză (10 81)</b><span>Cerută după inițializare; unele MIU o refuză (nu e grav).</span></div><span class="switch"><input type="checkbox" data-sess ${cfg.sess ? 'checked' : ''}><i></i></span></div>
        <div class="opt"><div><b>Intrare analogică (${board().oil})</b><span>Citește mereu senzorul propriu (altfel doar în timpul citirii live, dacă e configurat în Setări).</span></div><span class="switch"><input type="checkbox" data-adc ${cfg.adc ? 'checked' : ''}><i></i></span></div>
        <div class="btns" style="margin-top:12px"><button class="btn dark" data-apply>${icon('save', 14)} Aplică</button><button class="btn" data-reconnect>${icon('refresh', 14)} Reconectează MIU</button></div>
      </article>
      <article class="card s6"><div class="card-h"><span class="card-t">Trafic</span><div class="btns"><label class="opt" style="padding:0;border:0;gap:8px"><span class="card-sub">valori live</span><span class="switch"><input type="checkbox" data-showlive><i></i></span></label><button class="btn sm" data-clr>Golește</button></div></div>
        <div class="term" data-term style="margin-top:10px"></div>
        <div style="display:flex;gap:8px;margin-top:10px"><input class="input mono" data-cmd placeholder="comandă (ex. STATUS, INFO, CFG p3=25)"><button class="btn" data-cmdsend aria-label="Trimite">${icon('term', 15)}</button></div>
      </article>
    </div>`;
    const $ = (s) => root.querySelector(s);
    const doRaw = async () => {
      const hex = $('[data-raw]').value.trim();
      const expert = $('[data-expert]').checked;
      if (!/^[0-9a-f\s]+$/i.test(hex) || hex.replace(/\s/g, '').length % 2) return ctx.toast('Hex invalid.', 'warn');
      if (expert && !(await ctx.confirm('Mod expert', 'Comanda poate modifica MIU-ul (programare, rutine, resetări, actuatori). Continui pe propria răspundere?', 'Trimite', true))) return;
      ctx.send(`${expert ? 'RAW!' : 'RAW'} ${hex}`).catch((e) => ctx.toast(e.message, 'bad'));
    };
    $('[data-send]').addEventListener('click', doRaw);
    $('[data-raw]').addEventListener('keydown', (e) => e.key === 'Enter' && doRaw());
    $('[data-expert]').addEventListener('change', (e) => {
      settings.expert = e.target.checked;
      ctx.save();
    });
    $('[data-svc]').addEventListener('change', (e) => {
      $('[data-from]').value = e.target.value === 'I' ? '80' : '01';
      $('[data-to]').value = e.target.value === 'I' ? '9F' : 'FE';
    });
    $('[data-scan]').addEventListener('click', () => {
      const f = $('[data-from]').value.trim();
      const t = $('[data-to]').value.trim();
      if (!/^[0-9a-f]{1,2}$/i.test(f) || !/^[0-9a-f]{1,2}$/i.test(t)) return ctx.toast('Interval invalid (hex, 2 cifre).', 'warn');
      scanFrom = f.toUpperCase();
      ctx.send(`SCAN ${$('[data-svc]').value} ${f} ${t}`).catch((e) => ctx.toast(e.message, 'bad'));
    });
    $('[data-apply]').addEventListener('click', () => {
      const v = (s) => $(s).value.trim();
      const ta = v('[data-ta]');
      if (ta && !/^[0-9a-f]{1,2}$/i.test(ta)) return ctx.toast('Adresa ECU: hex, 2 cifre.', 'warn');
      const c = `CFG kf=${v('[data-kf]')} ta=${ta ? `0x${ta}` : 0} bd=${+v('[data-bd]') || 0} p4=${+v('[data-p4]') || 0} p3=${+v('[data-p3]') || 0} echo=${$('[data-echo]').checked ? 1 : 0} sess=${$('[data-sess]').checked ? 1 : 0} adc=${$('[data-adc]').checked ? 1 : 0}`;
      ctx
        .send(c)
        .then(() => ctx.toast('Setări trimise și memorate în ESP32 (se aplică la următoarea conectare).'))
        .catch((e) => ctx.toast(e.message, 'bad'));
    });
    $('[data-reconnect]').addEventListener('click', () => ctx.send(ctx.session.connectCmd()).catch((e) => ctx.toast(e.message, 'bad')));
    const sendCmd = () => {
      const c = $('[data-cmd]').value.trim();
      if (!c) return;
      ctx.send(c).catch((e) => ctx.toast(e.message, 'bad'));
      $('[data-cmd]').value = '';
    };
    $('[data-cmdsend]').addEventListener('click', sendCmd);
    $('[data-cmd]').addEventListener('keydown', (e) => e.key === 'Enter' && sendCmd());
    $('[data-clr]').addEventListener('click', () => {
      ctx.term.length = 0;
      termDirty = true;
    });
    $('[data-showlive]').addEventListener('change', () => (termDirty = true));

    let scanFrom = '01';
    let termDirty = true;
    const off = model.on('term', () => (termDirty = true));
    let lastRaw = -1;
    let lastScan = '';
    const update = () => {
      if (termDirty) {
        termDirty = false;
        const live = $('[data-showlive]').checked;
        const rows = ctx.term.filter((l) => live || l.dir !== 'rx' || !/^\{"t":"(l|o|adc|stat)"/.test(l.text)).slice(-220);
        const el = $('[data-term]');
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
        el.innerHTML = rows
          .map((l) => {
            const cls = l.dir === 'tx' ? 'tx' : l.dir === 'dm' ? 'dm' : /"t":"err"/.test(l.text) ? 'er' : /"l":"w"/.test(l.text) ? 'wa' : '';
            return `<span class="${cls}">${timeStr(new Date(l.time))} ${l.dir === 'tx' ? '→' : '←'} ${esc(l.text)}</span>`;
          })
          .join('\n');
        if (atBottom) el.scrollTop = el.scrollHeight;
      }
      if (model.raws.length !== lastRaw) {
        lastRaw = model.raws.length;
        $('[data-rawout]').innerHTML = model.raws
          .slice(-6)
          .reverse()
          .map((r) => {
            const b = r.r ? hexToBytes(r.r) : [];
            const neg = b[0] === 0x7f && b.length >= 3 ? ` — refuz: ${nrcText(b[2].toString(16).toUpperCase().padStart(2, '0'))}` : '';
            return `<div style="padding:8px 0;border-bottom:1px solid var(--line-soft)"><div class="mono">→ ${esc(r.q.replace(/(..)/g, '$1 ').trim())}</div><div class="mono" style="color:${r.e || neg ? 'var(--bad)' : 'var(--ink-1)'}">← ${esc(r.r ? r.r.replace(/(..)/g, '$1 ').trim() : r.e)}${esc(neg)}</div></div>`;
          })
          .join('');
      }
      const sc = model.scan;
      const key = `${sc.running}|${sc.at}|${sc.n}|${sc.found.size}|${model.connected()}`;
      if (key !== lastScan) {
        lastScan = key;
        const from = parseInt(scanFrom, 16);
        const at = sc.at ? parseInt(sc.at, 16) : from;
        const to = sc.to ? parseInt(sc.to, 16) : from + 1;
        $('[data-sprog]').style.width = `${sc.running || sc.at ? Math.min(100, ((at - from + 1) / Math.max(1, to - from + 1)) * 100) : 0}%`;
        $('[data-sst]').textContent = sc.running ? `Scanez ${sc.svc} … ${sc.at || ''} · găsite ${sc.found.size}` : sc.done ? `Gata — ${sc.found.size} identificatori găsiți${sc.abort ? ' (oprită înainte de capăt)' : ''}.` : '';
        $('[data-scan]').disabled = sc.running || !model.connected();
        $('[data-sres]').innerHTML = sc.found.size
          ? `<table class="tbl"><thead><tr><th>ID</th><th class="r">Octeți</th><th>Date</th></tr></thead><tbody>${[...sc.found]
              .map(([id, f]) => `<tr><td class="mono">${esc(sc.svc)} ${esc(id)}</td><td class="r num">${f.n ?? '—'}</td><td class="mono" style="word-break:break-all">${f.nrc ? `refuzat: ${esc(nrcText(f.nrc))}` : esc((f.d || '').replace(/(..)/g, '$1 ').trim())}</td></tr>`)
              .join('')}</tbody></table>`
          : '';
      }
    };
    return {
      update,
      destroy() {
        off();
      },
    };
  },
};
