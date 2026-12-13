// Ajutoare DOM: creare elemente, toast-uri, ferestre modale, confirmari.
import { icon } from './icons.js';
import { esc } from './util.js';

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function setText(el, txt) {
  if (el && el.textContent !== txt) el.textContent = txt;
}

export function toast(msg, kind = '', ms = 4200) {
  const host = $('#toasts');
  if (!host) return;
  const t = h(`<div class="toast ${kind}" role="status">${icon(kind === 'bad' ? 'alert' : kind === 'warn' ? 'alert' : 'check', 16)}<div>${esc(msg)}</div></div>`);
  host.appendChild(t);
  while (host.children.length > 4) host.firstElementChild.remove();
  setTimeout(() => t.remove(), ms);
}

let openModal = null;

export function closeModal() {
  if (openModal) {
    openModal.scrim.remove();
    openModal.box.remove();
    document.removeEventListener('keydown', openModal.key);
    const r = openModal.resolve;
    openModal = null;
    if (r) r(null);
  }
}

// body: HTML; actions: [{label, value, kind}] ; intoarce valoarea butonului apasat (sau null)
export function modal({ title, body = '', actions = [{ label: 'Închide', value: null }], wide = false, onMount = null }) {
  closeModal();
  return new Promise((resolve) => {
    const scrim = h('<div class="scrim"></div>');
    const box = h(`<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'style="width:min(760px,calc(100vw - 28px))"' : ''}>
      <div class="card-h"><h2>${esc(title)}</h2><button class="icon-btn" data-x aria-label="Închide">${icon('x', 18)}</button></div>
      <div class="modal-body">${body}</div>
      ${actions.length ? `<div class="btns">${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
    </div>`);
    const key = (e) => {
      if (e.key === 'Escape') closeModal();
    };
    openModal = { scrim, box, key, resolve };
    document.body.append(scrim, box);
    document.addEventListener('keydown', key);
    scrim.addEventListener('click', closeModal);
    box.querySelector('[data-x]').addEventListener('click', closeModal);
    box.querySelectorAll('[data-i]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = actions[+b.dataset.i];
        if (a.validate && !a.validate(box)) return;
        const v = typeof a.value === 'function' ? a.value(box) : a.value;
        openModal.resolve = null;
        closeModal();
        resolve(v);
      }),
    );
    if (onMount) onMount(box);
    const first = box.querySelector('input, select, textarea, .btn.dark');
    if (first) setTimeout(() => first.focus(), 30);
  });
}

export function confirmBox(title, text, okLabel = 'Confirm', danger = false) {
  return modal({
    title,
    body: `<p>${text}</p>`,
    actions: [
      { label: 'Renunță', value: false },
      { label: okLabel, value: true, kind: danger ? 'danger dark' : 'dark' },
    ],
  }).then((v) => v === true);
}

export function srcChip(label) {
  if (!label) return '';
  const cls = { MIU: 'miu', OBD: 'obd', ADC: 'adc', ESP32: 'adc', calc: 'calc' }[label] || '';
  return `<span class="src ${cls}">${label === 'calc' ? 'calc.' : label}</span>`;
}
