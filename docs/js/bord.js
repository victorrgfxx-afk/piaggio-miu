// Ce arata pagina Bord, calculat din datele reale (fara DOM, testat in Node): martorii, starea
// generala pe intelesul oricui, erorile active, motorul, bateria. Pragurile bateriei sunt cele din
// electrical.js (cu sursele lor); temperatura nu are un prag inventat: martorul rosu se aprinde la
// eroarea de supraincalzire raportata de MIU (P0217) sau peste pragul ales in Setari, din manualul modelului.
import { explain, kwpStatus, obdCode } from './dtc.js';
import { chargeVerdict, restVerdict } from './electrical.js';
import { roleFromText } from './moto.js';

export const COLD_C = 40; // sub atat: motor rece (martor albastru) — mergi usor pana se incalzeste
export const RUN_RPM = 300; // peste atat: motorul merge
export const CHARGE_RPM = 4500; // de aici verdictul de incarcare (testul de service se face la ~5000 rot/min)

function val(model, key) {
  const m = model.metric(key);
  if (!m || m.v === null || m.stale) return null;
  return m.v;
}

// Codurile citite (MIU si OBD), cu explicatia si daca sunt active acum.
export function bordCodes(model) {
  const out = [];
  const k = model.dtc.kwp;
  if (k && k.list)
    for (const x of k.list) {
      const code = obdCode(x.c);
      const st = x.s === undefined || x.s === null ? null : kwpStatus(x.s);
      out.push({ code, src: 'MIU', st, x: explain(code, st) });
    }
  const o = model.dtc.obd3;
  if (o && o.list)
    for (const x of o.list) {
      const code = obdCode(x.c);
      if (!out.some((e) => e.code === code)) out.push({ code, src: 'OBD', st: null, x: explain(code, null) });
    }
  out.sort((a, b) => Number(b.x.now) - Number(a.x.now) || (b.x.sev ?? -1) - (a.x.sev ?? -1));
  return out;
}

// Modulul ABS gasit la scanarea modulelor (pagina Motocicleta), daca exista.
export function absModule(model) {
  for (const e of model.mods.values()) if (roleFromText(e.text) === 'ABS') return e;
  return null;
}

