// Inregistrare sesiuni (marimi fizice + raspunsurile brute 21 xx, in hex) in IndexedDB si export CSV.
// Raspunsurile brute permit refacerea oricarei marimi mai tarziu, cu un profil MIU imbunatatit.
import { METRICS, METRIC_KEYS } from './metrics.js';
import { idb } from './store.js';
import { Emitter, bytesToHex } from './util.js';

export class Recorder extends Emitter {
  constructor(model) {
    super();
    this.model = model;
    this.active = null;
    this.timer = null;
  }

  async start(rateHz = 5, note = '') {
    if (this.active) return this.active;
    const m = this.model;
    const lidIds = [...new Set([...m.lids.keys(), ...Object.keys((m.profile && m.profile.lids) || {})])].sort();
    const cols = ['t_ms', ...METRIC_KEYS, ...lidIds.map((id) => `raw_21_${id}`)];
    const meta = {
      id: `s${Date.now()}`,
      start: Date.now(),
      end: null,
      rows: 0,
      cols,
      note,
      link: m.st.link,
      ident: m.ecu.text,
      profile: m.profile ? m.profile.name : '',
    };
    this.active = { meta, buf: [], chunk: 0, lidIds, t0: performance.now(), last: 0 };
    await idb.putSession(meta);
    const period = Math.max(50, 1000 / rateHz);
    this.timer = setInterval(() => this._sample(), period);
    this.emit('state', true);
    return meta;
  }

  _sample() {
    const a = this.active;
    if (!a) return;
    const m = this.model;
    // nu scriem randuri identice cand nu mai vin date
    if (m.lines === a.last) return;
    a.last = m.lines;
    const row = [Math.round(performance.now() - a.t0)];
    for (const k of METRIC_KEYS) {
      const st = m.metric(k);
      row.push(st && !st.stale && st.v !== null ? +st.v.toFixed(METRICS[k].dec + 1) : null);
    }
    for (const id of a.lidIds) {
      const e = m.lids.get(id);
      row.push(e && m.lidStatus(id) === 'live' ? bytesToHex(e.bytes, '') : null);
    }
    a.buf.push(row);
    a.meta.rows++;
    if (a.buf.length >= 100) this._flush();
  }

  _flush() {
    const a = this.active;
    if (!a || !a.buf.length) return Promise.resolve();
    const rows = a.buf;
    a.buf = [];
    const i = a.chunk++;
    return Promise.all([idb.putChunk(a.meta.id, i, rows), idb.putSession({ ...a.meta })]).catch((e) => this.emit('error', e));
  }

  async stop() {
    const a = this.active;
    if (!a) return null;
    clearInterval(this.timer);
    a.meta.end = Date.now();
    await this._flush();
    await idb.putSession({ ...a.meta });
    this.active = null;
    this.emit('state', false);
    return a.meta;
  }

  elapsed() {
    return this.active ? Date.now() - this.active.meta.start : 0;
  }
}

export function toCsv(meta, rows, sep = ',') {
  const dec = sep === ';' ? ',' : '.';
  const head = meta.cols.map((c) => {
    if (c === 't_ms') return 't_ms';
    const m = METRICS[c];
    return m ? `${c} [${m.unit}]` : c;
  });
  const lines = [head.join(sep)];
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return dec === ',' ? String(v).replace('.', ',') : String(v);
    return String(v);
  };
  for (const r of rows) lines.push(r.map(cell).join(sep));
  return lines.join('\r\n');
}

export function download(name, text, type = 'text/csv') {
  const blob = new Blob(['﻿' + text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
