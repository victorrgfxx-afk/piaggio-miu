// Ce cerem de la ECU la fiecare ciclu (comanda POLL a firmware-ului):
//   L= identificatori 21 xx cititi la fiecare ciclu, l= cititi rar (cel mult o data la ~2 s),
//   O= / o= PID-uri OBD (doar daca ECU-ul raspunde la OBD), A=1 intrarea analogica.
// Identificatorii fara campuri mapate se citesc rar (raman vizibili in Invatare); in modul invatare
// sau cand o pagina "urmareste" un identificator, acesta se citeste la fiecare ciclu.
import { lidHex } from './profiles.js';

const MAX_ITEMS = 48; // limita firmware-ului (Diag::MAX_ITEMS)

// [pid, marime, rapid]
const OBD_WANT = [
  [0x0c, 'rpm', true],
  [0x11, 'tpsPct', true],
  [0x0e, 'adv', true],
  [0x14, 'lambdaV', true],
  [0x05, 'eng', false],
  [0x0f, 'iat', false],
  [0x42, 'batt', false],
  [0x0d, 'speed', false],
  [0x04, 'load', false],
  [0x06, 'lambdaCorr', false],
  [0x07, 'lamAdapt', false],
  [0x0b, 'map', false],
  [0x33, 'baro', false],
  [0x5c, 'oil', false],
  [0x1f, 'runtime', false],
];

function profileKeys(p) {
  const s = new Set();
  if (!p || !p.lids) return s;
  for (const L of Object.values(p.lids)) for (const f of L.fields || []) s.add(f.key);
  if (s.has('tps')) s.add('tpsPct');
  return s;
}

export function planPoll(model, { learn = false, watch = [], adc = false } = {}) {
  const p = model.profile;
  const fast = [];
  const slow = [];
  const ok = (id) => !model.lidUnsup.has(id);
  if (p && p.lids) {
    for (const id of Object.keys(p.lids).sort()) {
      if (!ok(id)) continue;
      const L = p.lids[id];
      if (learn || watch.includes(id)) fast.push(id);
      else if (!L.fields || !L.fields.length) slow.push(id);
      else (L.rate === 'slow' ? slow : fast).push(id);
    }
  }
  for (const id0 of watch) {
    const id = typeof id0 === 'number' ? lidHex(id0) : String(id0).toUpperCase();
    if (!fast.includes(id) && ok(id)) {
      fast.push(id);
      const i = slow.indexOf(id);
      if (i >= 0) slow.splice(i, 1);
    }
  }

  const O = [];
  const o = [];
  if (model.st.obd) {
    const have = profileKeys(p);
    const sup = model.ecu.obdsup;
    for (const [pid, key, isFast] of OBD_WANT) {
      if (have.has(key)) continue;
      if (model.obdUnsup.has(pid) || (sup && !sup.has(pid))) continue;
      (isFast ? O : o).push(pid);
    }
  }

  // limita firmware-ului: renuntam intai la cele rare
  let total = fast.length + slow.length + O.length + o.length;
  while (total > MAX_ITEMS && (o.length || slow.length)) {
    if (o.length) o.pop();
    else slow.pop();
    total--;
  }
  const hx = (x) => x.toString(16).toUpperCase().padStart(2, '0');
  const parts = ['POLL'];
  if (fast.length) parts.push(`L=${fast.join(',')}`);
  if (slow.length) parts.push(`l=${slow.join(',')}`);
  if (O.length) parts.push(`O=${O.map(hx).join(',')}`);
  if (o.length) parts.push(`o=${o.map(hx).join(',')}`);
  if (adc) parts.push('A=1');
  return { spec: parts.join(' '), fast, slow, O, o, empty: !fast.length && !slow.length && !O.length && !o.length };
}