export function bordState(model, settings = {}) {
  const connected = model.connected();
  const rpm = val(model, 'rpm');
  const eng = val(model, 'eng');
  const batt = val(model, 'batt');
  const running = rpm !== null && rpm > RUN_RPM;
  const codes = bordCodes(model);
  const active = codes.filter((c) => c.x.now);
  const read = !!(model.dtc.kwp || model.dtc.obd3);
  const tempWarn = Number.isFinite(settings.tempWarn) && settings.tempWarn > 0 ? settings.tempWarn : null;

  // martorii
  const mil = model.flag('fMil');
  const lamps = {};
  lamps.eng = active.length || (mil && !mil.stale && mil.v) ? 'on' : 'off';
  const overheat = active.some((c) => c.code === 'P0217');
  const hot = overheat || (tempWarn !== null && eng !== null && eng >= tempWarn);
  lamps.temp = hot ? 'red' : eng !== null && eng < COLD_C ? 'blue' : 'off';

  let battV = null;
  if (batt !== null) {
    if (batt > 15.2) battV = { level: 'bad', title: 'Supraîncărcare', text: chargeVerdict(batt).text };
    else if (rpm === null) battV = { level: 'info', title: 'Tensiune măsurată', text: 'Fără turația motorului nu știu dacă bateria e în repaus sau se încarcă, deci nu dau verdict; testul complet e în pagina Motocicletă.' };
    else if (running && rpm >= CHARGE_RPM) battV = chargeVerdict(batt);
    else if (running) battV = { level: 'info', title: 'Motorul merge la turație mică', text: 'Verdictul de încărcare se dă la turație mare (testul de service e la 5000 rot/min, în pagina Motocicletă); la ralanti unele scutere încarcă puțin sau deloc.' };
    else battV = restVerdict(batt);
  }
  lamps.batt = battV && battV.level === 'bad' ? 'red' : 'off';

  const abs = absModule(model);
  const absAct = abs && abs.dtc && abs.dtc.list ? abs.dtc.list.filter((x) => x.s === undefined || x.s === null || kwpStatus(x.s).present || kwpStatus(x.s).storage === 2) : [];
  lamps.abs = !abs ? 'hidden' : absAct.length ? 'on' : 'off';

  // starea generala
  const sev = active.reduce((m, c) => Math.max(m, c.x.sev ?? 1), -1);
  let level = 'ok';
  const why = [];
  if (hot) {
    level = 'bad';
    why.push(overheat ? 'MIU raportează supraîncălzire' : `motorul are ${Math.round(eng)} °C (pragul tău: ${tempWarn} °C)`);
  }
  if (active.length) {
    if (sev >= 2) level = 'bad';
    else if (sev === 1 && level !== 'bad') level = 'warn';
    why.push(`${active.length} ${active.length === 1 ? 'eroare activă' : 'erori active'}`);
  }
  if (lamps.batt === 'red') {
    if (level === 'ok') level = 'warn';
    why.push(`bateria: ${battV.title.toLowerCase()}`);
  }
  if (absAct.length) {
    if (level === 'ok') level = 'warn';
    why.push('ABS cu eroare activă');
  }
  let title;
  let text;
  const worst = active.find((c) => c.x.ride) || null;
  if (!connected) {
    level = 'unk';
    title = 'Fără legătură cu MIU';
    text = 'Conectează interfața și pune contactul: bordul se completează cu datele calculatorului.';
  } else if (level === 'bad') {
    const w = worst && worst.x.sev === 2 ? worst.x.ride : null;
    title = hot ? 'Oprește motorul' : w ? w.label : 'Nu forța motorul';
    text = `${capital(why.join(' · '))}. ${hot ? 'Oprește în siguranță și lasă motorul să se răcească.' : w ? w.text : ''}`.trim();
  } else if (level === 'warn') {
    title = 'Mergi la service curând';
    text = `${capital(why.join(' · '))}.`;
  } else if (!read) {
    level = 'unk';
    title = 'Erorile nu au fost citite';
    text = 'Citește erorile ca bordul să știe dacă martorul motorului trebuie să fie aprins.';
  } else {
    title = 'Totul în regulă';
    const bits = [codes.length ? `nicio eroare activă (${codes.length} ${codes.length === 1 ? 'memorată' : 'memorate'})` : 'nicio eroare'];
    if (eng !== null) bits.push(eng < COLD_C ? 'motorul e încă rece' : 'motorul e cald');
    if (battV && battV.level === 'ok') bits.push('bateria e în regulă');
    text = `${capital(bits.join(' · '))}.`;
  }

  // martorii aprinsi, explicati
  const lit = [];
  if (lamps.eng === 'on') lit.push({ k: 'eng', tone: 'amber', text: active.length ? `Martorul motorului: MIU are ${active.length === 1 ? 'o eroare activă' : `${active.length} erori active`} (mai jos, pe înțeles).` : 'Martorul motorului: MIU raportează martorul aprins; citește erorile.' });
  if (lamps.temp === 'red') lit.push({ k: 'temp', tone: 'red', text: 'Temperatura motorului: prea fierbinte — oprește în siguranță și lasă-l să se răcească.' });
  if (lamps.temp === 'blue') lit.push({ k: 'temp', tone: 'blue', text: `Temperatura motorului (albastru): sub ${COLD_C} °C, motorul e încă rece — mergi ușor până se încălzește.` });
  if (lamps.batt === 'red') lit.push({ k: 'batt', tone: 'red', text: `Bateria: ${battV.title.toLowerCase()} — ${battV.text}` });
  if (lamps.abs === 'on') lit.push({ k: 'abs', tone: 'amber', text: 'ABS: modulul ABS are o eroare activă. Frânele merg, dar fără ABS: evită frânările bruște (detalii în Motocicletă).' });

  return {
    lit,
    connected,
    running,
    rpm,
    eng,
    batt,
    battV,
    tempWarn,
    lamps,
    codes,
    active,
    read,
    level,
    title,
    text,
    abs,
  };
}

function capital(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

// Sursa vitezei, pentru eticheta din butucul ceasului.
export function speedSrcText(src) {
  if (!src) return '';
  if (src.gps) return 'GPS';
  if (src.o !== undefined) return 'OBD';
  if (src.p) return 'MIU';
  return '';
}

export const SPEED_MAX = [100, 120, 140, 160];
export const speedMaxOf = (settings) => (SPEED_MAX.includes(settings.speedMax) ? settings.speedMax : 140);
