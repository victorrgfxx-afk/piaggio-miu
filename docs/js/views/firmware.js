import { BOARDS, BOARD_IDS, board, setBoard } from '../board.js';
import { icon } from '../icons.js';
import { esc } from '../util.js';
import { APP_VERSION } from '../version.js';

const EWT = 'https://unpkg.com/esp-web-tools@10/dist/web/install-button.js?module';
// Versiunile cu care firmware-ul e compilat la fiecare modificare (GitHub Actions, .github/workflows/ci.yml).
const CORE = '3.2.0';
const NIMBLE = '2.6.0';

const pinsLine = (b) =>
  `Pinii pe ${esc(b.name)}: linia K RX = <b>${esc(b.rx)}</b>, TX = <b>${esc(b.tx)}</b> · senzor ulei = ${esc(b.oil)} · baterie = ${esc(b.bat)} · LED = ${esc(b.led)}. Se schimbă în <span class="code">config.h</span>.`;

function ideSteps(b) {
  const nano = b.id === 'nano';
  return `<ol class="prose" style="padding-left:18px">
          <li>Arduino IDE 2 → <i>Boards Manager</i> → instalează <b>esp32</b> de la <b>Espressif Systems</b>, versiunea <b>${CORE}</b>${nano ? ' (nu „Arduino ESP32 Boards”)' : ''}.</li>
          <li><i>Library Manager</i> → instalează <b>NimBLE-Arduino</b> de h2zero, versiunea <b>${NIMBLE}</b>.</li>
          <li>Deschide <span class="code">PiaggioMIU.ino</span> din folderul <span class="code">firmware/PiaggioMIU</span>; celelalte fișiere apar singure în tab-uri.</li>
          ${
            nano
              ? `<li><i>Tools → Board → esp32 →</i> <b>Arduino Nano ESP32</b>.</li>
          <li><i>Tools → Pin Numbering →</i> <b>By GPIO number (legacy)</b>. Obligatoriu cu esp32 ${CORE}: pe „By Arduino pin” nu se compilează nici exemplul Blink (eroare a acestei versiuni).</li>
          <li><i>Tools → Port</i>: portul plăcii (de ex. <b>COM4 (Arduino Nano ESP32)</b>), apoi <b>Upload</b>. Scrierea merge prin DFU, fără butoane.</li>
          <li>Dacă Upload nu găsește placa: apasă <b>RST</b>, apoi încă o dată când LED-ul RGB clipește; LED-ul verde pulsează încet (modul de încărcare). Dă Upload, iar la final apasă RST o dată.</li>`
              : `<li><i>Tools → Board → esp32 →</i> <b>ESP32 Dev Module</b>; Partition Scheme: <b>Default</b> (sau „Huge APP” dacă nu încape).</li>
          <li><b>Upload</b>. Dacă nu se conectează: ține apăsat <b>BOOT</b> pe placă cât pornește scrierea.</li>`
          }
          <li><i>Serial Monitor</i>: 115200 baud, <i>New Line</i>. Apare <span class="code">PiaggioMIU ${esc(APP_VERSION)} pornit</span>; scrie <span class="code">HELLO</span> și răspunsul conține <span class="code">"board":"${esc(b.name)}"</span>.</li>
        </ol>
        <p class="card-sub">${pinsLine(b)}</p>`;
}

