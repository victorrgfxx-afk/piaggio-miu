import { board } from '../board.js';
import { icon } from '../icons.js';
import { esc } from '../util.js';

// Schema completa: mufa scuterului -> cablu Fiat 3 pini -> mufa OBD2 tata -> F1, D1, buck, J1 -> placa ESP32 + L9637D
// (+ optional: NTC pe A0 / GPIO34, divizorul R3 / R4 / C4 pentru tensiunea bateriei pe A1 / GPIO35).
// Etichetele pinilor vin din placa aleasa (board.js): Arduino Nano ESP32 sau ESP32 DevKit.
// Pinii L9637D sunt in ordinea fizica a capsulei SO-8 (1-4 pe stanga, 8-5 pe dreapta).
const wiring = (b) => `<svg viewBox="0 0 1170 596" role="img" aria-label="Schema completă de conectare: mufa scuterului, cablul Fiat 3 pini, mufa OBD2, siguranța, dioda, convertorul 12 V la ${b.pwrV}, ${b.name}, L9637D, senzorul NTC opțional și divizorul opțional pentru tensiunea bateriei" style="display:block;width:100%;height:auto;font-family:Inter,system-ui,sans-serif">
  <style>
    .wz-bx{fill:var(--card-a);stroke:var(--ink-3);stroke-width:1.4}
    .wz-bx2{fill:var(--card-b);stroke:var(--ink-3);stroke-width:1.4}
    .wz-opt{fill:none;stroke:var(--ink-3);stroke-width:1.3;stroke-dasharray:6 5}
    .wz-chip{fill:var(--dark-b)}
    .wz-12,.wz-5,.wz-33,.wz-k,.wz-g,.wz-sg{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
    .wz-12{stroke:var(--bad)}.wz-5{stroke:var(--ok)}.wz-33{stroke:var(--info)}.wz-k{stroke:var(--warn)}
    .wz-g{stroke:var(--ink-1);stroke-width:2.6}.wz-sg{stroke:var(--ink-2)}
    .wz-c{fill:none;stroke:var(--ink-1);stroke-width:1.8;stroke-linecap:round}
    .wz-f{fill:var(--ink-1)}.wz-fs{fill:var(--ink-2)}
    .wz-t{font-size:13.5px;fill:var(--ink-1);font-weight:600}
    .wz-s{font-size:12px;fill:var(--ink-2)}
    .wz-x{font-size:11px;fill:var(--ink-3)}
    .wz-pn{font-size:11.5px;fill:var(--on-dark-1);font-weight:600}
    .wz-nc{opacity:.5}
  </style>

  <!-- legenda -->
  <path class="wz-12" d="M250 14 H268"/><text class="wz-x" x="274" y="18">+12 V</text>
  <path class="wz-5" d="M318 14 H336"/><text class="wz-x" x="342" y="18">${b.pwrV}</text>
  <path class="wz-33" d="M386 14 H404"/><text class="wz-x" x="410" y="18">3,3 V</text>
  <path class="wz-k" d="M452 14 H470"/><text class="wz-x" x="476" y="18">linia K</text>
  <path class="wz-g" d="M524 14 H542"/><text class="wz-x" x="548" y="18">masă</text>
  <path class="wz-sg" d="M586 14 H604"/><text class="wz-x" x="610" y="18">semnal</text>
  <circle class="wz-f" cx="662" cy="14" r="3.2"/><text class="wz-x" x="670" y="18">legătură</text>
  <path class="wz-c" d="M724 10 L732 18 M724 18 L732 10"/><text class="wz-x" x="738" y="18">neconectat</text>

  <!-- convertorul 12 V -> 7,5 V (Nano ESP32, pe VIN) sau 5 V (DevKit, pe 5V) -->
  <rect class="wz-bx" x="40" y="30" width="190" height="106" rx="14"/>
  <text class="wz-t" x="54" y="54">Buck LM2596</text>
  <text class="wz-x" x="54" y="72">12 V → ${b.pwrV}</text>
  <text class="wz-x" x="54" y="88">reglat la ${b.pwrV}</text>
  <text class="wz-x" x="54" y="104">înainte de ESP32</text>
  <text class="wz-x" x="222" y="64" text-anchor="end">IN+</text>
  <text class="wz-x" x="48" y="124">IN− / OUT−</text>
  <text class="wz-x" x="170" y="129" text-anchor="middle">OUT+</text>

  <!-- +12 V: OBD 16 -> F1 -> D1 -> +12 V protejat -->
  <path class="wz-12" d="M230 60 H744"/>
  <text class="wz-s" x="250" y="52" style="fill:var(--bad)">+12 V protejat</text>
  <path class="wz-f" d="M770 50 L746 60 L770 70 Z"/><path class="wz-c" d="M744 49 V71"/>
  <text class="wz-s" x="757" y="40" text-anchor="middle">D1 1N4007</text>
  <text class="wz-x" x="744" y="86" text-anchor="middle">bandă</text>
  <path class="wz-12" d="M770 60 H800"/>
  <rect class="wz-c" x="800" y="52" width="44" height="16" rx="3"/><path class="wz-c" d="M800 60 H844"/>
  <text class="wz-s" x="822" y="40" text-anchor="middle">F1 1 A</text>
  <path class="wz-12" d="M844 60 H880"/>

  <!-- VS (pin 7) si C2 -->
  <path class="wz-12" d="M580 312 H640 V60"/>
  <path class="wz-12" d="M640 170 H612 V184"/>
  <path class="wz-c" d="M600 184 H624 M600 192 H624 M612 192 V204 M600 204 H624 M605 209 H619 M610 214 H614"/>
  <text class="wz-s" x="594" y="190" text-anchor="end">C2</text><text class="wz-x" x="594" y="204" text-anchor="end">100 nF</text>

  <!-- R1 intre K si +12 V protejat -->
  <path class="wz-12" d="M700 60 V156"/>
  <rect class="wz-c" x="693" y="156" width="14" height="56" rx="3"/>
  <path class="wz-k" d="M700 212 V344"/>
  <text class="wz-s" x="714" y="180">R1 510 Ω</text><text class="wz-x" x="714" y="195">0,5 W (sau 2 × 1 kΩ ‖)</text>

  <!-- optional: divizorul pentru tensiunea bateriei, dupa F1 si inainte de D1: R3 100 k, R4 10 k + C4 100 nF -> A1 / GPIO35 -->
  <path class="wz-12" d="M785 60 V78 H862 V96"/>
  <rect class="wz-c" x="855" y="96" width="14" height="52" rx="3"/>
  <text class="wz-s" x="848" y="116" text-anchor="end">R3 100 kΩ</text>
  <text class="wz-x" x="848" y="131" text-anchor="end">opțional · baterie</text>
  <path class="wz-sg" d="M862 148 V246"/>
  <rect class="wz-c" x="855" y="246" width="14" height="46" rx="3"/>
  <path class="wz-c" d="M862 292 V300 M850 300 H874 M855 305 H869 M860 310 H864"/>
  <text class="wz-s" x="848" y="266" text-anchor="end">R4</text><text class="wz-x" x="848" y="280" text-anchor="end">10 kΩ</text>
  <path class="wz-sg" d="M790 226 V250"/>
  <path class="wz-c" d="M778 250 H802 M778 258 H802 M790 258 V268 M778 268 H802 M783 273 H797 M788 278 H792"/>
  <text class="wz-s" x="772" y="256" text-anchor="end">C4</text><text class="wz-x" x="772" y="270" text-anchor="end">100 nF</text>
  <path class="wz-sg" d="M862 226 H706 A6 6 0 0 0 694 226 H646 A6 6 0 0 0 634 226 H230"/>
  <circle class="wz-f" cx="785" cy="60" r="3.4"/><circle class="wz-f" cx="862" cy="226" r="3.4"/><circle class="wz-f" cx="790" cy="226" r="3.4"/>

  <!-- linia K: L9637D pin 6 -> OBD 7 -->
  <path class="wz-k" d="M580 344 H880"/>
  <text class="wz-x" x="790" y="336" text-anchor="middle" style="fill:var(--warn)">linia K</text>

  <!-- L9637D -->
  <text class="wz-t" x="505" y="244" text-anchor="middle">L9637D</text>
  <rect class="wz-chip" x="430" y="256" width="150" height="144" rx="12"/>
  <text class="wz-pn" x="442" y="284">1 RX</text><text class="wz-pn wz-nc" x="442" y="316">2 LO</text><text class="wz-pn" x="442" y="348">3 VCC</text><text class="wz-pn" x="442" y="380">4 TX</text>
  <text class="wz-pn wz-nc" x="568" y="284" text-anchor="end">LI 8</text><text class="wz-pn" x="568" y="316" text-anchor="end">VS 7</text><text class="wz-pn" x="568" y="348" text-anchor="end">K 6</text><text class="wz-pn" x="568" y="380" text-anchor="end">GND 5</text>
  <text class="wz-x" x="505" y="418" text-anchor="middle">SO-8 pe adaptor DIP-8</text>
  <path class="wz-sg" d="M430 312 H422"/><path class="wz-c" d="M414 308 L422 316 M414 316 L422 308"/>
  <path class="wz-sg" d="M580 280 H588"/><path class="wz-c" d="M588 276 L596 284 M588 284 L596 276"/>

  <!-- placa ESP32 -->
  <rect class="wz-bx" x="30" y="190" width="200" height="330" rx="18"/>
  <text class="wz-t" x="48" y="224">${b.name}</text><text class="wz-x" x="48" y="242">${b.chip}</text>
  <text class="wz-s" x="170" y="208" text-anchor="middle">${b.pwr}</text>
  <text class="wz-s" x="220" y="230" text-anchor="end">${b.lbl.bat}</text>
  <text class="wz-s" x="220" y="284" text-anchor="end">${b.lbl.rx}</text>
  <text class="wz-s" x="220" y="348" text-anchor="end">3V3</text>
  <text class="wz-s" x="220" y="380" text-anchor="end">${b.lbl.tx}</text>
  <text class="wz-s" x="220" y="502" text-anchor="end">${b.lbl.oil}</text>
  <text class="wz-s" x="90" y="510" text-anchor="middle">GND</text>

  <!-- J1: iesirea buck-ului spre placa -->
  <path class="wz-5" d="M170 136 V146.6 M170 169.4 V190"/>
  <circle class="wz-c" cx="170" cy="150" r="3.4"/><circle class="wz-c" cx="170" cy="166" r="3.4"/>
  <rect x="163" y="142" width="14" height="32" rx="4" style="fill:none;stroke:var(--ok);stroke-width:2"/>
  <text class="wz-s" x="186" y="156">J1</text><text class="wz-x" x="186" y="170">scos când</text><text class="wz-x" x="186" y="183">legi USB</text>

  <!-- placa <-> L9637D -->
  <path class="wz-sg" d="M230 280 H430"/><path class="wz-fs" d="M336 275 L326 280 L336 285 Z"/>
  <path class="wz-33" d="M230 344 H430"/>
  <path class="wz-sg" d="M230 376 H394 A6 6 0 0 1 406 376 H430"/><path class="wz-fs" d="M314 371 L324 376 L314 381 Z"/>
  <!-- C1 la VCC (pin 3) -->
  <path class="wz-33" d="M400 344 V392"/>
  <path class="wz-c" d="M388 392 H412 M388 400 H412 M400 400 V410 M388 410 H412 M393 415 H407 M398 420 H402"/>
  <text class="wz-s" x="382" y="398" text-anchor="end">C1</text><text class="wz-x" x="382" y="412" text-anchor="end">100 nF</text>

  <!-- senzor NTC (optional) -->
  <rect class="wz-opt" x="246" y="430" width="206" height="118" rx="12"/>
  <text class="wz-x" x="444" y="446" text-anchor="end">opțional · ulei</text>
  <text class="wz-s" x="290" y="450" text-anchor="middle" style="fill:var(--info)">3V3</text>
  <path class="wz-33" d="M290 455 V462"/>
  <rect class="wz-c" x="283" y="462" width="14" height="26" rx="3"/>
  <text class="wz-x" x="304" y="480">R2 2,2 kΩ</text>
  <path class="wz-sg" d="M230 498 H390 V512 M290 488 V510"/>
  <rect class="wz-c" x="283" y="510" width="14" height="24" rx="3"/>
  <path class="wz-c" d="M277 540 L303 507 H308"/>
  <text class="wz-x" x="316" y="520">NTC 10 kΩ</text><text class="wz-x" x="316" y="534">B3950</text>
  <path class="wz-c" d="M378 512 H402 M378 520 H402"/>
  <text class="wz-x" x="408" y="516">C3</text><text class="wz-x" x="408" y="530">100 nF</text>

  <!-- masa comuna -->
  <path class="wz-g" d="M40 120 H16 V560 H880 M860 560 V536 H880 M90 520 V560 M290 534 V560 M390 520 V560 M580 376 H610 V560"/>
  <text class="wz-s" x="460" y="582" text-anchor="middle">masă comună</text>

  <!-- noduri -->
  <circle class="wz-f" cx="640" cy="60" r="3.4"/><circle class="wz-f" cx="700" cy="60" r="3.4"/><circle class="wz-f" cx="640" cy="170" r="3.4"/>
  <circle class="wz-f" cx="700" cy="344" r="3.4"/><circle class="wz-f" cx="400" cy="344" r="3.4"/><circle class="wz-f" cx="290" cy="498" r="3.4"/>
  <circle class="wz-f" cx="90" cy="560" r="3.4"/><circle class="wz-f" cx="290" cy="560" r="3.4"/><circle class="wz-f" cx="390" cy="560" r="3.4"/>
  <circle class="wz-f" cx="610" cy="560" r="3.4"/><circle class="wz-f" cx="860" cy="560" r="3.4"/>

  <!-- mufa OBD2 tata (a interfetei) + mufa OBD2 mama (a cablului Fiat) -->
  <text class="wz-t" x="946" y="14" text-anchor="middle">OBD2</text>
  <text class="wz-x" x="913" y="30" text-anchor="middle">tată</text><text class="wz-x" x="966" y="30" text-anchor="middle">mamă</text>
  <rect class="wz-bx" x="880" y="36" width="66" height="548" rx="10"/>
  <rect class="wz-bx2" x="946" y="36" width="40" height="548" rx="10"/>
  <text class="wz-t" x="888" y="64">16</text><text class="wz-x" x="888" y="79">+12 V*</text>
  <text class="wz-t" x="888" y="348">7</text><text class="wz-x" x="888" y="363">K</text>
  <text class="wz-t" x="888" y="540">4</text><text class="wz-t" x="888" y="564">5</text><text class="wz-x" x="906" y="553">masă</text>

  <!-- cablul Fiat 3 pini -->
  <path class="wz-12" d="M986 60 H1056"/><path class="wz-k" d="M986 344 H1056"/><path class="wz-g" d="M986 548 H1056"/>
  <text class="wz-x" x="1021" y="196" text-anchor="middle">cablu</text><text class="wz-x" x="1021" y="210" text-anchor="middle">Fiat</text><text class="wz-x" x="1021" y="224" text-anchor="middle">3 pini</text>

  <!-- mufa de diagnoza a scuterului -->
  <text class="wz-t" x="1106" y="28" text-anchor="middle">Scuter · MIU</text>
  <rect class="wz-bx" x="1056" y="36" width="100" height="548" rx="14"/>
  <text class="wz-s" x="1066" y="64">+12 V</text><text class="wz-s" x="1066" y="348">K</text><text class="wz-s" x="1066" y="552">masă</text>
  <text class="wz-x" x="1106" y="180" text-anchor="middle">mufa de</text><text class="wz-x" x="1106" y="194" text-anchor="middle">diagnoză</text><text class="wz-x" x="1106" y="208" text-anchor="middle">cu 3 pini</text>
  <text class="wz-x" x="1106" y="236" text-anchor="middle">lângă baterie</text><text class="wz-x" x="1106" y="250" text-anchor="middle">sau sub șa</text>
  <text class="wz-x" x="1106" y="430" text-anchor="middle">ordinea pinilor:</text><text class="wz-x" x="1106" y="444" text-anchor="middle">o verifici cu</text><text class="wz-x" x="1106" y="458" text-anchor="middle">multimetrul</text>
</svg>`;

