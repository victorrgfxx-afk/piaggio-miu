// Profiluri MIU: ce inseamna octetii din raspunsurile 21 xx (readDataByLocalIdentifier).
// Piaggio / Magneti Marelli nu publica harta identificatorilor MIU, deci:
//   - profilul "Simulator demo" descrie harta INVENTATA a simulatorului (firmware/PiaggioMIU/ecusim.cpp);
//   - pentru scuterul tau, aplicatia descopera singura identificatorii (scanare 21 01..FE) si tu
//     mapezi octetii cu asistentul din pagina Invatare (sau importi un profil facut de altcineva).
// Un camp: { key, off, len (1|2|4), le (little endian), signed, a, b } -> valoare = a * brut + b;
// sau { key, off, bit } pentru o stare binara (bitul `bit` din octetul `off`).

export const PROFILE_APP = 'piaggio-miu';

export const SIM_PROFILE = Object.freeze({
  id: 'sim',
  name: 'Simulator demo (MIU-SIM)',
  builtin: true,
  match: ['MIU-SIM'],
  note: 'Harta inventată a simulatorului din modul demo. Nu corespunde unui MIU real.',
  tps: { lo: 0, hi: 82 },
  lids: {
    '01': {
      rate: 'fast',
      fields: [
        { key: 'rpm', off: 0, len: 2, a: 1, b: 0 },
        { key: 'rpmIdleSp', off: 2, len: 2, a: 1, b: 0 },
        { key: 'eng', off: 4, len: 1, a: 1, b: -40 },
        { key: 'iat', off: 5, len: 1, a: 1, b: -40 },
        { key: 'batt', off: 6, len: 1, a: 0.1, b: 0 },
        { key: 'tps', off: 7, len: 1, a: 0.5, b: 0 },
        { key: 'inj', off: 8, len: 2, a: 0.004, b: 0 },
        { key: 'adv', off: 10, len: 1, a: 0.5, b: -20 },
        { key: 'lambdaV', off: 11, len: 1, a: 5, b: 0 },
        { key: 'lambdaCorr', off: 12, len: 1, a: 0.25, b: -32 },
        { key: 'stepper', off: 13, len: 1, a: 1, b: 0 },
        { key: 'baro', off: 14, len: 2, a: 1, b: 0 },
        { key: 'speed', off: 16, len: 1, a: 1, b: 0 },
        { key: 'fRun', off: 17, bit: 0 },
        { key: 'fClosed', off: 17, bit: 1 },
        { key: 'fLoop', off: 17, bit: 2 },
        { key: 'fCold', off: 17, bit: 3 },
        { key: 'fCut', off: 17, bit: 4 },
        { key: 'fFull', off: 17, bit: 5 },
      ],
    },
    '02': {
      rate: 'fast',
      fields: [
        { key: 'tpsV', off: 0, len: 2, a: 1, b: 0 },
        { key: 'engV', off: 2, len: 2, a: 1, b: 0 },
        { key: 'iatV', off: 4, len: 2, a: 1, b: 0 },
      ],
    },
    '03': {
      rate: 'slow',
      fields: [
        { key: 'lamAdapt', off: 0, len: 1, a: 0.25, b: -32 },
        { key: 'idleAdapt', off: 1, len: 1, a: 1, b: -128 },
        { key: 'hours', off: 2, len: 2, a: 0.1, b: 0 },
        { key: 'starts', off: 4, len: 2, a: 1, b: 0 },
      ],
    },
  },
});

export const BUILTIN = [SIM_PROFILE];

// Valoarea bruta (intreaga) a unui camp, sau null daca raspunsul e prea scurt.
export function fieldRaw(bytes, f) {
  if (f.bit !== undefined && f.bit !== null) {
    const x = bytes[f.off];
    return x === undefined ? null : (x >> f.bit) & 1;
  }
  const len = f.len || 1;
  if (f.off < 0 || f.off + len > bytes.length) return null;
  let v = 0;
  for (let i = 0; i < len; i++) v = v * 256 + bytes[f.off + (f.le ? len - 1 - i : i)];
  if (f.signed) {
    const span = 2 ** (8 * len);
    if (v >= span / 2) v -= span;
  }
  return v;
}