const view = {
  id: 'firmware',
  label: 'Firmware',
  icon: 'flash',
  section: 'tools',
  eyebrow: 'ESP32',
  title: 'Scrie firmware-ul pe interfață.',
  sub: () =>
    board().id === 'nano'
      ? 'Arduino Nano ESP32 se programează din Arduino IDE, prin USB-C. Firmware-ul e același cod sursă, compilat și verificat automat de GitHub Actions.'
      : 'Firmware-ul e compilat automat de GitHub Actions din codul sursă al proiectului. Îl scrii pe ESP32 direct de aici, prin USB (Chrome / Edge pe calculator).',

  mount(root, ctx) {
    const b = board();
    const nano = b.id === 'nano';
    const pick = `<div class="opt" style="margin-top:0"><div><b>Placa interfeței</b><span>Pașii și pinii de mai jos urmează placa. Interfața conectată o spune singură (firmware 1.2.1 sau mai nou).</span></div>
          <div class="seg" data-fwboard>${BOARD_IDS.map((k) => `<button data-v="${k}" class="${k === b.id ? 'on' : ''}">${esc(BOARDS[k].short)}</button>`).join('')}</div></div>`;
    root.innerHTML = nano
      ? `<div class="grid">
      <article class="card s6"><div class="card-t">${esc(b.name)}: din Arduino IDE</div>
        ${pick}
        ${ideSteps(b)}
      </article>
      <article class="card s6"><div class="card-t">De ce nu din browser</div>
        <div class="prose">
          <p>Butonul de instalare din browser scrie binarul compilat pentru <b>ESP32 DevKit</b> (cip ESP32 clasic). ${esc(b.name)} are alt cip (${esc(b.chip)}) și se încarcă prin DFU, așa că pentru el folosești Arduino IDE: codul e același, doar pinii diferă.</p>
          <p>Fișierele firmware-ului sunt în <a href="https://github.com/victorrgfxx-afk/piaggio-miu/tree/main/firmware/PiaggioMIU" target="_blank" rel="noopener">depozitul proiectului</a> (folderul <span class="code">firmware/PiaggioMIU</span>; arhiva întreagă: <i>Code → Download ZIP</i>).</p>
          <p>După Upload, interfața apare la Bluetooth ca <b>PiaggioMIU</b>. Prin USB, aplicația o găsește la <b>Conectare → USB</b> (Chrome / Edge pe calculator); închide întâi Serial Monitor-ul, portul poate fi folosit de un singur program odată.</p>
        </div>
      </article>
    </div>`
      : `<div class="grid">
      <article class="card s6"><div class="card-t">Instalare cu un clic</div>
        ${pick}
        <ol class="prose" style="padding-left:18px">
          <li>Leagă ESP32 la calculator cu un cablu USB <b>de date</b>.</li>
          <li>Apasă butonul și alege portul (CP210x / CH340 / USB JTAG).</li>
          <li>Dacă nu se conectează: ține apăsat <b>BOOT</b> pe placă cât pornește scrierea.</li>
        </ol>
        <div data-ewt style="margin-top:14px"></div>
        <div data-fwinfo class="card-sub" style="margin-top:12px"></div>
      </article>
      <article class="card s6"><div class="card-t">Alternativ: Arduino IDE</div>
        ${ideSteps(b)}
      </article>
    </div>`;
    root.querySelectorAll('[data-fwboard] button').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (btn.dataset.v === board().id) return;
        ctx.settings.board = setBoard(btn.dataset.v).id;
        ctx.save();
        view.mount(root, ctx);
      }),
    );
    if (nano) return {};
    const host = root.querySelector('[data-ewt]');
    const info = root.querySelector('[data-fwinfo]');
    fetch('firmware/manifest.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`manifest ${r.status}`))))
      .then(async (m) => {
        const part = m.builds && m.builds[0] && m.builds[0].parts && m.builds[0].parts[0];
        const ok = part && (await fetch(`firmware/${part.path}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false));
        if (!root.contains(info)) return; // placa schimbata intre timp
        info.textContent = ok ? `Versiune: ${m.version}${m.built ? ` · compilat ${m.built}` : ''}` : 'Binarul nu e încă publicat (apare după primul build GitHub Actions pe ramura principală).';
        if (!ok) return;
        if (!('serial' in navigator)) {
          host.innerHTML = `<div class="note warn">${icon('alert', 16)}<div>Browserul nu are Web Serial. Folosește Chrome sau Edge pe calculator.</div></div>`;
          return;
        }
        const loaded = await import(/* @vite-ignore */ EWT).then(() => true).catch(() => false);
        if (!root.contains(host)) return;
        if (!loaded || !customElements.get('esp-web-install-button')) {
          host.innerHTML = `<div class="note warn">${icon('alert', 16)}<div>Nu pot încărca ESP Web Tools (unpkg.com). Instalarea din browser are nevoie de internet.</div></div>`;
          return;
        }
        host.innerHTML = `<esp-web-install-button manifest="firmware/manifest.json"><button slot="activate" class="btn dark">${icon('flash', 15)} Instalează PiaggioMIU ${esc(m.version)}</button><span slot="unsupported">Browser nesuportat.</span><span slot="not-allowed">Pagina trebuie servită prin HTTPS.</span></esp-web-install-button>`;
      })
      .catch(() => {
        if (root.contains(info)) info.textContent = 'Binarul nu e încă publicat (apare după primul build GitHub Actions pe ramura principală).';
      });
    return {};
  },
};

export default view;
