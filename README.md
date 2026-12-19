# Piaggio MIU — diagnoză pentru calculatorul Magneti Marelli MIU (scutere Piaggio / Vespa)

Interfață **ESP32 + L9637D** pe linia K și o **aplicație web** (PWA, găzduită pe GitHub Pages)
cu un **bord rotund ca al scuterului** (viteză, turație, temperatură, baterie, martori), date live,
citirea și ștergerea erorilor **explicate pe înțeles** și **diagnoza întregii motociclete**:
celelalte module de pe linia K (de ex. ABS-ul), bateria, demarorul și încărcarea, cu un raport la final.
Aplicația se conectează la interfață prin Bluetooth LE sau prin cablu USB și **își testează singură
interfața** la fiecare conectare.

**Aplicația:** https://victorrgfxx-afk.github.io/piaggio-miu/ (după activarea GitHub Pages, vezi
[Publicarea](#publicarea-aplicației-pe-github-pages)). Modul demo, fără interfață:
https://victorrgfxx-afk.github.io/piaggio-miu/?demo

> Proiect independent. Nu e afiliat cu Piaggio sau Magneti Marelli. Numele lor apar doar ca să spunem cu ce e compatibil.

## Pe scurt, cinstit

- MIU e calculatorul unui motor **atmosferic**. **Nu are turbo și nu are debitmetru (MAF)**: benzina o calculează
  din poziția clapetei și turație (plus presiunea din admisie, la versiunile care au senzor), cu corecții de
  temperatură și de la sonda lambda.
  Aplicația îți arată echivalentele reale (tabelul de mai jos), nu valori inventate.
- Formatul datelor live ale MIU (răspunsurile `21 xx`) **nu e publicat** de Piaggio sau de Marelli.
  De aceea aplicația le **descoperă** singură la prima conectare, iar un **asistent de învățare** îți arată în
  câteva minute ce octet e clapeta, turația, bateria și temperaturile. Profilul rezultat se salvează și
  se poate exporta.
- Erorile (citire și ștergere) folosesc serviciile standard KWP2000, cu variante de rezervă, deci nu au nevoie de învățare.
- Interfața e făcută pentru MIU-urile pe **linia K** (MIU, MIU G2, MIU G3). **MIU G4** (de ex. Beverly 400 HPE) comunică pe
  **CAN**, deci nu e acoperit.

## Ce face

**Bordul** (pagina de start), în stilul bordurilor rotunde ale scuterelor clasice:
- vitezometru cu ac și viteza în cifre; viteza vine de la MIU / OBD, iar dacă ECU-ul nu o dă, din **GPS-ul
  telefonului** (opțional; din poziție se păstrează doar viteza, poziția nu se salvează și nu pleacă de pe telefon);
- ecranul LCD cu turația (cifre și bargraf cu zonă roșie), ceasul și cursa; semilunile cu temperatura motorului și bateria;
- **martorii**, din date reale: motor (o eroare activă acum sau martorul raportat de MIU), temperatură (albastru sub
  40 °C; roșu la eroarea de supraîncălzire P0217 sau peste pragul pus de tine după manualul modelului — aplicația nu
  inventează un prag), baterie (supraîncărcare peste 15,2 V, „nu încarcă” sub 13 V la turație mare, descărcată sub
  12 V cu motorul oprit), ABS (doar dacă scanarea modulelor a găsit un ABS);
- **pe scurt**: un verdict pe înțeles („Totul în regulă”, „Mergi la service curând”, „Nu forța motorul”, „Oprește
  motorul”), martorii aprinși explicați, erorile active, motorul, bateria și cursa (distanță, timp în mers, medie, maximă);
- culoarea scuterului (verde mentă, bleu, bej, alb, roșu, bleumarin, negru) și scala vitezometrului (100–160 km/h).

**Autotestul interfeței** (`KTEST`), automat la fiecare conectare și din pagina Info ECU: nivelul liniei K în
repaus, comanda ESP32 → L9637D → linia K și revenirea ei, ecoul a 16 octeți la 10400 baud și, cu divizorul montat,
bateria. La primul pas care nu trece, aplicația spune exact ce fir sau ce pin să verifici și nu mai caută MIU-ul.

**Date live** (după ce profilul e învățat; fiecare valoare își arată sursa, de ex. `21 01 · octeții 0–1`):

| Ce ai cerut | Ce există la MIU | În aplicație |
|---|---|---|
| clapeta de accelerație | senzorul de poziție (TPS) | % clapetă, plus tensiunea senzorului (mV) și unghiul, dacă MIU le trimite |
| presiune turbo actuală vs specificată | nu există turbo | perechea reală „actual vs țintă”: **turația de ralanti reală față de cea cerută de MIU**, plus pasul motorului de ralanti și corecția lambda |
| debitmetru | nu există MAF | **timpul de injecție** (ms) și **factorul de umplere** al injectorului (%) |
| temperatura uleiului | senzor de temperatură a motorului (lichid de răcire la motoarele răcite cu lichid; montat pe motor la cele răcite cu aer) | temperatura motorului; pentru uleiul propriu-zis, un **senzor NTC propriu** pe intrarea analogică a ESP32 |
| turația | da | turometru cu zonă roșie și ținta de ralanti pe arc |
| altele | după model | avans, sonda lambda (mV, corecție, adaptare), aer admisie, baterie, presiune atmosferică, viteză, ore de funcționare, porniri, indicatorii de stare (motor pornit, clapetă închisă, buclă lambda, îmbogățire la rece, cut-off, sarcină maximă) |

**Erori:** citire KWP2000 (`18`, cu rezervă `17` și `13`) cu starea fiecărui cod (prezent, memorat,
intermitent, martor aprins, test neterminat), ștergere (`14`), plus erorile OBD dacă ECU-ul răspunde la OBD.
Codurile sunt afișate ca P/C/B/U (SAE J2012). Erorile se citesc automat la conectare.
Fiecare cod cunoscut e **explicat pe înțeles**: cât de grav e (*Poți circula* / *Mergi la service curând* /
*Nu forța motorul*), ce simți la condus, ce faci și ce verifici; un cod doar memorat apare „nu e activ acum”
(de obicei o mufă, un fir sau o masă). Pentru codurile specifice Piaggio (`P1xxx`) aplicația nu inventează
o gravitate. Pagina Erori are și codurile ledului imobilizatorului (1 / 2 / 3 clipiri).

**Diagnoza întregii motociclete** (pagina **Motocicletă**):
- **modulele de pe linia K:** scanarea încearcă pe rând adresele `01…EF` (fast init, ≈ 2 minute; opțional init
  la 5 baud pe o plajă aleasă) și listează tot ce răspunde. Pentru fiecare modul găsit: identificarea (`1A`),
  erorile (`18` / `17` / `13`) și ștergerea lor (`14`). Rolul (ABS, imobilizator, bord) e dedus doar din textul
  de identificare: adresele K-line nu au o alocare publică pe care să ne putem baza;
- **diagnoza completă** dintr-un buton: erorile MIU → scanarea → identificarea și erorile fiecărui modul →
  înapoi la citirea live a motorului;
- **testul instalației electrice** (cu divizorul opțional pe A1 / GPIO35): bateria în repaus, scăderea la demaror
  (captură de 6 s cu medii pe 20 ms), încărcarea la ralanti și la ~5000 rot/min, cu verdicte după pragurile
  Yuasa și ale manualelor de service Piaggio / Vespa (vezi [Surse](#surse));
- **raportul**: totul într-un text de copiat sau de descărcat, inclusiv ce nu a fost verificat.

Ce **nu** acoperă: partea mecanică (compresie, supape, variator, ambreiaj, frâne, anvelope, suspensii), modulele
de pe alt fir sau pe CAN (de ex. MIU G4) și testele de actuatori (nepublicate pentru MIU). Pe linia K e o
singură sesiune odată: cât lucrezi cu alt modul, valorile live ale motorului se opresc; aplicația revine
singură la motor.

**Aplicația mai are:**
- identificarea ECU (`1A 80…9F`: număr de piesă, hardware, software, VIN, dacă există);
- asistentul de învățare și un explorator de octeți cu editor de câmpuri (scală, decalaj, lungime, bit);
- grafice, jurnal și înregistrare CSV (cu valorile brute `21 xx` incluse);
- un Laborator: scanner `21 01…FE` și `1A 80…9F`, comenzi RAW, profiluri de protocol forțate, timpi P3/P4;
- instalarea firmware-ului din browser, funcționare offline, instalare ca aplicație, temă deschisă și închisă;
- **mod demo**: firmware-ul real, compilat în WebAssembly, rulează în browser cu un simulator MIU.

## Piese

| Piesă | Rol |
|---|---|
| **Arduino Nano ESP32** (ABX00083, ESP32-S3) sau ESP32 DevKit (ESP32-WROOM-32) | microcontrolerul (Bluetooth LE + USB); firmware-ul e același, pinii diferă |
| L9637D (SO-8) | transceiver pentru linia K |
| rezistor 510 Ω, de preferat 0,5 W | pull-up pe linia K (între K și VS) |
| diodă 1N4007 | protecție la inversarea polarității pe +12 V |
| 2 condensatoare 100 nF | decuplare VS și VCC |
| convertor buck reglabil (≥ 500 mA, intrare de cel puțin 28 V, de ex. LM2596) | alimentarea plăcii: 12 → 7,5 V pe VIN la Nano ESP32, 12 → 5 V pe 5V la DevKit |
| siguranță 1 A cu suport | pe +12 V, lângă mufa OBD2 |
| baretă cu 2 pini și jumper (J1) | întrerupe alimentarea plăcii când e legată la USB |
| cablu adaptor Fiat / Alfa / Lancia 3 pini → OBD2 (mamă) | legătura cu mufa de diagnoză a scuterului |
| mufă OBD2 tată cu fire libere | mufa interfeței (pinii 16, 7, 4 și 5) |
| opțional: sondă NTC 10 kΩ B3950, rezistor 2,2 kΩ, condensator 100 nF | temperatura uleiului (A0 pe Nano ESP32, GPIO34 pe DevKit) |
| opțional: rezistoare 100 kΩ și 10 kΩ (1 %), condensator 100 nF | tensiunea bateriei (A1 pe Nano ESP32, GPIO35 pe DevKit), pentru testul electric |

## Conexiuni

| L9637D | Se leagă la | Observații |
|---|---|---|
| 1 RX | **D2** (Nano ESP32) · **GPIO16** (DevKit) | cu VCC = 3,3 V iese la 3,3 V, deci nu trebuie adaptor de nivel |
| 2 LO | — | neconectat |
| 3 VCC | **3V3** al plăcii | plus 100 nF la masă, lângă cip |
| 4 TX | **D3** (Nano ESP32) · **GPIO17** (DevKit) | intrare de la placă |
| 5 GND | masă comună | GND al plăcii, buck și masa scuterului |
| 6 K | **pinul K al mufei de diagnoză** | plus rezistorul de 510 Ω între K și VS |
| 7 VS | +12 V prin 1N4007 | plus 100 nF la masă; siguranță de 1 A pe +12 V |
| 8 LI | — | neconectat |

- **+12 V:** pinul 16 al mufei OBD2 → siguranța de 1 A → 1N4007 (banda spre interfață) → „+12 V protejat”:
  L9637D pin 7, rezistorul de 510 Ω, condensatorul de pe VS și intrarea convertorului. La unele cabluri Fiat,
  +12 V vine pe pinul 15 în loc de 16: atunci folosești firul 15.
- **Linia K:** pinul 7 al mufei OBD2 → L9637D pin 6. **Masa:** pinii 4 și 5 → masa comună.
- **Placa** se alimentează din convertorul buck, prin jumperul J1:
  - **Arduino Nano ESP32** pe pinul **VIN**, cu buck-ul reglat la **7,5 V** înainte. Nano ESP32 nu are intrare
    de 5 V: VBUS e doar ieșire de la USB, iar fișa tehnică dă 7 V ca tensiune tipică pe VIN.
  - **ESP32 DevKit** pe pinul **5V / VIN**, cu buck-ul reglat la **5,0 V** înainte.
  - Scoate J1 când legi placa la USB, ca să fie o singură sursă odată (la DevKit, Espressif o cere explicit).
- **Alți pini?** Îi schimbi în `firmware/PiaggioMIU/config.h`, separat pentru fiecare placă (de ex. un DevKit cu
  modul WROVER are GPIO16/17 ocupați).
- **Rezistorul de 0,5 W:** dacă linia K ajunge din greșeală la masă, prin el trec ~27 mA la 14 V,
  adică ~0,4 W. Un rezistor de 0,25 W s-ar supraîncălzi.
- La fiecare conectare, firmware-ul verifică singur lanțul TX → K → RX și îți spune în Jurnal ce fir lipsește.

Schema completă, de la mufa scuterului la placă (pentru Nano ESP32 sau DevKit, după placa aleasă în Setări), cu tabelul tuturor firelor și verificarea dinaintea primei
porniri, e în aplicație, la [Ajutor](https://victorrgfxx-afk.github.io/piaggio-miu/#/ajutor).

### Mufa de diagnoză

La Vespa / Piaggio cu MIU pe linia K e o **mufă neagră cu 3 pini**, de obicei lângă baterie sau sub șa
(la Beverly 300ie: sub șa, lângă baterie). Pinii sunt **+12 V**, **masă** și **linia K**. Ordinea lor nu e
aceeași în toate sursele, așa că o verifici o dată cu multimetrul:

1. Contactul oprit, interfața deconectată. Ohmmetrul între fiecare pin și minusul bateriei: pinul cu ≈ 0 Ω e **masa**.
2. Voltmetrul între ceilalți doi pini și masă: cel cu tensiunea bateriei e **+12 V**. Dacă are tensiune și
   cu cheia scoasă, e +12 V permanent.
3. Pinul rămas e **linia K**. Cu contactul pus poate arăta o tensiune sau aproape 0 V; ambele pot fi normale.
4. După montaj, cu interfața legată și contactul pus, linia K stă la ≈ 11–12 V în repaus.

**Cablul:** un adaptor Fiat / Alfa / Lancia 3 pini → OBD2 (mamă) intră în această mufă (testerul FiCOM cere
același adaptor pentru Vespa și Piaggio). Interfața are o mufă OBD2 tată cu fire libere: 16 = +12 V, 7 = K,
4 + 5 = masă. Culorile firelor nu sunt standard: le găsești cu ohmmetrul după numerele de pe fața mufei.

Schema exactă e în manualul de service al modelului tău, la instalația electrică
(„presa diagnosi” / „diagnostic connector”).

**Alimentare:** dacă +12 V de pe mufă e permanent, interfața consumă și cu scuterul oprit. Scoate-o după
folosire sau alimenteaz-o de pe un +12 V care vine doar pe contact.

### Senzor de ulei propriu (opțional)

Sondă NTC 10 kΩ (B3950) între pinul senzorului (**A0** pe Nano ESP32, **GPIO34** pe DevKit) și masă, rezistor
de **2,2 kΩ** de la 3V3 la același pin și un condensator de 100 nF între pin și masă, lângă placă (filtrează
zgomotul de la aprindere). O sondă cu un
singur fir (carcasa la masă) merge direct.

Tensiuni așteptate (calculate cu ecuația Beta): 40 °C ≈ 2,33 V · 60 °C ≈ 1,75 V · 80 °C ≈ 1,21 V ·
100 °C ≈ 0,79 V · 130 °C ≈ 0,42 V. Pe ESP32 clasic, zona precisă a ADC-ului la atenuarea de 11 dB
(≈ 0,15–2,45 V) acoperă astfel cam 35–150 °C. Prin sondă trec cel mult ~1,4 mA, deci încălzirea proprie e neglijabilă.

Senzorul se activează în aplicație: **Setări → Senzor extern → NTC**. Pentru altă sondă treci R25 și Beta
din fișa ei, iar pentru un senzor cu ieșire în tensiune folosești modul liniar (`a × mV + b`).
**Pinul senzorului (A0 / GPIO34) nu suportă mai mult de 3,3 V.**

### Tensiunea bateriei (opțional, pentru testul electric)

Divizor de pe **+12 V-ul de după siguranță, înainte de diodă** (ca să măsori bateria fără căderea de ≈ 0,7 V a
diodei): **R3 100 kΩ** de la +12 V la pinul divizorului (**A1** pe Nano ESP32, **GPIO35** pe DevKit), **R4 10 kΩ**
și **C4 100 nF** de la același pin la masă, lângă placă. Raportul e 11: 12,6 V → ≈ 1,15 V pe pin; pe ESP32 clasic,
domeniul precis al ADC-ului (până la 2450 mV) ajunge până la ≈ 27 V.
Prin divizor trec ≈ 0,12 mA.

Se activează în aplicație: **Setări → Tensiune baterie → Divizor montat** (interfața ține minte setarea).
Pentru precizie, măsoară cu multimetrul la bornele bateriei și scrie valoarea la „Calibrare”: fără ea, abaterea
vine din toleranța rezistențelor și a ADC-ului. **Pinul divizorului (A1 / GPIO35) nu suportă mai mult de 3,3 V**:
leagă-l la +12 V doar prin divizor.

## Firmware

Ai trei variante. Toate pornesc de la aceleași surse, `firmware/PiaggioMIU/`.

1. **Din browser**, pe pagina **Firmware** a aplicației publicate, **doar pentru ESP32 DevKit** (ESP32 clasic).
   - Merge în Chrome sau Edge pe calculator, cu ESP32 legat prin USB.
   - Folosește ESP Web Tools, încărcat de pe unpkg.com, deci are nevoie de internet.
   - Arduino Nano ESP32 are alt cip (ESP32-S3) și se încarcă prin DFU: pentru el folosești Arduino IDE.
2. **Arduino IDE:**
   1. Preferences → Additional boards manager URLs:
      `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
   2. Boards Manager → **esp32 by Espressif Systems**, versiunea **3.2.0** (cea compilată în CI).
   3. Library Manager → **NimBLE-Arduino** **2.6.0**.
   4. Placa:
      - **Arduino Nano ESP32** (din pachetul esp32), cu **Tools → Pin Numbering → By GPIO number (legacy)**.
        Cu esp32 3.2.0, varianta implicită „By Arduino pin” nu compilează nici exemplul Blink
        ([firul de pe forumul Arduino](https://forum.arduino.cc/t/esp32-core-3-2-0-gives-many-compile-errors-with-by-arduino-pin-setting/1374758)).
        Upload-ul merge prin DFU; dacă placa nu e găsită, apasă RST de două ori (LED-ul verde pulsează încet).
      - **ESP32 Dev Module** pentru DevKit, cu schema de partiții implicită.
   5. Deschide `firmware/PiaggioMIU/PiaggioMIU.ino`, apoi Upload. În Serial Monitor (115200, New Line),
      `HELLO` răspunde cu versiunea și placa (`"board":"Arduino Nano ESP32"`).
3. **arduino-cli**, exact ca în CI. Fiecare comandă separat:

```bash
arduino-cli core install esp32:esp32@3.2.0 --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
```

```bash
arduino-cli lib install "NimBLE-Arduino@2.6.0"
```

Pentru Arduino Nano ESP32:

```bash
arduino-cli compile --fqbn esp32:esp32:nano_nora:PinNumbers=byGPIONumber --upload -p /dev/ttyACM0 firmware/PiaggioMIU
```

Pentru ESP32 DevKit:

```bash
arduino-cli compile --fqbn esp32:esp32:esp32 --upload -p /dev/ttyUSB0 firmware/PiaggioMIU
```

Firmware-ul ocupă pe Arduino Nano ESP32 **664 838 octeți (21 %)** din 3 145 728 de program și
**54 364 octeți (16 %)** din 327 680 de RAM, iar pe ESP32 DevKit **663 606 octeți (50 %)** din 1 310 720 și
**37 996 octeți (11 %)** din 327 680.

## Publicarea aplicației pe GitHub Pages

Workflow-ul `.github/workflows/ci.yml` rulează la fiecare push:
- testele (firmware pe PC și aplicația);
- nucleul demo, compilat în WebAssembly;
- compilarea firmware-ului pentru ESP32 DevKit și Arduino Nano ESP32, plus imaginea unică `PiaggioMIU.merged.bin`
  (DevKit), pentru instalarea din browser.

De pe ramura **`main`** publică aplicația pe GitHub Pages, cu firmware-ul compilat inclus.

**O singură dată:** **Settings → Pages → Build and deployment → Source: GitHub Actions**, apoi
**Actions → CI → Run workflow**. Pe un cont GitHub gratuit, Pages merge doar pe un repo **public**.
Până atunci, jobul „GitHub Pages activat?” îți arată exact acest pas și nu publică nimic; restul verificărilor
rulează normal.

Aplicația va fi la `https://victorrgfxx-afk.github.io/piaggio-miu/`. O poți instala ca aplicație din meniul
browserului: Instalează / Adaugă pe ecranul de start.

**Alături de alte aplicații.** Toate site-urile GitHub Pages ale unui cont împart domeniul
`victorrgfxx-afk.github.io` (de ex. Patrol DDE, din alt repo). Piaggio MIU nu se încurcă cu ele:
- service worker-ul răspunde doar în folderul `/piaggio-miu/`;
- cache-ul are prefixul `pmiu-`, iar setările, profilurile și baza de date au prefixul `pmiu`;
- dacă alegi din greșeală altă interfață Bluetooth sau USB, aplicația o recunoaște după nume și se
  deconectează fără să-i trimită vreo comandă.

## Punere în funcțiune

1. Scrie firmware-ul pe ESP32.
2. Montează interfața și leag-o la mufa de diagnoză. Scuterul pe cric central.
3. Pune contactul (motorul poate fi oprit). LED-ul de pe placă clipește scurt la 2 s: interfața e pornită.
4. În aplicație: **Conectare → Bluetooth → PiaggioMIU**.
   - **Browsere:** Chrome sau Edge pe Android, Windows, macOS și Linux; pe iPhone, aplicația Bluefy.
   - Firmware-ul încearcă singur variantele: KWP2000 cu fast init și cu init la 5 baud, adresele 0x10,
     0x11, 0x12 și adresa OBD 0x33, apoi o a doua trecere cu P4 = 6 ms (pentru ECU-urile care nu acceptă
     octeții testerului lipiți). Prima dată poate dura până la ~30 s.
     Varianta găsită se memorează.
   - Întâi interfața se testează singură (câteva secunde): linia K, comanda TX → RX prin L9637D, ecoul la
     10400 baud și bateria. Dacă un pas nu trece, aplicația îți spune ce să verifici (pagina Info ECU).
5. Aplicația citește identificarea ECU și erorile. Dacă MIU-ul nu e cunoscut, scanează singură
   identificatorii `21 01…FE` (cam un minut).
6. **Învățare → Asistent:** patru experimente (clapetă, turație, baterie, temperaturi). Fiecare îți spune ce
   să faci și îți propune octeții potriviți, cu valoarea live alături; „Folosește” îl salvează în profil.
   Clapeta și bateria durează câteva secunde, turația ~20 s (pe cric central: roata din spate se învârte),
   temperaturile 3–5 minute de la pornirea la rece.
7. Exportă profilul (Învățare sau Setări): îl poți reîncărca oricând sau îl poți da altcuiva cu același MIU.

## Depanare

- **Nu apare „PiaggioMIU” la Bluetooth:** verifică alimentarea (LED-ul). Pe Android activează Locația, dacă
  sistemul o cere pentru Bluetooth.
- **Autotestul interfeței nu trece:** în Info ECU vezi fiecare pas, cu ce trebuie verificat la primul care
  nu trece; după reparație apasă „Testează interfața”.
- **„TX nu se vede pe RX”** (autotest, în Jurnal): verifică L9637D pin 3 = 3,3 V, pin 7 ≈ 12 V, pin 5 la masă
  și firele TX/RX (neinversate).
- **„Linia K e blocată LOW”:** linia K e la masă. Ai ales pinul de masă al mufei, lipsește +12 V pe VS sau
  lipsește rezistorul de 510 Ω.
- **„ECU MIU nu răspunde pe linia K”:** contactul pus? Firul K pe pinul corect? Masă comună? În Laborator
  poți forța pe rând o variantă de protocol.
- **„ECU a răspuns la init dar nu și la cereri”:** firmware-ul reîncearcă singur cu P4 = 6 ms. Dacă tot nu
  merge, în Laborator pune P4 = 8–10 ms și P3 = 55 ms.
- **Ștergerea erorilor refuzată (NRC 22):** oprește motorul, lasă doar contactul pus și reîncearcă. Un defect
  încă prezent reapare imediat după ștergere: întâi repari, apoi ștergi.
- **Valori cu „—”:** profilul nu le are mapate încă. Folosește asistentul sau editorul din Învățare.

## Ce e verificat și ce verifici tu o dată

**Verificat automat** (în CI, la fiecare push):
- **Teste host C++:** 472 de verificări pe codul firmware-ului, cu sanitizere (ASan + UBSan). Acoperă:
  - fast init și init la 5 baud, toate formatele de antet KWP2000, ecoul L9637D, reîncercările,
    „response pending” (NRC 0x78) și „busy” (NRC 0x21), keep-alive (`3E`), pierderea și refacerea legăturii;
  - erorile KWP2000 (`18` / `17` / `13`) cu starea fiecărui cod, ștergerea (`14`), erorile OBD;
  - citirea ciclică `21 xx` cu identificatori rapizi și lenți, scannerul și identificarea `1A`;
  - autotestul liniei K și comanda `KTEST` (cu defecte simulate: linie la masă, TX întrerupt, ecou greșit);
  - scanarea modulelor (`MODSCAN`, cu un al doilea modul simulat pe linie), sesiunea cu alt modul
    (`CONNECT @28`: identificare, erori, ștergere), revenirea la motor, captura de tensiune la pornire (`VCAP`).
- **Teste JavaScript:** 42 de teste. Acoperă decodarea câmpurilor și profilurile, importul și exportul,
  algoritmii de învățare pe date sintetice cu zgomot, erorile și NRC-urile, planificatorul de citire, lista
  offline a service worker-ului, independența față de alte aplicații de pe același domeniu și protecția la
  interfața greșită. Includ teste cap-coadă în care firmware-ul real,
  compilat în WebAssembly, discută cu simulatorul MIU: conectare, identificare, descoperire `21 xx`,
  toate cele patru experimente ale asistentului, citirea și ștergerea erorilor, diagnoza completă cu un ABS
  simulat (cod `C1021`), oprirea scanării și cei patru pași ai testului electric, cu raportul, autotestul
  interfeței cu defecte simulate, explicația fiecărui cod de eroare cunoscut, martorii și verdictul bordului,
  viteza din GPS (Geolocation simulat) și cursa.
- **Compilarea firmware-ului** pentru ESP32: arduino-cli, nucleu esp32 3.2.0, NimBLE-Arduino 2.6.0, fără
  avertismente în codul proiectului.
- Aplicația a fost verificată și în Chromium: toate paginile, pe desktop și pe telefon, modul demo,
  funcționarea offline, inclusiv alături de altă aplicație publicată pe același domeniu.

**De confirmat pe scuterul tău:**
- pinii mufei de diagnoză (pașii de mai sus);
- varianta de protocol și adresa ECU (detectate automat la prima conectare);
- ce identificatori `21 xx` are MIU-ul tău și ce octet e fiecare valoare (asistentul din Învățare);
- dacă senzorul de temperatură al motorului urmărește uleiul (la motoarele răcite cu aer);
- ce alte module răspund pe linia K la modelul tău și pragurile de încărcare din manualul lui de service.

Simulatorul din modul demo folosește o hartă **inventată** (profilul „Simulator demo”), ca să poți încerca
aplicația. Ea nu corespunde unui MIU real și nu se aplică automat pe un ECU adevărat. La fel, ABS-ul simulat
de la adresa 0x28 există doar în demo: pe motocicleta ta, scanarea arată modulele ei reale.

## Siguranță

- Experimentul de turație și testul de încărcare la 5000 rot/min se fac pe **cricul central**.
- Nu folosi scanarea sau comenzile RAW în mers.
- Modul RAW expert (`RAW!`) poate modifica ECU-ul. Folosește-l doar dacă știi exact ce trimiți.
- Siguranța de 1 A pe +12 V-ul interfeței; pinii senzorului și ai divizorului (A0 / A1 pe Nano ESP32, GPIO34 /
  GPIO35 pe DevKit) niciodată peste 3,3 V (pinul bateriei doar prin divizor).
- Interfața nu trimite nimic pe linia K până nu te conectezi din aplicație.

## Pentru dezvoltare

Teste locale. Ai nevoie de `make`, `g++`, `clang`, `lld` și Node 22:

```bash
make -C tests/host run
```

```bash
bash tools/wasm/build.sh
```

```bash
node --test "tests/js/*.test.mjs"
```

Aplicația local, în modul demo:

```bash
python3 -m http.server 8000 -d docs
```

Apoi deschide `http://localhost:8000/?demo`.

Structura:
- `firmware/PiaggioMIU/` — sketch-ul Arduino:
  - linia K (fast init, 5 baud, KWP2000, autotest): `kline.*`;
  - logica de diagnoză (comenzi JSON, citire ciclică, erori, scanner, identificare): `diag.*`;
  - simulatorul MIU pentru demo și teste: `ecusim.*`;
  - Bluetooth (Nordic UART) și UART: `platform_esp32.*`;
  - pinii și numele: `config.h`.
- `docs/` — aplicația web, fără pas de build:
  - logica (sesiune, profiluri, învățare, asistent, module, test electric, raport, autotest, bord, GPS, cursă),
    testată în Node: `docs/js`;
  - pagini: `docs/js/views`;
  - nucleul demo: `docs/wasm/piaggio_miu.wasm`.
- `tools/wasm/build.sh` și `tools/wasm/demo.cpp` — firmware-ul în WebAssembly.
- `tests/host/` (C++) și `tests/js/` (JavaScript) — testele.
- `.github/workflows/ci.yml` — testele, compilarea și publicarea.

Protocolul dintre aplicație și interfață e JSON pe linii, prin Bluetooth (Nordic UART) sau USB (115200).
Comenzi: `HELLO`, `KTEST` (autotestul interfeței), `CONNECT [K|S|A]`, `CONNECT @xx` (alt modul, adresa 01…EF), `DISCONNECT`,
`POLL L=01,02 l=03 A=1`, `STOP`, `DTC`, `CLEAR`, `INFO`, `SCAN L|I de la până la`, `MODSCAN [F|S] [de la] [până la]`,
`VCAP [ms]` / `VCAP STOP`, `CFG cheie=valoare…` (ex. `CFG vb=1` pentru intrarea de tensiune),
`RAW <hex>` (doar servicii de citire), `RAW! <hex>`. Răspunsurile din sesiunea cu alt modul poartă `"m":"xx"`.

## Surse

- ISO 14230 (KWP2000) și ISO 9141-2: inițializarea, antetele, timpii P1–P4, serviciile `10`, `13`, `14`,
  `17`, `18`, `1A`, `21`, `3E`, `82` și codurile de răspuns negativ.
- SSF 14230-3 (implementarea suedeză a KWP2000): numele opțiunilor de identificare `1A 80…9F`.
- SAE J2012 (codurile de eroare) și SAE J1979 (OBD).
- ST L9637, fișa tehnică (DocID 1765): pinii, VCC alimentat de la 3 V, pull-up-urile interne, protecția liniei K.
- Espressif, ESP-IDF: domeniul ADC-ului ESP32 la atenuarea de 11 dB (150–2450 mV).
- Testul electric: Yuasa, [Installation, testing and maintenance](https://www.yuasaeurope.com/info/motorcycle-and-powersport/installation-testing-and-maintenance/)
  (tensiunea de repaus a bateriilor AGM); RevZilla, [How to test a motorcycle battery](https://www.revzilla.com/common-tread/how-to-test-a-motorcycle-battery)
  (≥ 9,6 V la demaror); manualele de service Piaggio / Vespa pentru încărcarea la ~5000 rot/min:
  [Vespa LX 2012](https://www.manualslib.com/manual/1050145/Vespa-Lx-2012.html?page=84),
  [Piaggio X9 — regulatorul](https://www.manualslib.com/manual/1166357/Piaggio-X9.html?page=121) și
  [tensiunea de încărcare](https://www.manualslib.com/manual/1166357/Piaggio-X9.html?page=125),
  [Vespa LX 50 — cu luminile aprinse](https://www.manualslib.com/manual/814249/Vespa-Lx-50.html?page=52).
- Erorile: codurile MIU văzute pe motociclete cu MIU (Moto Guzzi V7 / V9, [guzzitech](https://www.guzzitech.com/forums/threads/13-v7-v9-miu-ecu-error-codes.12522/));
  strategia alfa-N a MIU (clapeta și turația ca intrări principale): documentația Piaggio de instruire pentru
  [MIU G3](https://steelbytes.com/vespadocs/BINs%20and%20XDFs/docs/MIUG3%20info.pdf); codurile ledului imobilizatorului:
  [manualul de service Vespa GTS 250 i.e.](https://www.manualslib.com/manual/986099/Vespa-Gts-250-I-E.html?page=81).
- GPS: specificația W3C [Geolocation](https://www.w3.org/TR/geolocation/) (`coords.speed` în m/s, `accuracy` în metri).
- Espressif, ghidul ESP32-DevKitC: placa se alimentează dintr-o singură sursă odată (USB, pinul 5V sau pinul 3V3).
- Arduino Nano ESP32: [fișa tehnică ABX00083](https://docs.arduino.cc/resources/datasheets/ABX00083-datasheet.pdf)
  (VIN, VBUS doar ieșire, pinii) și [manualul plăcii](https://docs.arduino.cc/tutorials/nano-esp32/cheat-sheet/)
  (pinii, modul de încărcare cu dublu RST); pachetul esp32 3.2.0, `boards.txt` (`nano_nora`: încărcare prin DFU,
  `PinNumbers`, DTR și RTS active în Serial Monitor).
- TinyUSB, [cdc_device.c](https://github.com/hathach/tinyusb/blob/master/src/class/cdc/cdc_device.c): portul USB
  al plăcii Nano trimite date doar cât DTR e activ, de aceea aplicația îl lasă activ.
- Cablul Fiat 3 pini → OBD2 pentru Vespa / Piaggio: FiCOM (obdtester.com), listele ECU-urilor Vespa și Piaggio.
- Mufa cu 3 pini și locul ei: cablurile Marelli cu 3 pini pentru Piaggio / Vespa (de ex. Dimsport F32GN042B),
  fișa Carpedia pentru Beverly 300ie; MIU G3 pe linia K: Diagcode; MIU G4 pe CAN: aplicația Vespa Diag.
