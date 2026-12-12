// Invatarea hartii MIU prin experimente: aplicatia inregistreaza raspunsurile 21 xx in faze cunoscute
// (clapeta inchisa / deschisa, ralanti / turat, motor oprit / pornit, incalzire) si cauta octetii care
// se schimba cum ar trebui sa se schimbe marimea cautata. Rezultatul e o lista de candidati ordonata;
// utilizatorul confirma (cu valoarea live in fata) si campul se salveaza in profil. Fara DOM (teste Node).
import { fieldRaw } from './profiles.js';

// ------------------------------------------------------------------ inregistrare pe faze
export class PhaseCapture {
  constructor(model) {
    this.model = model;
    this.cur = null;
    this.off = model.on('lid', (id, bytes, at) => {
      if (!this.cur) return;
      let a = this.cur.samples.get(id);
      if (!a) this.cur.samples.set(id, (a = []));
      a.push({ at, b: bytes });
    });
  }
  start(name) {
    this.cur = { name, t0: this.model.now(), t1: null, samples: new Map() };
    return this.cur;
  }
  stop() {
    const c = this.cur;
    if (c) c.t1 = this.model.now();
    this.cur = null;
    return c;
  }
  count() {
    if (!this.cur) return 0;
    let n = 0;
    for (const a of this.cur.samples.values()) n += a.length;
    return n;
  }
  minPerLid() {
    if (!this.cur || !this.cur.samples.size) return 0;
    return Math.min(...[...this.cur.samples.values()].map((a) => a.length));
  }
  destroy() {
    this.off();
    this.cur = null;
  }
}

