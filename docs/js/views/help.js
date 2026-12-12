import { icon } from '../icons.js';

// Schema interfetei: ESP32 DevKit + L9637D, legata la mufa de diagnoza a scuterului.
const WIRING = `<svg viewBox="0 0 860 450" role="img" aria-label="Schema de conectare ESP32 - L9637D - mufa de diagnoză MIU" style="width:100%;height:auto;font-family:Inter,system-ui,sans-serif">
  <style>
    .wz-bx{fill:var(--card-a);stroke:var(--ink-3);stroke-width:1.4}
    .wz-chip{fill:var(--dark-b)}
    .wz-w{fill:none;stroke:var(--ink-1);stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
    .wz-w2{fill:none;stroke:var(--ink-3);stroke-width:1.6;stroke-dasharray:5 4}
    .wz-t{font-size:13px;fill:var(--ink-1);font-weight:600}
    .wz-s{font-size:11.5px;fill:var(--ink-3)}
    .wz-pn{font-size:10.5px;fill:var(--on-dark-1);font-weight:600}
    .wz-jn{fill:var(--ink-1)}
  </style>
  <rect class="wz-bx" x="20" y="100" width="190" height="250" rx="18"/>
  <text class="wz-t" x="40" y="128">ESP32 DevKit</text><text class="wz-s" x="40" y="146">WROOM-32</text>
  <text class="wz-s" x="40" y="180">GPIO16 (RX)</text><text class="wz-s" x="40" y="244">3V3</text><text class="wz-s" x="40" y="276">GPIO17 (TX)</text>
  <text class="wz-s" x="40" y="308">GND</text><text class="wz-s" x="40" y="336">5V / VIN</text>
  <rect class="wz-chip" x="360" y="150" width="150" height="160" rx="12"/>
  <text class="wz-t" x="435" y="140" text-anchor="middle">L9637D</text>
  <text class="wz-pn" x="372" y="180">1 RX</text><text class="wz-pn" x="372" y="212" opacity=".55">2 LO</text><text class="wz-pn" x="372" y="244">3 VCC</text><text class="wz-pn" x="372" y="276">4 TX</text>
  <text class="wz-pn" x="498" y="180" text-anchor="end" opacity=".55">LI 8</text><text class="wz-pn" x="498" y="212" text-anchor="end">VS 7</text><text class="wz-pn" x="498" y="244" text-anchor="end">K 6</text><text class="wz-pn" x="498" y="276" text-anchor="end">GND 5</text>
  <path class="wz-w" d="M210 176 H360"/><path class="wz-w" d="M210 240 H360"/><path class="wz-w" d="M210 272 H360"/>
  <path class="wz-w" d="M210 304 H250 V380 H580 V272 H510"/>
  <path class="wz-w" d="M510 208 H600 V70 H720"/><path class="wz-w" d="M736 70 H740"/>
  <path d="M736 61 L722 70 L736 79 Z" class="wz-jn"/><path class="wz-w" d="M720 60 V80"/>
  <text class="wz-s" x="682" y="52">1N4007</text>
  <path class="wz-w" d="M600 120 H620"/><path class="wz-w" d="M620 108 V132 M628 108 V132"/><path class="wz-w" d="M628 120 H648"/>
  <path class="wz-w" d="M648 112 V128 M653 115 V125 M658 118 V122"/>
  <text class="wz-s" x="606" y="100">100 nF</text>
  <rect x="632" y="160" width="16" height="44" rx="3" fill="none" stroke="var(--ink-1)" stroke-width="1.6"/>
  <path class="wz-w" d="M640 160 V150 H600"/><path class="wz-w" d="M640 204 V240"/>
  <text class="wz-s" x="654" y="180">510 Ω</text><text class="wz-s" x="654" y="196">0,5 W</text>
  <path class="wz-w" d="M510 240 H700"/>
  <circle class="wz-jn" cx="600" cy="150" r="3.2"/><circle class="wz-jn" cx="600" cy="120" r="3.2"/><circle class="wz-jn" cx="640" cy="240" r="3.2"/>
  <rect class="wz-bx" x="700" y="210" width="140" height="80" rx="16"/>
  <text class="wz-t" x="716" y="238">Mufa MIU</text><text class="wz-s" x="716" y="257">pinul K</text><text class="wz-s" x="716" y="274">pinul de masă</text>
  <rect class="wz-bx" x="740" y="40" width="100" height="60" rx="14"/>
  <text class="wz-t" x="754" y="66">+12 V</text><text class="wz-s" x="754" y="84">siguranță 1 A</text>
  <path class="wz-w2" d="M580 380 H770 V290"/>
  <rect class="wz-bx" x="40" y="392" width="150" height="44" rx="12"/>
  <text class="wz-s" x="58" y="418">buck 12 V → 5 V</text>
  <path class="wz-w2" d="M115 350 V392"/>
</svg>`;