export function fieldValue(bytes, f) {
  const r = fieldRaw(bytes, f);
  if (r === null) return null;
  if (f.bit !== undefined && f.bit !== null) return r;
  const v = (f.a ?? 1) * r + (f.b ?? 0);
  return Number.isFinite(v) ? v : null;
}

// Toate valorile dintr-un raspuns 21 xx: [{key, v, f}]
export function decodeLid(profile, lid, bytes) {
  const L = profile && profile.lids && profile.lids[lid];
  if (!L) return [];
  const out = [];
  for (const f of L.fields || []) {
    const v = fieldValue(bytes, f);
    if (v !== null) out.push({ key: f.key, v, f });
  }
  return out;
}

export const isBit = (f) => f.bit !== undefined && f.bit !== null;

// Octetii acoperiti de campurile unui identificator: Map off -> camp
export function coverage(profile, lid) {
  const m = new Map();
  const L = profile && profile.lids && profile.lids[lid];
  if (!L) return m;
  for (const f of L.fields || []) {
    if (isBit(f)) {
      if (!m.has(f.off)) m.set(f.off, f);
    } else for (let i = 0; i < (f.len || 1); i++) m.set(f.off + i, f);
  }
  return m;
}

const HEX2 = /^[0-9A-F]{2}$/;

// Verifica si normalizeaza un profil (import din fisier). Intoarce {ok, errors, profile}.
export function validateProfile(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return { ok: false, errors: ['nu e un obiect'], profile: null };
  const out = {
    id: String(p.id || `u${Date.now().toString(36)}`).slice(0, 40),
    name: String(p.name || 'Profil MIU').slice(0, 80),
    match: Array.isArray(p.match) ? p.match.map((s) => String(s).slice(0, 60)).filter(Boolean).slice(0, 8) : [],
    note: String(p.note || '').slice(0, 600),
    lids: {},
  };
  if (p.tps && Number.isFinite(+p.tps.lo) && Number.isFinite(+p.tps.hi) && +p.tps.hi !== +p.tps.lo) out.tps = { lo: +p.tps.lo, hi: +p.tps.hi };
  const lids = p.lids && typeof p.lids === 'object' ? p.lids : {};
  for (const [k0, L] of Object.entries(lids)) {
    const k = String(k0).toUpperCase().padStart(2, '0');
    if (!HEX2.test(k) || k === '00' || k === 'FF') {
      errors.push(`identificator invalid: ${k0}`);
      continue;
    }
    const fields = [];
    for (const f of (L && L.fields) || []) {
      const off = +f.off;
      if (!Number.isInteger(off) || off < 0 || off > 250 || typeof f.key !== 'string' || !/^[A-Za-z][\w-]{0,30}$/.test(f.key)) {
        errors.push(`${k}: câmp invalid ${JSON.stringify(f).slice(0, 60)}`);
        continue;
      }
      if (f.bit !== undefined && f.bit !== null) {
        const bit = +f.bit;
        if (!Number.isInteger(bit) || bit < 0 || bit > 7) {
          errors.push(`${k}: bit invalid la ${f.key}`);
          continue;
        }
        fields.push({ key: f.key, off, bit });
        continue;
      }
      const len = +(f.len || 1);
      const a = f.a === undefined ? 1 : +f.a;
      const b = f.b === undefined ? 0 : +f.b;
      if (![1, 2, 4].includes(len) || !Number.isFinite(a) || !Number.isFinite(b) || a === 0) {
        errors.push(`${k}: scală/lungime invalidă la ${f.key}`);
        continue;
      }
      const g = { key: f.key, off, len, a, b };
      if (f.le) g.le = true;
      if (f.signed) g.signed = true;
      if (f.dec !== undefined && Number.isInteger(+f.dec)) g.dec = Math.max(0, Math.min(4, +f.dec));
      fields.push(g);
    }
    out.lids[k] = { rate: L && L.rate === 'slow' ? 'slow' : 'fast', fields };
    if (L && Number.isInteger(+L.size) && +L.size > 0) out.lids[k].size = +L.size;
  }
  return { ok: errors.length === 0, errors, profile: out };
}