// Senzorul propriu de ulei: NTC intre A0 / GPIO34 si masa, 2,2 kOhm de la 3V3, 100 nF filtru.
const ntc = (b) => `<svg viewBox="0 0 460 215" role="img" aria-label="Senzor NTC pe ${b.oil}" style="width:100%;max-width:460px;height:auto;font-family:Inter,system-ui,sans-serif">
  <style>
    .nz-bx{fill:var(--card-a);stroke:var(--ink-3);stroke-width:1.4}
    .nz-w{fill:none;stroke:var(--ink-1);stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
    .nz-t{font-size:13px;fill:var(--ink-1);font-weight:600}
    .nz-s{font-size:11.5px;fill:var(--ink-3)}
    .nz-jn{fill:var(--ink-1)}
  </style>
  <rect class="nz-bx" x="14" y="24" width="140" height="176" rx="16"/>
  <text class="nz-t" x="30" y="50">${b.short}</text>
  <text class="nz-s" x="30" y="78">3V3</text><text class="nz-s" x="30" y="122">${b.oil}</text><text class="nz-s" x="30" y="186">GND</text>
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
  sub: 'Schema completă, de la mufa scuterului la ESP32, cum verifici pinii, ce date dă MIU și ce faci dacă ceva nu merge.',

  mount(root) {
    const b = board();
    root.innerHTML = `<div class="grid">
      <article class="card s12"><div class="card-t">Schema completă de conectare</div>
        <div style="margin-top:10px;color:var(--ink-1);overflow-x:auto;-webkit-overflow-scrolling:touch"><div style="min-width:940px">${wiring(b)}</div></div>
        <p class="card-sub" style="margin-top:6px">Schema pentru <b>${esc(b.name)}</b> (${esc(b.chip)}); altă placă o alegi în <a href="#/setari">Setări › Conectare</a>. Pe telefon glisezi schema stânga–dreapta. * La unele cabluri Fiat, +12 V vine pe pinul 15 al mufei OBD2 în loc de 16: atunci folosești firul 15.</p>
        <div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Fir</th><th>De la</th><th>La</th></tr></thead><tbody>
          <tr><td>+12 V</td><td class="mono">OBD 16*</td><td>F1 1 A → D1 1N4007<span class="card-sub" style="display:block;margin-top:2px">siguranța cât mai aproape de mufă; banda diodei spre interfață</span></td></tr>
          <tr><td>+12 V protejat</td><td>D1 (banda)</td><td>L9637D <span class="mono">7</span> (VS), R1, C2, buck IN+<span class="card-sub" style="display:block;margin-top:2px">C2 lângă pinul 7</span></td></tr>
          <tr><td>linia K</td><td class="mono">OBD 7</td><td>L9637D <span class="mono">6</span> (K), R1<span class="card-sub" style="display:block;margin-top:2px">R1 510 Ω 0,5 W între K și +12 V protejat (sau 2 × 1 kΩ în paralel)</span></td></tr>
          <tr><td>${b.pwrV}</td><td>buck OUT+</td><td>J1 → ${b.short} ${b.pwr}<span class="card-sub" style="display:block;margin-top:2px">buck-ul reglat la ${b.pwrV} înainte; J1 scos când placa e legată la USB${b.pwrNote ? `. ${b.pwrNote}` : ''}</span></td></tr>
          <tr><td>3,3 V</td><td>${b.short} 3V3</td><td>L9637D <span class="mono">3</span> (VCC), C1, R2<span class="card-sub" style="display:block;margin-top:2px">C1 lângă pinul 3</span></td></tr>
          <tr><td>RX</td><td>L9637D <span class="mono">1</span> (RX)</td><td>${b.short} ${b.rx}<span class="card-sub" style="display:block;margin-top:2px">iese la 3,3 V, fără adaptor de nivel</span></td></tr>
          <tr><td>TX</td><td>${b.short} ${b.tx}</td><td>L9637D <span class="mono">4</span> (TX)<span class="card-sub" style="display:block;margin-top:2px">nu inversa RX cu TX</span></td></tr>
          <tr><td>masă</td><td class="mono">OBD 4 + 5</td><td>${b.short} GND, L9637D <span class="mono">5</span>, buck IN− / OUT−, C1, C2, C3, C4, R4, NTC<span class="card-sub" style="display:block;margin-top:2px">o singură masă, comună</span></td></tr>
          <tr><td>ulei (opțional)</td><td>${b.short} ${b.oil}</td><td>R2 2,2 kΩ la 3V3, NTC la masă, C3 la masă<span class="card-sub" style="display:block;margin-top:2px">niciodată peste 3,3 V pe ${b.oil}</span></td></tr>
          <tr><td>baterie (opțional)</td><td>între F1 și D1</td><td>R3 100 kΩ → ${b.short} ${b.bat}; de la ${b.bat} la masă R4 10 kΩ și C4 100 nF<span class="card-sub" style="display:block;margin-top:2px">înainte de diodă, ca să măsori bateria fără căderea de ≈ 0,7 V a diodei; R4 și C4 lângă placă</span></td></tr>
          <tr><td>—</td><td>L9637D <span class="mono">2</span> (LO), <span class="mono">8</span> (LI)</td><td>neconectați<span class="card-sub" style="display:block;margin-top:2px">linia L nu e folosită</span></td></tr>
        </tbody></table></div>
        <div class="prose" style="margin-top:6px">
          <h3>Piese</h3>
          <p>${b.name} (${b.chip}) · L9637D (SO-8) pe adaptor DIP-8 · R1 510 Ω 0,5 W (sau 2 × 1 kΩ) · C1, C2 100 nF · D1 1N4007 · F1 siguranță 1 A cu suport · buck reglabil 12 → ${b.pwrV} cu intrare de cel puțin 28 V (de ex. LM2596) · J1 baretă cu 2 pini și jumper · cablu adaptor Fiat 3 pini → OBD2 · mufă OBD2 tată cu fire libere. Opțional, pentru ulei: NTC 10 kΩ B3950, R2 2,2 kΩ, C3 100 nF. Opțional, pentru testul bateriei și al încărcării: R3 100 kΩ și R4 10 kΩ (1 %, 0,25 W), C4 100 nF.</p>
          <h3>Cablajul spre scuter</h3>
          <p>Mufa scuterului → cablul adaptor Fiat / Alfa / Lancia 3 pini → mufa lui OBD2 mamă → mufa interfeței, OBD2 tată cu fire libere. Culorile firelor de la mufa tată nu sunt standard: găsește cu ohmmetrul firele pinilor 4, 5, 7 și 16 (numerele sunt pe fața mufei) și izolează-le pe celelalte.</p>
          <h3>Înainte de prima pornire (2 minute)</h3>
          <ol style="padding-left:18px">
            <li>${b.short} și L9637D scoase din soclu, cablul scos din scuter. Ohmmetrul: între pinii 6 și 7 ai soclului L9637D ≈ 510 Ω (500 Ω cu 2 × 1 kΩ); între pinul 5 al soclului și firele 4 / 5 ale mufei OBD ≈ 0 Ω.</li>
            <li>Cablul în scuter, contactul pus. Voltmetrul, față de masă: ieșirea buck-ului = ${b.pwrV}; pinul 7 al soclului = tensiunea bateriei minus ≈ 0,7 V (dioda). Dacă ai 0 V: siguranța, sensul diodei sau firul 15 / 16. Cu divizorul montat (placa scoasă): pe pinul ${b.bat} al soclului ≈ tensiunea bateriei / 11 (12,6 V → 1,15 V).</li>
            <li>Contactul oprit, pui L9637D și ${b.short}, apoi te conectezi din aplicație. Autotestul din <a href="#/jurnal">Jurnal</a> verifică singur lanțul TX → K → RX și îți spune ce fir lipsește.</li>
          </ol>
          <p><b>J1:</b> ${b.j1}</p>
        </div>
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
          <p><b>Cablul:</b> adaptorul Fiat / Alfa / Lancia 3 pini → OBD2 intră în această mufă (testerul FiCOM cere același adaptor pentru Vespa și Piaggio). Cu el în scuter, faci pașii de mai sus direct pe mufa lui OBD2: masa pe 4 / 5, +12 V pe 16 (la unele cabluri pe 15), linia K pe 7.</p>
          <p>Schema exactă e în manualul de service al modelului tău, la instalația electrică („presa diagnosi” / „diagnostic connector”).</p>
          <p><b>MIU G4</b> (de ex. Beverly 400 HPE) comunică pe CAN, nu pe linia K, deci interfața asta nu îl acoperă.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Punere în funcțiune</div>
        <ol class="prose" style="padding-left:18px">
          <li>Scrie firmware-ul pe ESP32 (pagina <a href="#/firmware">Firmware</a>).</li>
          <li>Montează interfața după schemă și leagă-o la mufă. Scuterul pe cric central.</li>
          <li>Pune contactul (motorul poate fi oprit). LED-ul de pe placă clipește scurt la 2 s: interfața e pornită.</li>
          <li>Aici: <b>Conectare → Bluetooth → PiaggioMIU</b>. Întâi interfața se testează singură (câteva secunde): nivelul liniei K, comanda ESP32 → L9637D → linia K, ecoul a 16 octeți la 10400 baud și, cu divizorul montat, bateria. Dacă un pas nu trece, aplicația îți spune ce fir sau ce pin să verifici și nu mai caută MIU-ul. Rezultatul e în <a href="#/info">Info ECU</a>.</li>
          <li>Apoi firmware-ul încearcă singur variantele de protocol (KWP2000 fast init și 5 baud, adresele 0x10, 0x11, 0x12 și OBD). Prima dată poate dura până la ~30 s; varianta găsită se memorează.</li>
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
        <div style="margin-top:10px;color:var(--ink-1)">${ntc(b)}</div>
        <div class="prose">
          <p>O sondă NTC de 10 kΩ (B3950) între <b>${b.oil}</b> și masă și un rezistor de <b>2,2 kΩ</b> de la 3V3 la ${b.oil}. Condensatorul de 100 nF lângă placă filtrează zgomotul de la aprindere. O sondă cu un singur fir (carcasa la masă) merge direct: firul la ${b.oil}, carcasa pe motor.</p>
          <p>Tensiuni așteptate: 40 °C ≈ 2,33 V · 60 °C ≈ 1,75 V · 80 °C ≈ 1,21 V · 100 °C ≈ 0,79 V · 130 °C ≈ 0,42 V.${b.id === 'devkit' ? ' Zona precisă a ADC-ului ESP32 (≈ 0,15–2,45 V) acoperă astfel cam 35–150 °C, exact zona utilă pentru ulei.' : ''}</p>
          <p>Activezi senzorul în <a href="#/setari">Setări</a> › Senzor extern. Pentru altă sondă, treci R25 și Beta din fișa ei sau folosește modul liniar.</p>
          <p><b>Niciodată peste 3,3 V pe ${b.oil}.</b> Nu lega senzorul unui ceas de bord în paralel: le strici citirea amândurora.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Bordul</div>
        <div class="prose">
          <p>Pagina <a href="#/bord">Bord</a> arată ca bordul rotund al unui scuter: viteza cu ac și în cifre, turația și ceasul pe ecranul LCD, temperatura motorului și bateria în cele două semiluni de jos, plus martorii. Totul vine din date reale; ce lipsește apare cu „—”, nu inventat.</p>
          <ul>
            <li><b>Viteza</b>: de la MIU (sau OBD), dacă profilul o are. Altfel, din <b>GPS-ul telefonului</b>, dacă îl pornești în cardul Cursă. Din poziție se păstrează doar viteza: poziția nu se salvează și nu pleacă de pe telefon. Sursa apare în mijlocul ceasului (MIU / OBD / GPS).</li>
            <li><b>Martorul motorului</b> (portocaliu): MIU are o eroare activă acum (prezentă sau intermitentă) sau raportează martorul aprins. Codurile doar memorate nu-l aprind.</li>
            <li><b>Temperatura</b>: albastru sub 40 °C (motor rece, mergi ușor); roșu la eroarea de supraîncălzire raportată de MIU (P0217) sau peste pragul pus de tine în <a href="#/setari">Setări › Bord</a>, după manualul modelului. Aplicația nu inventează un prag.</li>
            <li><b>Bateria</b> (roșu): peste 15,2 V (supraîncărcare), sub 13 V la peste 4500 rot/min (nu încarcă) sau sub 12 V cu motorul oprit (descărcată), după pragurile din testul electric.</li>
            <li><b>ABS</b>: apare doar dacă scanarea modulelor (pagina Motocicletă) a găsit un ABS; se aprinde când acesta are o eroare activă.</li>
          </ul>
          <p>Erorile sunt explicate pe înțeles: cât de grav e (<i>Poți circula</i> / <i>Mergi la service curând</i> / <i>Nu forța motorul</i>), ce simți la condus, ce faci și ce verifici. Culoarea scuterului o alegi din bulinele de sub ceas.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Diagnoza întregii motociclete</div>
        <div class="prose">
          <p>Pagina <a href="#/moto">Motocicletă</a> merge dincolo de calculatorul de motor:</p>
          <ul>
            <li><b>Celelalte module de pe linia K.</b> Scanarea încearcă pe rând adresele 01–EF cu fast init (≈ 2 minute) și listează tot ce răspunde. Fiecare modul găsit (de exemplu ABS-ul, la modelele care îl au cu diagnoză pe linia K) își spune numele prin identificarea 1A, iar erorile lui se citesc și se șterg ca la MIU. Rolul (ABS, imobilizator, bord) e dedus doar din acest nume: adresele nu au o alocare publică sigură.</li>
            <li><b>Instalația electrică.</b> Cu divizorul R3 / R4 / C4 pe ${b.bat}, interfața măsoară bateria în repaus, scăderea la demaror (captură rapidă de 6 s, medii pe 20 ms) și încărcarea la ralanti și la ~5000 rot/min, cu verdicte după pragurile Yuasa și ale manualelor de service Piaggio / Vespa (sursele sunt în pagină).</li>
            <li><b>Raportul</b>: totul într-un text de copiat sau de descărcat, cu ce nu a fost verificat.</li>
          </ul>
          <p>Pe linia K e o singură sesiune odată: cât lucrezi cu alt modul, valorile live ale motorului se opresc, iar aplicația revine singură la motor la final sau când ieși din pagină.</p>
          <p>Dacă motocicleta are ABS cu diagnoză și nu apare la scanare, poate avea linia K pe alt pin sau pe altă mufă: vezi schema electrică a modelului. Modulele pe CAN (de exemplu MIU G4) și partea mecanică nu sunt acoperite.</p>
          <p>Calibrare: pune contactul, măsoară cu multimetrul la bornele bateriei și scrie valoarea în <a href="#/setari">Setări › Tensiune baterie</a>. Fără calibrare, abaterea vine din toleranța rezistențelor (1 %) și a ADC-ului ESP32.</p>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Depanare</div>
        <div class="prose">
          <h3>Nu găsesc „PiaggioMIU” la Bluetooth</h3>
          <p>Verifică alimentarea ESP32 (LED-ul). Folosește Chrome sau Edge (Android, Windows, macOS, Linux); pe iPhone, aplicația <b>Bluefy</b>. Pe Android activează Locația dacă sistemul o cere pentru Bluetooth.</p>
          <h3>Autotestul interfeței nu trece</h3>
          <p>Rezultatul pas cu pas e în <a href="#/info">Info ECU</a>, cu ce trebuie verificat la primul pas care nu trece; după reparație, apasă „Testează interfața”.</p>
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
            <li>Scanarea modulelor de pe linia K, sesiunea cu un al doilea modul (un ABS simulat la 0x28, cu erori), revenirea la motor, captura de tensiune la pornire și verdictele testului electric.</li>
            <li>Autotestul interfeței (linia K, bucla TX → RX, ecoul la 10400 baud), cu defecte simulate: lipsă 12 V, TX întrerupt, ecou greșit.</li>
            <li>Explicația fiecărui cod de eroare cunoscut (gravitate, efect, sfat) și starea lui (activ acum / memorat).</li>
            <li>Bordul: martorii și verdictul general pe datele simulatorului, viteza din GPS (locație simulată) și cursa.</li>
            <li>Codul firmware-ului se compilează pentru ESP32 DevKit și pentru Arduino Nano ESP32 la fiecare modificare.</li>
          </ul>
          <h3>De confirmat pe scuterul tău</h3>
          <ul>
            <li>Pinii mufei de diagnoză (pașii de mai sus).</li>
            <li>Varianta de protocol și adresa ECU (detectate automat la prima conectare).</li>
            <li>Ce identificatori 21 xx are MIU-ul tău și ce octet e fiecare valoare (asistentul din Învățare).</li>
            <li>Dacă senzorul de temperatură al motorului urmărește uleiul (motoare răcite cu aer).</li>
            <li>Ce alte module răspund pe linia K la modelul tău (scanarea din pagina Motocicletă) și pragurile de încărcare din manualul lui de service.</li>
          </ul>
        </div>
      </article>
      <article class="card s6"><div class="card-t">Siguranță</div>
        <div class="prose">
          <ul>
            <li>Experimentul de turație din Învățare se face <b>pe cricul central</b>: roata din spate se învârte.</li>
            <li>Nu folosi scanarea sau comenzile RAW în mers.</li>
            <li>Modul RAW expert (RAW!) poate modifica ECU-ul. Evită-l dacă nu știi exact ce trimiți.</li>
            <li>Siguranță de 1 A pe +12 V-ul interfeței, iar ${b.oil} și ${b.bat} niciodată peste 3,3 V (pe ${b.bat} doar prin divizorul 100 kΩ / 10 kΩ).</li>
            <li>Testul de încărcare la 5000 rot/min se face tot pe cricul central, cu roata din spate liberă.</li>
            <li>Interfața nu trimite nimic pe linia K până nu te conectezi din aplicație.</li>
          </ul>
        </div>
        <div class="note" style="margin-top:10px">${icon('help', 16)}<div>Codul sursă (firmware și aplicație), testele și documentația sunt în <a href="https://github.com/victorrgfxx-afk/piaggio-miu" target="_blank" rel="noopener">depozitul GitHub al proiectului</a> (README.md).</div></div>
      </article>
    </div>`;
    return {};
  },
};
