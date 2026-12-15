import { icon } from '../icons.js';
import { esc } from '../util.js';
import { APP_VERSION } from '../version.js';

const EWT = 'https://unpkg.com/esp-web-tools@10/dist/web/install-button.js?module';

export default {
  id: 'firmware',
  label: 'Firmware',
  icon: 'flash',
  section: 'tools',
  eyebrow: 'ESP32',
  title: 'Instalează firmware-ul din browser.',
  sub: 'Firmware-ul e compilat automat de GitHub Actions din codul sursă al proiectului. Îl scrii pe ESP32 direct de aici, prin USB (Chrome / Edge pe calculator).',

  mount(root, ctx) {
    root.innerHTML = `<div class="grid">
      <article class="card s6"><div class="card-t">Instalare cu un clic</div>
        <ol class="prose" style="padding-left:18px">
          <li>Leagă ESP32 la calculator cu un cablu USB <b>de date</b>.</li>
          <li>Apasă butonul și alege portul (CP210x / CH340 / USB JTAG).</li>
          <li>Dacă nu se conectează: ține apăsat <b>BOOT</b> pe placă cât pornește scrierea.</li>
        </ol>
        <div data-ewt style="margin-top:14px"></div>
        <div data-fwinfo class="card-sub" style="margin-top:12px"></div>
      </article>
      <article class="card s6"><div class="card-t">Alternativ: Arduino IDE</div>
        <ol class="prose" style="padding-left:18px">
          <li>Arduino IDE 2 → <i>Boards Manager</i> → instalează <b>esp32</b> de la Espressif (3.x).</li>
          <li><i>Library Manager</i> → instalează <b>NimBLE-Arduino</b> (2.x).</li>
          <li>Deschide <span class="code">firmware/PiaggioMIU/PiaggioMIU.ino</span> din proiect.</li>
          <li>Placa: <b>ESP32 Dev Module</b>; Partition Scheme: <b>Default</b> (sau „Huge APP” dacă nu încape).</li>
          <li>Upload. În Serial Monitor (115200) apare <span class="code">PiaggioMIU ${esc(APP_VERSION)} pornit</span>.</li>
        </ol>
        <p class="card-sub">Pinii (K-line RX/TX = GPIO16/17, senzor ulei = GPIO34, baterie = GPIO35, LED = GPIO2) se schimbă în <span class="code">config.h</span>.</p>
      </article>
    </div>`;
    const host = root.querySelector('[data-ewt]');
    const info = root.querySelector('[data-fwinfo]');
    fetch('firmware/manifest.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`manifest ${r.status}`))))
      .then(async (m) => {
        const part = m.builds && m.builds[0] && m.builds[0].parts && m.builds[0].parts[0];
        const ok = part && (await fetch(`firmware/${part.path}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false));
        info.textContent = ok ? `Versiune: ${m.version}${m.built ? ` · compilat ${m.built}` : ''}` : 'Binarul nu e încă publicat (apare după primul build GitHub Actions pe ramura principală).';
        if (!ok) return;
        if (!('serial' in navigator)) {
          host.innerHTML = `<div class="note warn">${icon('alert', 16)}<div>Browserul nu are Web Serial. Folosește Chrome sau Edge pe calculator.</div></div>`;
          return;
        }
        const loaded = await import(/* @vite-ignore */ EWT).then(() => true).catch(() => false);
        if (!loaded || !customElements.get('esp-web-install-button')) {
          host.innerHTML = `<div class="note warn">${icon('alert', 16)}<div>Nu pot încărca ESP Web Tools (unpkg.com). Instalarea din browser are nevoie de internet.</div></div>`;
          return;
        }
        host.innerHTML = `<esp-web-install-button manifest="firmware/manifest.json"><button slot="activate" class="btn dark">${icon('flash', 15)} Instalează PiaggioMIU ${esc(m.version)}</button><span slot="unsupported">Browser nesuportat.</span><span slot="not-allowed">Pagina trebuie servită prin HTTPS.</span></esp-web-install-button>`;
      })
      .catch(() => {
        info.textContent = 'Binarul nu e încă publicat (apare după primul build GitHub Actions pe ramura principală).';
      });
    return {};
  },
};
