// Ruleaza aplicatia Piaggio MIU "fara browser": nucleul firmware-ului (WebAssembly, cu simulatorul MIU)
// + modelul + sesiunea (identificare, profil, descoperire, citire), exact ca in pagina, pe un ceas
// virtual (rapid si determinist). Comenzile se executa intre doua treceri prin bucla, ca pe ESP32.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadDemoCore } from '../../docs/js/demo-core.js';
import { Model } from '../../docs/js/model.js';
import { Session } from '../../docs/js/session.js';
import { DEFAULTS, ProfileStore } from '../../docs/js/store.js';

const WASM = fileURLToPath(new URL('../../docs/wasm/piaggio_miu.wasm', import.meta.url));

export function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}

export async function startMiu({ settings = {}, storage = memStorage(), connect = true } = {}) {
  let t = 1000;
  const core = await loadDemoCore(readFileSync(WASM), { now: () => t });
  const st = { ...structuredClone(DEFAULTS), ...settings };
  const model = new Model({ settings: st, now: () => t });
  const profiles = new ProfileStore(storage);
  const timers = [];
  let tid = 0;
  const schedule = (fn, ms) => {
    const id = ++tid;
    timers.push({ at: t + ms, fn, id });
    return id;
  };
  const cancel = (id) => {
    const i = timers.findIndex((x) => x.id === id);
    if (i >= 0) timers.splice(i, 1);
  };
  const lines = [];
  const sent = [];
  const pending = [];
  const feed = (ls) => {
    for (const l of ls) {
      lines.push(l);
      model.handle(l);
    }
  };
  const session = new Session({ model, profiles, settings: st, send: (cmd) => (pending.push(cmd), sent.push(cmd)), schedule, cancel });
  const step = () => {
    while (pending.length) feed(core.command(pending.shift()));
    feed(core.service());
    for (const x of timers.filter((y) => y.at <= t)) {
      cancel(x.id);
      x.fn();
    }
  };
  const run = (ms, onStep) => {
    const end = t + ms;
    while (t < end) {
      step();
      if (onStep && onStep(t) === true) break;
      t += Math.max(2, core.ahead());
    }
  };
  const until = (cond, maxMs = 30000) => {
    const end = t + maxMs;
    while (t < end) {
      step();
      if (cond()) return true;
      t += Math.max(2, core.ahead());
    }
    return false;
  };
  const send = (cmd) => session.send(cmd);
  if (connect) {
    session.hello(true);
    run(200);
  }
  return { core, model, session, profiles, settings: st, storage, lines, sent, send, run, until, schedule, cancel, now: () => t };
}