// Senzorul propriu de ulei: NTC intre GPIO34 si masa, 2,2 kOhm de la 3V3, 100 nF filtru.
const NTC = `<svg viewBox="0 0 460 215" role="img" aria-label="Senzor NTC pe GPIO34" style="width:100%;max-width:460px;height:auto;font-family:Inter,system-ui,sans-serif">
  <style>
    .nz-bx{fill:var(--card-a);stroke:var(--ink-3);stroke-width:1.4}
    .nz-w{fill:none;stroke:var(--ink-1);stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
    .nz-t{font-size:13px;fill:var(--ink-1);font-weight:600}
    .nz-s{font-size:11.5px;fill:var(--ink-3)}
    .nz-jn{fill:var(--ink-1)}
  </style>
  <rect class="nz-bx" x="14" y="24" width="140" height="176" rx="16"/>
  <text class="nz-t" x="30" y="50">ESP32</text>
  <text class="nz-s" x="30" y="78">3V3</text><text class="nz-s" x="30" y="122">GPIO34</text><text class="nz-s" x="30" y="186">GND</text>
  <path class="nz-w" d="M154 74 H260 V84"/>
  <rect x="252" y="84" width="16" height="34" rx="3" fill="none" stroke="var(--ink-1)" stroke-width="1.6"/>
  <text class="nz-s" x="276" y="106">2,2 kΩ</text>
  <path class="nz-w" d="M260 118 V130"/><path class="nz-w" d="M154 118 H200 V130 H260"/>
  <circle class="nz-jn" cx="260" cy="130" r="3.2"/>
  <path class="nz-w" d="M260 130 V142"/>
  <rect x="252" y="142" width="16" height="30" rx="3" fill="none" stroke="var(--ink-1)" stroke-width="1.6"/>
  <path class="nz-w" d="M244 176 L276 138 M276 138 H284"/>
  <text class="nz-s" x="292" y="152">NTC 10 kΩ</text><text class="nz-s" x="292" y="167">B3950 (sonda)</text>
  <path class="nz-w" d="M260 172 V190"/>
  <path class="nz-w" d="M260 130 H400 V150"/><path class="nz-w" d="M386 150 H414 M386 158 H414"/><path class="nz-w" d="M400 158 V190"/>
  <text class="nz-s" x="374" y="122">100 nF</text>
  <path class="nz-w" d="M154 182 H200 V190 H400"/>
  <circle class="nz-jn" cx="260" cy="190" r="3.2"/>
</svg>`;

