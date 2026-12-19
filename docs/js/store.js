// Setari si profiluri MIU (localStorage), inregistrari (IndexedDB). Cheile si baza de date au prefixul
// propriu (pmiu), pentru ca alte aplicatii publicate pe acelasi domeniu (utilizator.github.io) le vad.
import { ADC_DEFAULTS, VBAT_DEFAULTS } from './sensors.js';
import { BUILTIN, validateProfile } from './profiles.js';

const KEY = 'pmiu.settings.v1';
const PROF_KEY = 'pmiu.profiles.v1';

export const DEFAULTS = {
  theme: 'light',
  board: 'nano', // placa interfetei: 'nano' (Arduino Nano ESP32) sau 'devkit' (ESP32 DevKit); HELLO o confirma
  adc: { ...ADC_DEFAULTS },
  vbat: { ...VBAT_DEFAULTS }, // divizorul pentru tensiunea bateriei (A1 pe Nano, GPIO35 pe DevKit), optional
  profileId: 'auto', // 'auto' = dupa identificarea ECU-ului
  lastProfileId: null,
  autoPoll: true,
  autoDtc: true,
  autoScan: true, // ECU necunoscut: cauta singur identificatorii 21 xx la prima conectare
  wake: true,
  redline: 8500,
  paint: 'menta', // culoarea bordului (caroseria din spatele ceasului)
  speedMax: 140, // capatul scalei vitezometrului, km/h
  tempWarn: null, // °C: martorul de temperatura se aprinde si peste acest prag (din manualul modelului)
  gps: false, // viteza din GPS-ul telefonului (doar daca MIU nu o da)
  charts: ['rpm', 'tps', 'inj', 'lambda', 'temps', 'adv'],
  pins: [],
  vehicle: { name: 'Piaggio', engine: 'Magneti Marelli MIU' },
  expert: false,
  csvSep: ',',
  recRate: 5,
  lastLink: null,
};

function ls() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSettings() {
  const s = ls();
  let v = {};
  try {
    v = JSON.parse((s && s.getItem(KEY)) || '{}') || {};
  } catch {
    v = {};
  }
  return {
    ...structuredClone(DEFAULTS),
    ...v,
    adc: { ...DEFAULTS.adc, ...(v.adc || {}) },
    vbat: { ...DEFAULTS.vbat, ...(v.vbat || {}) },
    vehicle: { ...DEFAULTS.vehicle, ...(v.vehicle || {}) },
    pins: Array.isArray(v.pins) ? v.pins : [],
  };
}

export function saveSettings(obj) {
  const s = ls();
  if (s) s.setItem(KEY, JSON.stringify(obj));
}

// Profilurile utilizatorului (cele incorporate nu se salveaza si nu se pot sterge).
export class ProfileStore {
  constructor(storage = ls()) {
    this.s = storage;
    this.user = [];
    try {
      const raw = JSON.parse((this.s && this.s.getItem(PROF_KEY)) || '[]');
      if (Array.isArray(raw)) for (const p of raw) {
        const v = validateProfile(p);
        if (v.profile) this.user.push(v.profile);
      }
    } catch {
      this.user = [];
    }
  }
  all() {
    return [...this.user, ...BUILTIN];
  }
  get(id) {
    return this.all().find((p) => p.id === id) || null;
  }
  save(p) {
    if (p.builtin) throw new Error('profilul încorporat nu se modifică — salvează o copie');
    const i = this.user.findIndex((x) => x.id === p.id);
    if (i >= 0) this.user[i] = p;
    else this.user.unshift(p);
    this._persist();
    return p;
  }
  remove(id) {
    this.user = this.user.filter((p) => p.id !== id);
    this._persist();
  }
  // Copie modificabila (ex. a profilului incorporat).
  copyOf(p, name) {
    const c = structuredClone({ ...p, builtin: undefined });
    delete c.builtin;
    c.id = `u${Date.now().toString(36)}`;
    c.name = name || `${p.name} (copie)`;
    return c;
  }
  _persist() {
    if (this.s) this.s.setItem(PROF_KEY, JSON.stringify(this.user));
  }
}

// ------------------------------------------------------------------ IndexedDB
const DB = 'pmiu';
let dbp = null;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponibil'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('chunks')) {
        const c = d.createObjectStore('chunks', { keyPath: ['sid', 'i'] });
        c.createIndex('sid', 'sid');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

function tx(stores, mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(stores, mode);
        let out;
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
        out = fn(t);
      }),
  );
}

const req = (r) => new Promise((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));

export const idb = {
  putSession: (meta) => tx(['sessions'], 'readwrite', (t) => t.objectStore('sessions').put(meta)),
  putChunk: (sid, i, rows) => tx(['chunks'], 'readwrite', (t) => t.objectStore('chunks').put({ sid, i, rows })),
  async sessions() {
    const d = await db();
    const all = await req(d.transaction('sessions').objectStore('sessions').getAll());
    return all.sort((a, b) => b.start - a.start);
  },
  async rows(sid) {
    const d = await db();
    const chunks = await req(d.transaction('chunks').objectStore('chunks').index('sid').getAll(sid));
    chunks.sort((a, b) => a.i - b.i);
    return chunks.flatMap((c) => c.rows);
  },
  async remove(sid) {
    const d = await db();
    const keys = await req(d.transaction('chunks').objectStore('chunks').index('sid').getAllKeys(sid));
    await tx(['sessions', 'chunks'], 'readwrite', (t) => {
      t.objectStore('sessions').delete(sid);
      for (const k of keys) t.objectStore('chunks').delete(k);
    });
  },
};