// ------------------------------------------------------------------ statistici
export function stats(vals) {
  const n = vals.length;
  if (!n) return null;
  let s = 0;
  let mn = Infinity;
  let mx = -Infinity;
  for (const v of vals) {
    s += v;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const mean = s / n;
  let q = 0;
  for (const v of vals) q += (v - mean) ** 2;
  return { n, mean, sd: n > 1 ? Math.sqrt(q / (n - 1)) : 0, min: mn, max: mx };
}

function fieldVals(samples, f) {
  const out = [];
  for (const s of samples) {
    const v = fieldRaw(s.b, f);
    if (v !== null) out.push(v);
  }
  return out;
}

export function capStats(cap, lid, f) {
  const s = cap && cap.samples.get(lid);
  return s ? stats(fieldVals(s, f)) : null;
}

function lidSize(samples) {
  return samples.length ? Math.min(...samples.map((s) => s.b.length)) : 0;
}

// Comparatie intre doua faze, octet cu octet.
function byteMap(sa, sb) {
  const size = Math.min(lidSize(sa), lidSize(sb));
  const out = [];
  for (let off = 0; off < size; off++) {
    const a = stats(fieldVals(sa, { off, len: 1 }));
    const b = stats(fieldVals(sb, { off, len: 1 }));
    const d = b.mean - a.mean;
    const noise = a.sd + b.sd;
    out.push({ off, a, b, d, changed: Math.abs(d) >= Math.max(1.5, 3 * noise), active: Math.abs(d) >= 1 || noise >= 0.7 });
  }
  return out;
}

// Candidati: campuri de 1 octet care s-au schimbat intre faze si campuri de 2 octeti (big endian, ca in
// KWP2000) al caror octet superior s-a schimbat si al caror octet inferior e "activ" (s-a schimbat sau
// zgomoteaza ca un octet de rang mic). z = efectul raportat la zgomotul din interiorul fazelor.
export function contrast(A, B, { minN = 2 } = {}) {
  const out = [];
  if (!A || !B) return out;
  for (const [lid, sa] of A.samples) {
    const sb = B.samples.get(lid);
    if (!sb || sa.length < minN || sb.length < minN) continue;
    const bm = byteMap(sa, sb);
    for (const x of bm) {
      if (!x.changed) continue;
      out.push({ lid, f: { off: x.off, len: 1 }, a: x.a, b: x.b, d: x.d, z: Math.abs(x.d) / (x.a.sd + x.b.sd + 1) });
    }
    for (let off = 0; off + 1 < bm.length; off++) {
      if (!bm[off].changed || !bm[off + 1].active) continue;
      const f = { off, len: 2 };
      const a = stats(fieldVals(sa, f));
      const b = stats(fieldVals(sb, f));
      const d = b.mean - a.mean;
      out.push({ lid, f, a, b, d, z: Math.abs(d) / (a.sd + b.sd + 1) });
    }
  }
  return out;
}

const fkey = (c) => `${c.lid}:${c.f.off}:${c.f.len}`;

// Un octet care face parte dintr-un candidat de 2 octeti mai bun (acelasi identificator) e doar o
// bucata din acelasi camp: il scoatem din lista. Lista trebuie sa fie deja ordonata dupa scor.
function dropParts(list) {
  const wide = [];
  return list.filter((c) => {
    if (c.f.len === 1 && wide.some((w) => w.lid === c.lid && (c.f.off === w.f.off || c.f.off === w.f.off + 1))) return false;
    if (c.f.len === 2) wide.push(c);
    return true;
  });
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((c) => {
    const k = fkey(c);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const NICE = [1, 0.5, 0.25, 0.2, 0.125, 0.1, 0.0625, 0.05, 0.04, 0.025, 0.02, 0.01, 0.005, 0.002, 0.001, 2, 4, 5, 8, 10, 20, 25, 40, 50, 100];

// Cat de "rotunda" e o scala (1 = exact o scala uzuala, scade cu distanta relativa).
export function niceness(a) {
  if (!(a > 0)) return 0;
  let best = Infinity;
  for (const n of NICE) best = Math.min(best, Math.abs(Math.log(a / n)));
  return best < Math.log(1.08) ? 1 : best < Math.log(1.3) ? 0.5 : 0.2;
}

// ------------------------------------------------------------------ clapeta
// A = clapeta inchisa, B = deschisa complet (motor oprit, contact pus). Orice camp care urmareste
// clapeta e bun; preferam rezolutia cea mai mare. Rezultat: camp 'tpsPct' (0 % -> 100 %).
export function tpsCandidates(A, B) {
  const list = contrast(A, B)
    .filter((c) => c.z >= 3)
    .map((c) => {
      const a = 100 / c.d;
      return { ...c, score: c.z, field: { key: 'tpsPct', off: c.f.off, len: c.f.len, a: round(a, 6), b: round(-c.a.mean * a, 4) }, lo: c.a.mean, hi: c.b.mean };
    })
    .sort((x, y) => y.score - x.score);
  return dropParts(dedupe(list));
}

// ------------------------------------------------------------------ turatie
const RPM_K = [
  [1, 2, 1],
  [0.25, 2, 0.85],
  [0.5, 2, 0.8],
  [0.125, 2, 0.6],
  [2, 2, 0.45],
  [4, 2, 0.35],
  [8, 2, 0.25],
  [40, 1, 0.5],
  [50, 1, 0.5],
  [25, 1, 0.4],
  [30, 1, 0.4],
  [20, 1, 0.35],
  [100, 1, 0.3],
];

// idle = ralanti, rev = turat constant (~3000-4000 rot/min), off = (optional) motor oprit.
export function rpmCandidates(idle, rev, off = null) {
  const out = [];
  for (const c of contrast(idle, rev)) {
    if (c.d <= 0 || c.z < 3) continue;
    let best = null;
    for (const [k, len, prior] of RPM_K) {
      if (len !== c.f.len) continue;
      const i = c.a.mean * k;
      const r = c.b.mean * k;
      if (i < 800 || i > 2800 || r < Math.max(1800, i * 1.25) || r > 13000) continue;
      let s = (Math.min(c.z, 50) / 50) * prior * (1 / (1 + Math.abs(Math.log(i / 1700))));
      if (off) {
        const o = capStats(off, c.lid, c.f);
        if (o) s *= o.mean * k < 250 ? 1.5 : 0.3;
      }
      if (!best || s > best.score) best = { ...c, k, score: s, idleRpm: i, revRpm: r };
    }
    if (best) out.push({ ...best, field: { key: 'rpm', off: best.f.off, len: best.f.len, a: best.k, b: 0 } });
  }
  return dropParts(dedupe(out.sort((x, y) => y.score - x.score)));
}

// ------------------------------------------------------------------ baterie
const BATT_K = [
  [0.1, 1],
  [0.0625, 0.9],
  [0.05, 0.8],
  [0.08, 0.7],
  [0.001, 0.9],
  [0.01, 0.7],
  [0.02, 0.5],
  [0.025, 0.5],
  [0.002, 0.5],
];

// off = contact pus, motor oprit; run = motor pornit (~2500-3500 rot/min, alternatorul incarca).
// v1 / v2 = tensiunile masurate cu multimetrul la borne (optional): calibrare in doua puncte.
export function battCandidates(off, run, { v1 = null, v2 = null } = {}) {
  const out = [];
  const meas = Number.isFinite(v1) && Number.isFinite(v2) && v2 - v1 > 0.2;
  for (const c of contrast(off, run)) {
    if (c.d <= 0 || c.z < 3) continue;
    if (meas) {
      const a = (v2 - v1) / c.d;
      const b = v1 - a * c.a.mean;
      const s = (Math.min(c.z, 50) / 50) * niceness(a) * (Math.abs(b) < 1.5 ? 1 : 0.25);
      out.push({ ...c, score: s, field: { key: 'batt', off: c.f.off, len: c.f.len, a: round(a, 6), b: round(b, 3) }, vOff: v1, vRun: v2 });
      continue;
    }
    let best = null;
    for (const [k, prior] of BATT_K) {
      const vo = c.a.mean * k;
      const vr = c.b.mean * k;
      if (vo < 11.2 || vo > 13.3 || vr < 12.9 || vr > 15.3 || vr - vo < 0.3 || vr - vo > 3.2) continue;
      const s = (Math.min(c.z, 50) / 50) * prior;
      if (!best || s > best.score) best = { ...c, score: s, field: { key: 'batt', off: c.f.off, len: c.f.len, a: k, b: 0 }, vOff: vo, vRun: vr };
    }
    if (best) out.push(best);
  }
  return dropParts(dedupe(out.sort((x, y) => y.score - x.score)));
}

// ------------------------------------------------------------------ temperaturi
// Codari uzuale ale temperaturilor in calculatoarele de injectie.
const TEMP_ENC = [
  { a: 1, b: -40, len: 1, prior: 1 },
  { a: 1, b: -50, len: 1, prior: 0.7 },
  { a: 1, b: -30, len: 1, prior: 0.5 },
  { a: 0.75, b: -48, len: 1, prior: 0.6 },
  { a: 1, b: 0, len: 1, prior: 0.5 },
  { a: 0.1, b: -273.1, len: 2, prior: 0.8 },
  { a: 0.1, b: -40, len: 2, prior: 0.6 },
  { a: 0.1, b: 0, len: 2, prior: 0.7 },
  { a: 1, b: -273, len: 2, prior: 0.5 },
];

function segMeans(samples, f) {
  const v = fieldVals(samples, f);
  if (v.length < 9) return null;
  const k = Math.max(3, Math.floor(v.length * 0.15));
  const m = (arr) => arr.reduce((s, x) => s + x, 0) / arr.length;
  const third = Math.floor(v.length / 3);
  let flat = true;
  for (const x of v) if (x !== v[0]) flat = false;
  return { start: m(v.slice(0, k)), end: m(v.slice(-k)), t1: m(v.slice(0, third)), t2: m(v.slice(third, 2 * third)), t3: m(v.slice(2 * third)), n: v.length, flat };
}

// trend = o inregistrare lunga cu motorul pornit de la rece (cateva minute); t0 = temperatura
// mediului (motorul rece are temperatura mediului). Intoarce {eng: [...], iat: [...]}.
export function tempCandidates(trend, { t0 = null } = {}) {
  const eng = [];
  const iat = [];
  if (!trend) return { eng, iat };
  for (const [lid, samples] of trend.samples) {
    const size = lidSize(samples);
    for (let off = 0; off < size; off++) {
      for (const len of [1, 2]) {
        if (off + len > size) continue;
        const f = { off, len };
        const s = segMeans(samples, f);
        if (!s) continue;
        for (const e of TEMP_ENC) {
          if (e.len !== len) continue;
          const ts = e.a * s.start + e.b;
          const te = e.a * s.end + e.b;
          if (ts < -30 || ts > 60 || te > 150) continue;
          const near = t0 === null || !Number.isFinite(t0) ? 1 : Math.abs(ts - t0) <= 6 ? 1 - Math.abs(ts - t0) / 12 : 0;
          if (!near) continue;
          const rise = te - ts;
          const mono = s.t1 <= s.t2 && s.t2 <= s.t3;
          const field = { key: 'eng', off, len, a: e.a, b: e.b };
          if (rise >= 8 && mono) eng.push({ lid, f, field, start: ts, end: te, rise, score: e.prior * near * Math.min(1, rise / 30) });
          else if (Math.abs(rise) < 8 && (t0 === null || Math.abs(ts - t0) <= 5)) {
            // aerul din cutia filtrului se incalzeste putin cat motorul sta la ralanti; un octet care nu
            // se misca deloc e mai probabil o constanta decat un senzor
            const act = s.flat ? 0.5 : rise >= 0.5 ? 1.25 : 1;
            iat.push({ lid, f, field: { ...field, key: 'iat' }, start: ts, end: te, rise, score: e.prior * near * 0.5 * act });
          }
        }
      }
    }
  }
  const best = (arr) => {
    const m = new Map();
    for (const c of arr) {
      const k = `${c.lid}:${c.f.off}:${c.f.len}`;
      if (!m.has(k) || m.get(k).score < c.score) m.set(k, c);
    }
    return [...m.values()].sort((x, y) => y.score - x.score);
  };
  const E = best(eng);
  // aerul de admisie foloseste de regula aceeasi codare ca motorul
  const enc = E[0] ? `${E[0].field.a}/${E[0].field.b}` : null;
  const I = best(iat)
    .filter((c) => !E[0] || !(c.lid === E[0].lid && Math.abs(c.f.off - E[0].f.off) < E[0].f.len))
    .map((c) => (enc && `${c.field.a}/${c.field.b}` === enc ? { ...c, score: c.score * 1.6 } : c))
    .sort((x, y) => y.score - x.score);
  return { eng: E, iat: I };
}

export function round(v, d = 4) {
  const k = 10 ** d;
  return Math.round(v * k) / k;
}

// Descriere scurta a unui camp: "21 01 · octeții 2–3"
export function fieldLabel(lid, f) {
  const len = f.len || 1;
  if (f.bit !== undefined && f.bit !== null) return `21 ${lid} · octet ${f.off}, bit ${f.bit}`;
  return len === 1 ? `21 ${lid} · octet ${f.off}` : `21 ${lid} · octeții ${f.off}–${f.off + len - 1}${f.le ? ' (LE)' : ''}`;
}
