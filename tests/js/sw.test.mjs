// Aplicatia Piaggio MIU (docs/): lista offline a service worker-ului, referintele din index.html si manifest,
// importurile JS, paginile si independenta fata de alte aplicatii publicate pe acelasi domeniu
// (utilizator.github.io): cache, chei si baza de date cu prefixul propriu, pmiu.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../../docs/', import.meta.url));

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(relative(APP, p).split('\\').join('/'));
  }
  return out;
}

const swFiles = (src) =>
  JSON.parse(
    src
      .match(/const FILES = (\[[\s\S]*?\]);/)[1]
      .replace(/'/g, '"')
      .replace(/,\s*\]/, ']'),
  );

const TEXT = /\.(js|css|html|json|webmanifest)$/;

test('service worker: toate fisierele aplicatiei sunt in cache-ul offline', () => {
  const sw = readFileSync(join(APP, 'sw.js'), 'utf8');
  const list = swFiles(sw);
  const app = walk(APP).filter((f) => !f.startsWith('firmware/') && f !== 'sw.js' && !f.endsWith('.txt') && !f.endsWith('.md'));
  for (const f of app) assert.ok(list.includes(f), `lipseste din sw.js: ${f}`);
  for (const f of list) if (f !== './') assert.ok(existsSync(join(APP, f)), `inexistent: ${f}`);
  assert.equal(new Set(list).size, list.length, 'duplicate');
  // cache cu prefix propriu; la activare sterge doar versiunile vechi ale lui (nu cache-urile altor aplicatii)
  assert.match(sw, /const CACHE = `pmiu-\$\{BUILD\}`/);
  assert.match(sw, /k\.startsWith\('pmiu-'\) && k !== CACHE/);
  assert.match(sw, /clients\.claim\(\)/);
  assert.match(sw, /rel\.startsWith\('firmware\/'\)\) return/);
  // raspunde doar in scope-ul lui
  assert.match(sw, /if \(!url\.pathname\.startsWith\(scope\.pathname\)\) return;/);
});

test('independenta: chei, baza de date si texte proprii (fara urme din alte aplicatii)', () => {
  const store = readFileSync(join(APP, 'js/store.js'), 'utf8');
  assert.match(store, /const KEY = 'pmiu\.settings\.v1';/);
  assert.match(store, /const PROF_KEY = 'pmiu\.profiles\.v1';/);
  assert.match(store, /const DB = 'pmiu';/);
  for (const f of walk(APP).filter((x) => TEXT.test(x))) {
    const src = readFileSync(join(APP, f), 'utf8');
    assert.ok(!/Patrol|\bDDE\b|BMW|pdde/.test(src), `${f}: text din alta aplicatie`);
    // orice cheie localStorage folosita direct are prefixul pmiu.
    for (const m of src.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*'([^']+)'/g)) assert.ok(m[1].startsWith('pmiu.'), `${f}: cheie ${m[1]}`);
  }
});

test('index.html si manifest: referinte valide, chei proprii', () => {
  const html = readFileSync(join(APP, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="([^"#:]+)"/g)) assert.ok(existsSync(join(APP, m[1])), `index.html -> ${m[1]}`);
  assert.ok(html.includes("localStorage.getItem('pmiu.settings.v1')"), 'tema citita din setarile MIU');
  for (const id of ['side', 'nav', 'cta', 'view', 'tabbar', 'toasts', 'crumb', 'eyebrow', 'title', 'subtitle', 'veh-name', 'veh-engine', 'dev-name', 'rate-v']) assert.ok(html.includes(`id="${id}"`), `lipseste #${id}`);
  const man = JSON.parse(readFileSync(join(APP, 'manifest.webmanifest'), 'utf8'));
  for (const i of man.icons) assert.ok(existsSync(join(APP, i.src)), i.src);
  assert.ok(man.icons.some((i) => i.purpose === 'maskable'));
  // adrese relative: aplicatia merge in orice folder (ex. /piaggio-miu/) sau la radacina unui domeniu
  assert.equal(man.scope, './');
  assert.equal(man.start_url, './');
  assert.equal(man.id, './');
  const fw = JSON.parse(readFileSync(join(APP, 'firmware/manifest.json'), 'utf8'));
  assert.equal(fw.name, 'PiaggioMIU');
  assert.equal(fw.builds[0].chipFamily, 'ESP32');
  assert.equal(fw.builds[0].parts[0].offset, 0);
  assert.equal(fw.builds[0].parts[0].path, 'PiaggioMIU.merged.bin');
});

test('toate importurile JS exista si raman in aplicatie (fara pas de build)', () => {
  const js = walk(APP).filter((f) => f.endsWith('.js') && f !== 'sw.js');
  for (const f of js) {
    const src = readFileSync(join(APP, f), 'utf8');
    for (const m of src.matchAll(/^import [^'"]*['"](\.[^'"]+)['"]/gm)) {
      const target = join(APP, f, '..', m[1]);
      assert.ok(existsSync(target), `${f} -> ${m[1]}`);
      assert.ok(target.startsWith(APP), `${f} importa din afara aplicatiei: ${m[1]}`);
    }
  }
});

test('pagini: id-uri unice, fiecare cu mount()', async () => {
  // modulul de pagini importa DOM doar in mount(), deci se poate incarca in Node
  const { VIEWS } = await import(new URL('../../docs/js/views/index.js', import.meta.url));
  const ids = VIEWS.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const v of VIEWS) {
    assert.equal(typeof v.mount, 'function', v.id);
    assert.ok(v.label && v.icon && v.title, v.id);
  }
  for (const id of ['panou', 'live', 'grafice', 'erori', 'invatare', 'info', 'jurnal', 'laborator', 'firmware', 'ajutor', 'setari']) assert.ok(ids.includes(id), id);
});

test('linkurile interne #/pagina duc la pagini existente', async () => {
  const { VIEWS } = await import(new URL('../../docs/js/views/index.js', import.meta.url));
  const ids = new Set(VIEWS.map((v) => v.id));
  for (const f of walk(APP).filter((x) => x.startsWith('js/') && x.endsWith('.js'))) {
    const src = readFileSync(join(APP, f), 'utf8');
    for (const m of src.matchAll(/#\/([a-z]+)/g)) assert.ok(ids.has(m[1]), `${f}: #/${m[1]}`);
  }
});