// Textul de identificare al ECU-ului (raspunsurile 1A xx, ASCII) se potriveste cu profilul?
export function matches(profile, identText) {
  if (!profile || !identText || !profile.match || !profile.match.length) return false;
  const t = identText.toUpperCase();
  return profile.match.some((s) => s && t.includes(String(s).toUpperCase()));
}

export function findProfile(profiles, identText) {
  return profiles.find((p) => matches(p, identText)) || null;
}

// Profil nou (gol) pentru un ECU necunoscut: identificatorii gasiti la scanare, fara campuri.
export function autoProfile(identText, found) {
  const ids = [...found.keys()].sort();
  const lids = {};
  ids.forEach((id) => {
    const f = found.get(id);
    lids[id] = { rate: 'fast', fields: [], size: f && f.n ? f.n : undefined };
  });
  const label = (identText || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const words = label.split(' ').filter((w) => w.length >= 4);
  return {
    id: `u${Date.now().toString(36)}`,
    name: label ? `MIU ${label}` : 'MIU necunoscut',
    match: words.length ? [words.sort((a, b) => b.length - a.length)[0]] : [],
    note: 'Creat automat la prima conectare: identificatorii găsiți la scanare. Mapează octeții în pagina Învățare.',
    lids,
  };
}

export function exportProfile(p) {
  const { builtin, ...rest } = p;
  return { app: PROFILE_APP, kind: 'profile', v: 1, at: new Date().toISOString(), profile: rest };
}

export function importProfile(obj) {
  const p = obj && obj.app === PROFILE_APP && obj.kind === 'profile' ? obj.profile : obj;
  return validateProfile(p);
}

export const lidHex = (n) => n.toString(16).toUpperCase().padStart(2, '0');

// Copie a profilului cu campul `field` pus in identificatorul `lid`: o marime se mapeaza o singura
// data (campul vechi cu aceeasi cheie dispare) si campurile care se suprapun peste aceiasi octeti
// sunt inlocuite (bitii pot sta peste un octet mapat).
export function setField(p, lid, field) {
  const q = structuredClone(p);
  delete q.builtin;
  q.lids = q.lids || {};
  const id = String(lid).toUpperCase().padStart(2, '0');
  for (const L of Object.values(q.lids)) L.fields = (L.fields || []).filter((f) => f.key !== field.key);
  const L = q.lids[id] || (q.lids[id] = { rate: 'fast', fields: [] });
  const g = { key: field.key, off: field.off };
  if (isBit(field)) {
    g.bit = field.bit;
    L.fields = L.fields.filter((f) => !(isBit(f) && f.off === g.off && f.bit === g.bit));
  } else {
    g.len = field.len || 1;
    g.a = field.a ?? 1;
    g.b = field.b ?? 0;
    if (field.le) g.le = true;
    if (field.signed) g.signed = true;
    if (field.dec !== undefined) g.dec = field.dec;
    const lo = g.off;
    const hi = g.off + g.len;
    L.fields = L.fields.filter((f) => isBit(f) || f.off + (f.len || 1) <= lo || f.off >= hi);
  }
  L.fields.push(g);
  L.fields.sort((a, b) => a.off - b.off || (a.bit ?? -1) - (b.bit ?? -1));
  return q;
}

export function removeField(p, lid, key) {
  const q = structuredClone(p);
  delete q.builtin;
  const L = q.lids && q.lids[lid];
  if (L) L.fields = (L.fields || []).filter((f) => f.key !== key);
  return q;
}