export default {
  id: 'ajutor',
  label: 'Ajutor',
  icon: 'help',
  section: 'tools',
  eyebrow: 'Montaj și depanare',
  title: 'Montaj corect din prima.',
  sub: 'Schema interfeței ESP32 + L9637D, cum găsești pinii mufei de diagnoză, ce date dă MIU și ce faci dacă ceva nu merge.',

  mount(root) {
    root.innerHTML = `<div class="grid">
      <article class="card s12"><div class="card-t">Schema de conectare</div><div style="margin-top:10px;color:var(--ink-1)">${WIRING}</div>
        <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>L9637D</th><th>Se leagă la</th><th>Observații</th></tr></thead><tbody>
          <tr><td class="mono">1 RX</td><td>ESP32 GPIO16</td><td>ieșire spre ESP32; cu VCC = 3,3 V iese la 3,3 V, deci nu trebuie adaptor de nivel</td></tr>
          <tr><td class="mono">2 LO</td><td>—</td><td>neconectat (linia L nu e folosită)</td></tr>
          <tr><td class="mono">3 VCC</td><td>ESP32 3V3</td><td>plus un condensator de 100 nF la masă, lângă cip</td></tr>
          <tr><td class="mono">4 TX</td><td>ESP32 GPIO17</td><td>intrare de la ESP32</td></tr>
          <tr><td class="mono">5 GND</td><td>masă comună</td><td>ESP32, buck și masa scuterului (pinul de masă al mufei sau minusul bateriei)</td></tr>
          <tr><td class="mono">6 K</td><td>pinul K al mufei de diagnoză</td><td>plus rezistor 510 Ω între K și VS; ia-l de 0,5 W (rezistă și dacă linia K ajunge din greșeală la masă)</td></tr>
          <tr><td class="mono">7 VS</td><td>+12 V prin 1N4007</td><td>plus 100 nF la masă; siguranță de 1 A pe +12 V</td></tr>
          <tr><td class="mono">8 LI</td><td>—</td><td>neconectat</td></tr>
        </tbody></table></div>
        <p class="card-sub" style="margin-top:10px">ESP32 se alimentează din convertorul 12 → 5 V (intrare de cel puțin 28 V, de ex. un modul LM2596), pe pinul 5V/VIN. La fiecare conectare, firmware-ul verifică singur lanțul TX → K → RX și îți spune în <a href="#/jurnal">Jurnal</a> ce fir lipsește.</p>
      </article>
      <article class="card s6"><div class="card-t">Mufa de diagnoză a scuterului</div>
        <div class="prose">
          <p>La Vespa / Piaggio cu MIU pe linia K e o <b>mufă neagră cu 3 pini</b>, de obicei lângă baterie sau sub șa (la Beverly 300ie: sub șa, lângă baterie). Cei trei pini sunt <b>+12 V</b>, <b>masă</b> și <b>linia K</b>. Ordinea lor diferă între surse, așa că o verifici o singură dată cu multimetrul:</p>
          <ol style="padding-left:18px">
            <li>Contactul oprit, interfața deconectată. Ohmmetrul între fiecare pin și minusul bateriei: pinul cu ≈ 0 Ω e <b>masa</b>.</li>
            <li>Voltmetrul între ceilalți doi pini și masă: cel cu tensiunea bateriei (≈ 12,5 V) e <b>+12 V</b>. Dacă are tensiune și cu cheia scoasă, e +12 V permanent (vezi Depanare › bateria).</li>
            <li>Pinul rămas e <b>linia K</b>. Cu contactul pus poate arăta o tensiune sau aproape 0 V; ambele pot fi normale.</li>
            <li>După montaj, cu interfața legată și contactul pus, linia K stă la ≈ 11–12 V în repaus: o ține sus rezistorul de 510 Ω.</li>
          </ol>
          <p>Schema exactă e în manualul de service al modelului tău, la instalația electrică („presa diagnosi” / „diagnostic connector”).</p>
          <p><b>MIU G4</b> (de ex. Beverly 400 HPE) comunică pe CAN, nu pe linia K, deci interfața asta nu îl acoperă.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Punere în funcțiune</div>
        <ol class="prose" style="padding-left:18px">
          <li>Scrie firmware-ul pe ESP32 (pagina <a href="#/firmware">Firmware</a>).</li>
          <li>Montează interfața după schemă și leagă-o la mufă. Scuterul pe cric central.</li>
          <li>Pune contactul (motorul poate fi oprit). LED-ul de pe placă clipește scurt la 2 s: interfața e pornită.</li>
          <li>Aici: <b>Conectare → Bluetooth → PiaggioMIU</b>. Firmware-ul încearcă singur variantele de protocol (KWP2000 fast init și 5 baud, adresele 0x10, 0x11, 0x12 și OBD). Prima dată poate dura până la ~30 s; varianta găsită se memorează.</li>
          <li>Aplicația citește identificarea ECU (1A xx) și erorile. Dacă MIU-ul nu e cunoscut, caută singură identificatorii de date 21 01…FE (cam un minut).</li>
          <li>În <a href="#/invatare">Învățare</a>, asistentul îți arată în câteva minute ce octet e clapeta, turația, bateria și temperaturile. Profilul se salvează și îl poți exporta.</li>
          <li>LED aprins cu sclipiri scurte = citire live în curs.</li>
        </ol>
      </article>
      <article class="card s6"><div class="card-t">Ce date dă MIU și ce nu</div>
        <div class="prose">
          <p>MIU e calculatorul unui motor <b>atmosferic</b>: nu are turbo și nu are debitmetru (MAF). Benzina o calculează din poziția clapetei și turație (plus presiunea din admisie, la versiunile care au senzor), cu corecții de temperatură și de la sonda lambda. Echivalentele reale pe care le vezi aici:</p>
          <ul>
            <li><b>Turbo „actual vs specificat”</b>: nu există. Perechea reală „actual vs țintă” la MIU e <b>ralantiul</b>: turația reală față de cea cerută de ECU, plus pasul motorului de ralanti și corecția lambda.</li>
            <li><b>Debitmetru</b>: în locul lui, <b>timpul de injecție</b> (ms) și <b>factorul de umplere</b> al injectorului (%), adică exact cât combustibil comandă MIU.</li>
            <li><b>Clapeta</b>: poziția în %, plus tensiunea senzorului (mV), dacă MIU o trimite.</li>
            <li><b>Uleiul</b>: MIU are senzor de temperatură a motorului. La motoarele răcite cu lichid el măsoară lichidul de răcire. La cele răcite cu aer e montat pe motor și poate urmări temperatura uleiului, dar asta nu e confirmat. Pentru uleiul propriu-zis, pune un senzor propriu (mai jos).</li>
            <li>Plus: avans, sonda lambda (mV, corecție, adaptare), temperatura aerului, bateria, presiunea atmosferică, viteza, orele de funcționare, pornirile și indicatorii de stare.</li>
          </ul>
          <p>Ce valori apar depinde de ce trimite MIU-ul tău în identificatorii 21 xx. Formatul lor nu e publicat de Piaggio sau Marelli. Aplicația îi descoperă singură, iar în Învățare îi mapezi. Ce nu e mapat apare cu „—”.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Senzor de ulei propriu (opțional)</div>
        <div style="margin-top:10px;color:var(--ink-1)">${NTC}</div>
        <div class="prose">
          <p>O sondă NTC de 10 kΩ (B3950) între <b>GPIO34</b> și masă și un rezistor de <b>2,2 kΩ</b> de la 3V3 la GPIO34. Condensatorul de 100 nF lângă ESP32 filtrează zgomotul de la aprindere. O sondă cu un singur fir (carcasa la masă) merge direct: firul la GPIO34, carcasa pe motor.</p>
          <p>Tensiuni așteptate: 40 °C ≈ 2,33 V · 60 °C ≈ 1,75 V · 80 °C ≈ 1,21 V · 100 °C ≈ 0,79 V · 130 °C ≈ 0,42 V. Zona precisă a ADC-ului ESP32 (≈ 0,15–2,45 V) acoperă astfel cam 35–150 °C, exact zona utilă pentru ulei.</p>
          <p>Activezi senzorul în <a href="#/setari">Setări</a> › Senzor extern. Pentru altă sondă, treci R25 și Beta din fișa ei sau folosește modul liniar.</p>
          <p><b>Niciodată peste 3,3 V pe GPIO34.</b> Nu lega senzorul unui ceas de bord în paralel: le strici citirea amândurora.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Depanare</div>
        <div class="prose">
          <h3>Nu găsesc „PiaggioMIU” la Bluetooth</h3>
          <p>Verifică alimentarea ESP32 (LED-ul). Folosește Chrome sau Edge (Android, Windows, macOS, Linux); pe iPhone, aplicația <b>Bluefy</b>. Pe Android activează Locația dacă sistemul o cere pentru Bluetooth.</p>
          <h3>„TX nu se vede pe RX” sau „Linia K e blocată LOW”</h3>
          <p>Mesaje de la autotestul firmware-ului (în <a href="#/jurnal">Jurnal</a>). Verifică: L9637D pin 3 = 3,3 V, pin 7 ≈ 11–12 V, pin 5 la masă, firele TX/RX neinversate, rezistorul de 510 Ω între pinii 6 și 7. „Blocată LOW” înseamnă că linia K e la masă: ai ales pinul de masă al mufei sau lipsește +12 V pe VS.</p>
          <h3>„ECU MIU nu răspunde pe linia K”</h3>
          <p>Contactul pus? Firul K pe pinul corect al mufei? Masă comună? Apoi, în <a href="#/laborator">Laborator</a>, forțează pe rând o variantă de protocol și reconectează.</p>
          <h3>„ECU a răspuns la init dar nu și la cereri”</h3>
          <p>Firmware-ul reîncearcă singur cu P4 = 6 ms. Dacă tot nu merge, în Laborator pune P4 = 8–10 ms și P3 = 55 ms.</p>
          <h3>Ștergerea erorilor e refuzată (NRC 22)</h3>
          <p>Oprește motorul, lasă doar contactul pus și reîncearcă. Un defect încă prezent (de ex. o mufă desfăcută) reapare imediat după ștergere: întâi repari, apoi ștergi.</p>
          <h3>Valori cu „—”</h3>
          <p>Profilul nu le are mapate încă: <a href="#/invatare">Învățare</a> › asistentul sau editorul de octeți.</p>
          <h3>Bateria se descarcă</h3>
          <p>Dacă pinul de +12 V al mufei e permanent, interfața consumă și cu scuterul oprit. Scoate-o după folosire sau alimenteaz-o de pe un +12 V care vine doar pe contact.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Ce e verificat și ce verifici tu o dată</div>
        <div class="prose">
          <h3>Verificat automat (teste în proiect)</h3>
          <ul>
            <li>Protocolul pe linia K: KWP2000 (ISO 14230) cu fast init și cu init la 5 baud, ISO 9141-2, formatele de antet, ecoul L9637D, reîncercările și „response pending” (NRC 0x78).</li>
            <li>Erorile KWP2000 (18 / 17 / 13) cu starea fiecărui cod, ștergerea (14) și erorile OBD, dacă ECU le are.</li>
            <li>Descoperirea identificatorilor 21 xx, asistentul de învățare și profilurile, rulate cap-coadă pe firmware-ul real cu un simulator MIU (modul demo).</li>
            <li>Codul firmware-ului se compilează pentru ESP32 la fiecare modificare.</li>
          </ul>
          <h3>De confirmat pe scuterul tău</h3>
          <ul>
            <li>Pinii mufei de diagnoză (pașii de mai sus).</li>
            <li>Varianta de protocol și adresa ECU (detectate automat la prima conectare).</li>
            <li>Ce identificatori 21 xx are MIU-ul tău și ce octet e fiecare valoare (asistentul din Învățare).</li>
            <li>Dacă senzorul de temperatură al motorului urmărește uleiul (motoare răcite cu aer).</li>
          </ul>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Siguranță</div>
        <div class="prose">
          <ul>
            <li>Experimentul de turație din Învățare se face <b>pe cricul central</b>: roata din spate se învârte.</li>
            <li>Nu folosi scanarea sau comenzile RAW în mers.</li>
            <li>Modul RAW expert (RAW!) poate modifica ECU-ul. Evită-l dacă nu știi exact ce trimiți.</li>
            <li>Siguranță de 1 A pe +12 V-ul interfeței, iar GPIO34 niciodată peste 3,3 V.</li>
            <li>Interfața nu trimite nimic pe linia K până nu te conectezi din aplicație.</li>
          </ul>
        </div>
        <div class="note" style="margin-top:10px">${icon('help', 16)}<div>Codul sursă (firmware și aplicație), testele și documentația sunt în depozitul GitHub al proiectului, în <span class="mono">PIAGGIO-MIU.md</span>.</div></div>
      </article>
    </div>`;
    return {};
  },
};
