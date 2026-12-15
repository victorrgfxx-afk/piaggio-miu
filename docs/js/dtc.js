// Coduri de eroare MIU. MIU raporteaza codurile in formatul SAE J2012 (2 octeti: P0120 = 01 20) urmate
// de octetul de stare KWP2000 (statusOfDTC, ISO 14230-3):
//   bit 7    martor (MIL) aprins pentru acest cod
//   bit 6-5  00 fara defect acum · 01 memorat, nu e prezent acum · 10 intermitent · 11 prezent acum
//   bit 4    1 = testul nu s-a terminat inca in acest ciclu
//   bit 3-0  simptom: 1 peste prag maxim · 2 sub prag minim · 4 lipsa semnal · 8 semnal invalid

export function obdCode(hex4) {
  const v = parseInt(hex4, 16);
  const sys = 'PCBU'[(v >> 14) & 3];
  const d1 = (v >> 12) & 3;
  return `${sys}${d1}${(v & 0xfff).toString(16).toUpperCase().padStart(3, '0')}`;
}

// Definitii SAE J2012 (coduri generice) relevante pentru injectia unui scuter (monocilindru 4T).
// part = componenta, pe scurt; tip = ce verifici intai.
export const OBD_TEXT = {
  P0030: { t: 'Încălzire sondă lambda (B1S1) — circuit comandă', part: 'sondă lambda', tip: 'Rezistența încălzitorului sondei (tipic câțiva ohmi, 3–15 Ω la rece) și alimentarea de 12 V la mufa sondei.' },
  P0031: { t: 'Încălzire sondă lambda (B1S1) — circuit, semnal scăzut', part: 'sondă lambda' },
  P0032: { t: 'Încălzire sondă lambda (B1S1) — circuit, semnal ridicat', part: 'sondă lambda' },
  P0100: { t: 'Debitmetru aer (MAF) — circuit', part: 'debitmetru' },
  P0105: { t: 'Senzor presiune absolută admisie / atmosferică — circuit', part: 'senzor presiune', tip: 'Mufa și furtunul senzorului de presiune (dacă modelul îl are); alimentarea de 5 V de la MIU.' },
  P0106: { t: 'Senzor presiune admisie / atmosferică — plajă/funcționare', part: 'senzor presiune' },
  P0107: { t: 'Senzor presiune admisie / atmosferică — semnal scăzut', part: 'senzor presiune' },
  P0108: { t: 'Senzor presiune admisie / atmosferică — semnal ridicat', part: 'senzor presiune' },
  P0110: { t: 'Senzor temperatură aer admisie — circuit', part: 'senzor temperatură aer', tip: 'Mufa senzorului din cutia de filtru / corpul clapetei; rezistența NTC scade cu temperatura.' },
  P0111: { t: 'Senzor temperatură aer admisie — plajă/funcționare', part: 'senzor temperatură aer' },
  P0112: { t: 'Senzor temperatură aer admisie — semnal scăzut', part: 'senzor temperatură aer' },
  P0113: { t: 'Senzor temperatură aer admisie — semnal ridicat', part: 'senzor temperatură aer' },
  P0115: { t: 'Senzor temperatură motor — circuit', part: 'senzor temperatură motor', tip: 'Mufa senzorului de pe chiulasă (la motoarele răcite cu lichid, de lângă termostat). NTC: rezistența scade cu temperatura.' },
  P0116: { t: 'Senzor temperatură motor — plajă/funcționare', part: 'senzor temperatură motor' },
  P0117: { t: 'Senzor temperatură motor — semnal scăzut', part: 'senzor temperatură motor' },
  P0118: { t: 'Senzor temperatură motor — semnal ridicat', part: 'senzor temperatură motor' },
  P0119: { t: 'Senzor temperatură motor — intermitent', part: 'senzor temperatură motor' },
  P0120: { t: 'Senzor poziție clapetă (TPS) — circuit', part: 'senzor clapetă', tip: 'Mufa senzorului de pe corpul clapetei, alimentarea de 5 V și masa senzorului; tensiunea trebuie să crească lin la rotirea mânerului.' },
  P0121: { t: 'Senzor poziție clapetă — plajă/funcționare', part: 'senzor clapetă' },
  P0122: { t: 'Senzor poziție clapetă — semnal scăzut', part: 'senzor clapetă' },
  P0123: { t: 'Senzor poziție clapetă — semnal ridicat', part: 'senzor clapetă' },
  P0125: { t: 'Temperatură motor insuficientă pentru reglarea în buclă închisă', part: 'termostat / senzor temperatură' },
  P0130: { t: 'Sondă lambda (B1S1) — circuit', part: 'sondă lambda', tip: 'Mufa sondei de pe evacuare, firul de semnal și masa; o sondă bună oscilează 0,1–0,9 V la ralanti, cu motorul cald.' },
  P0131: { t: 'Sondă lambda (B1S1) — tensiune scăzută', part: 'sondă lambda' },
  P0132: { t: 'Sondă lambda (B1S1) — tensiune ridicată', part: 'sondă lambda' },
  P0133: { t: 'Sondă lambda (B1S1) — răspuns lent', part: 'sondă lambda' },
  P0134: { t: 'Sondă lambda (B1S1) — nicio activitate', part: 'sondă lambda' },
  P0135: { t: 'Încălzire sondă lambda (B1S1) — circuit', part: 'sondă lambda' },
  P0170: { t: 'Corecție amestec (bancul 1)', part: 'amestec', tip: 'Aer fals la galerie, presiune pompă combustibil, injector murdar.' },
  P0171: { t: 'Amestec prea sărac (bancul 1)', part: 'amestec', tip: 'Aer fals (garnitura galeriei/corpului clapetei), filtru/pompă combustibil, injector.' },
  P0172: { t: 'Amestec prea bogat (bancul 1)', part: 'amestec', tip: 'Injector care picură, presiune combustibil prea mare, filtru de aer îmbâcsit.' },
  P0195: { t: 'Senzor temperatură ulei — circuit', part: 'senzor temperatură ulei' },
  P0196: { t: 'Senzor temperatură ulei — plajă/funcționare', part: 'senzor temperatură ulei' },
  P0197: { t: 'Senzor temperatură ulei — semnal scăzut', part: 'senzor temperatură ulei' },
  P0198: { t: 'Senzor temperatură ulei — semnal ridicat', part: 'senzor temperatură ulei' },
  P0201: { t: 'Injector cilindrul 1 — circuit / întrerupt', part: 'injector', tip: 'Mufa injectorului; rezistența bobinei injectorului (tipic 12–16 Ω la injectoarele de impedanță mare).' },
  P0230: { t: 'Pompă combustibil — circuit primar', part: 'pompă combustibil', tip: 'Releul și siguranța pompei, mufa pompei din rezervor.' },
  P0231: { t: 'Pompă combustibil — circuit secundar, semnal scăzut', part: 'pompă combustibil' },
  P0232: { t: 'Pompă combustibil — circuit secundar, semnal ridicat', part: 'pompă combustibil' },
  P0261: { t: 'Injector cilindrul 1 — circuit, semnal scăzut', part: 'injector' },
  P0262: { t: 'Injector cilindrul 1 — circuit, semnal ridicat', part: 'injector' },
  P0300: { t: 'Rateuri aleatorii / multiple detectate', part: 'aprindere / amestec' },
  P0301: { t: 'Rateuri detectate — cilindrul 1', part: 'aprindere / amestec', tip: 'Bujia, fișa și bobina; apoi injectorul și compresia.' },
  P0320: { t: 'Intrare turație motor (aprindere) — circuit', part: 'senzor turație' },
  P0322: { t: 'Intrare turație motor (aprindere) — lipsă semnal', part: 'senzor turație' },
  P0335: { t: 'Senzor poziție arbore cotit (turație) — circuit', part: 'senzor turație', tip: 'Senzorul inductiv de lângă volantul magnetic (pick-up): mufa, rezistența bobinei și distanța față de volant.' },
  P0336: { t: 'Senzor poziție arbore cotit — plajă/funcționare', part: 'senzor turație' },
  P0337: { t: 'Senzor poziție arbore cotit — semnal scăzut', part: 'senzor turație' },
  P0338: { t: 'Senzor poziție arbore cotit — semnal ridicat', part: 'senzor turație' },
  P0339: { t: 'Senzor poziție arbore cotit — intermitent', part: 'senzor turație' },
  P0340: { t: 'Senzor poziție ax cu came — circuit', part: 'senzor ax cu came' },
  P0350: { t: 'Bobină de inducție — circuit primar/secundar', part: 'bobină' },
  P0351: { t: 'Bobină de inducție A — circuit primar/secundar', part: 'bobină', tip: 'Mufa bobinei, alimentarea de 12 V și rezistența primarului/secundarului.' },
  P0217: { t: 'Supraîncălzire motor (lichid de răcire)', part: 'răcire', tip: 'Nivelul lichidului de răcire, ventilatorul radiatorului (pornește la cald?), termostatul și senzorul de temperatură.' },
  P0219: { t: 'Turație motor peste limită (supraturare)', part: 'turație' },
  P0443: { t: 'Electrovalvă purjare canistră (EVAP) — circuit', part: 'canistră' },
  P0444: { t: 'Electrovalvă purjare canistră (EVAP) — circuit întrerupt', part: 'canistră' },
  P0445: { t: 'Electrovalvă purjare canistră (EVAP) — scurtcircuit', part: 'canistră' },
  P0480: { t: 'Ventilator 1 — circuit comandă', part: 'ventilator', tip: 'Releul și siguranța electroventilatorului radiatorului (modele răcite cu lichid).' },
  P0481: { t: 'Ventilator 2 — circuit comandă', part: 'ventilator' },
  P0500: { t: 'Senzor viteză vehicul A', part: 'senzor viteză' },
  P0501: { t: 'Senzor viteză vehicul A — plajă/funcționare', part: 'senzor viteză' },
  P0505: { t: 'Sistem control aer ralanti (stepper)', part: 'stepper ralanti', tip: 'Mufa motorașului pas-cu-pas de pe corpul clapetei; depuneri pe clapetă / canalul de by-pass.' },
  P0506: { t: 'Control ralanti — turație mai mică decât cea așteptată', part: 'stepper ralanti' },
  P0507: { t: 'Control ralanti — turație mai mare decât cea așteptată', part: 'stepper ralanti', tip: 'Aer fals, cablul de accelerație prea întins, clapeta nu închide complet.' },
  P0508: { t: 'Control aer ralanti — circuit, semnal scăzut', part: 'stepper ralanti' },
  P0509: { t: 'Control aer ralanti — circuit, semnal ridicat', part: 'stepper ralanti' },
  P0511: { t: 'Control aer ralanti — circuit', part: 'stepper ralanti' },
  P0512: { t: 'Comandă demaror (cerere pornire) — circuit', part: 'demaror', tip: 'Butonul de pornire, contactele frânelor (demarorul pornește doar cu o manetă de frână trasă) și cablajul până la calculator.' },
  P0513: { t: 'Cheie imobilizator nerecunoscută', part: 'imobilizator', tip: 'Folosește cheia programată pentru scuterul tău; o cheie nouă se programează la service. Ledul imobilizatorului de pe bord clipește un cod (vezi mai jos).' },
  P0560: { t: 'Tensiune sistem (baterie)', part: 'alimentare', tip: 'Bateria, regulatorul de tensiune și conexiunile de masă; motor pornit: ~13,5–14,5 V.' },
  P0561: { t: 'Tensiune sistem instabilă', part: 'alimentare' },
  P0562: { t: 'Tensiune sistem scăzută', part: 'alimentare' },
  P0563: { t: 'Tensiune sistem ridicată', part: 'alimentare' },
  P0600: { t: 'Legătură de comunicație serială', part: 'calculator' },
  P0601: { t: 'Memorie internă calculator — eroare sumă de control', part: 'calculator' },
  P0602: { t: 'Calculator — eroare de programare', part: 'calculator' },
  P0603: { t: 'Memorie KAM a calculatorului — eroare', part: 'calculator' },
  P0604: { t: 'Memorie RAM a calculatorului — eroare', part: 'calculator' },
  P0605: { t: 'Memorie ROM a calculatorului — eroare', part: 'calculator' },
  P0606: { t: 'Procesor calculator', part: 'calculator' },
  P0611: { t: 'Modul comandă injectoare — funcționare', part: 'calculator' },
  P0615: { t: 'Releu demaror — circuit', part: 'demaror' },
  P0627: { t: 'Pompă combustibil A — circuit comandă / întrerupt', part: 'pompă combustibil' },
  P0628: { t: 'Pompă combustibil A — circuit comandă, semnal scăzut', part: 'pompă combustibil' },
  P0629: { t: 'Pompă combustibil A — circuit comandă, semnal ridicat', part: 'pompă combustibil' },
  P0650: { t: 'Martor motor (MIL) — circuit comandă', part: 'martor motor' },
  P0685: { t: 'Releu alimentare calculator — circuit / întrerupt', part: 'releu principal' },
  P0686: { t: 'Releu alimentare calculator — semnal scăzut', part: 'releu principal' },
  P0687: { t: 'Releu alimentare calculator — semnal ridicat', part: 'releu principal' },
  P0691: { t: 'Ventilator 1 — circuit comandă, semnal scăzut', part: 'ventilator' },
  P0692: { t: 'Ventilator 1 — circuit comandă, semnal ridicat', part: 'ventilator' },
  U0001: { t: 'Magistrală de comunicație de mare viteză', part: 'comunicație' },
};

// Gravitatea, pe intelesul oricui: 0 poti circula · 1 mergi la service curand · 2 nu forta motorul.
export const SEV = [
  { tone: 'ok', label: 'Poți circula', text: 'Nu afectează mersul; repară la următoarea revizie.' },
  { tone: 'warn', label: 'Mergi la service curând', text: 'Motorul merge, dar mai prost sau cu valori de rezervă; nu amâna.' },
  { tone: 'bad', label: 'Nu forța motorul', text: 'Motorul se poate opri sau se poate strica: mergi încet, doar până la service, sau oprește.' },
];

// Ce face defectul, pe grupe de coduri. MIU folosește strategia alfa-N: clapeta și turația sunt intrările
// principale pentru injecție și avans; presiunea atmosferică, temperatura aerului și a motorului sunt corecții
// (documentația Piaggio de instruire pentru MIU G3).
const GROUP = {
  o2heat: { sev: 0, eff: 'Sonda lambda se încălzește mai greu: după pornire, reglajul amestecului începe mai târziu. Motorul merge normal.' },
  maf: { sev: 1, eff: 'Calculatorul nu mai primește debitul de aer și folosește valori de rezervă.' },
  map: { sev: 1, eff: 'Calculatorul folosește o presiune de rezervă: corecția de altitudine / sarcină e aproximativă, motorul poate trage mai slab.' },
  iat: { sev: 1, eff: 'Calculatorul folosește o temperatură de rezervă pentru aer: amestecul e aproximativ (pornire mai grea, consum ceva mai mare).' },
  ect: { sev: 1, eff: 'Fără temperatura motorului, calculatorul nu știe dacă motorul e rece sau cald: pornire grea la rece, amestec prea bogat la cald. La modelele răcite cu lichid, ventilatorul radiatorului e comandat după acest senzor — urmărește temperatura.' },
  tps: { sev: 2, eff: 'Clapeta e intrarea principală a calculatorului: fără ea injecția și avansul sunt calculate greșit. Motorul poate merge sacadat, poate trage slab sau poate trece în regim de avarie.' },
  o2: { sev: 1, eff: 'Calculatorul nu mai corectează amestecul după sonda lambda (buclă deschisă): consum și emisii mai mari, uneori ralanti instabil.' },
  trim: { sev: 1, eff: 'Amestecul a ieșit din plaja pe care calculatorul o poate corecta singur: aer fals, presiune de benzină sau injector. Motorul poate merge neregulat.' },
  oilt: { sev: 1, eff: 'Temperatura uleiului nu mai e cunoscută de calculator.' },
  inj: { sev: 2, eff: 'Injectorul nu e comandat corect: motorul poate rata, se poate opri sau nu mai pornește.' },
  pump: { sev: 2, eff: 'Pompa de benzină poate rămâne fără alimentare: motorul se oprește sau nu pornește.' },
  misfire: { sev: 2, eff: 'Rateuri: amestecul nu arde la fiecare ciclu. Motorul vibrează și trage slab; benzina nearsă încinge catalizatorul.' },
  rpm: { sev: 2, eff: 'Fără semnalul de turație calculatorul nu știe când să aprindă și să injecteze: motorul se oprește brusc sau nu pornește.' },
  cam: { sev: 1, eff: 'Semnalul axului cu came lipsește: pornirea poate dura mai mult.' },
  coil: { sev: 2, eff: 'Scânteie slabă sau lipsă: rateuri, motorul se poate opri.' },
  hot: { sev: 2, label: 'Oprește motorul', text: 'Oprește în siguranță și lasă motorul să se răcească; verifică lichidul de răcire și ventilatorul înainte să pornești din nou.', eff: 'Motorul s-a încins peste limită: dacă mergi mai departe, se poate deteriora (garnitura de chiulasă, pistonul).' },
  overrev: { sev: 1, eff: 'Motorul a fost turat peste limita calculatorului (care taie injecția).' },
  evap: { sev: 0, eff: 'Vaporii de benzină din canistră nu mai sunt arși în motor. Mersul nu e afectat; poate apărea miros de benzină.' },
  fan: { sev: 2, label: 'Urmărește temperatura', text: 'Poți merge, dar privește des temperatura; dacă urcă spre zona roșie, oprește și lasă motorul să se răcească.', eff: 'Ventilatorul radiatorului poate să nu pornească: risc de supraîncălzire în trafic, la viteză mică.' },
  vss: { sev: 0, eff: 'Viteza nu ajunge la calculator; afectează doar funcțiile care depind de viteză.' },
  idle: { sev: 1, eff: 'Ralanti instabil, prea mic sau prea mare; motorul se poate opri la semafor.' },
  start: { sev: 1, eff: 'Comanda demarorului: demarorul poate să nu pornească.' },
  immo: { sev: 2, label: 'Motorul nu pornește', text: 'Folosește cheia programată pentru scuter; o cheie nouă se programează la service.', eff: 'Calculatorul nu recunoaște cheia: motorul nu pornește.' },
  volt: { sev: 1, eff: 'Tensiunea e în afara plajei normale: verifică bateria și încărcarea (testul electric din pagina Motocicletă). Cu tensiune prea mică, calculatorul poate reporni în mers.' },
  ecu: { sev: 2, eff: 'Defect intern sau de programare al calculatorului: comportamentul motorului devine imprevizibil.' },
  mil: { sev: 0, eff: 'Martorul nu se mai poate aprinde: alte defecte nu mai sunt anunțate pe bord.' },
  relay: { sev: 2, eff: 'Releul principal alimentează calculatorul, pompa și injectorul: motorul se poate opri.' },
  comm: { sev: 1, eff: 'Comunicația dintre module are probleme.' },
  chassis: { sev: 1, label: 'Frânează cu grijă', text: 'Frânele merg, dar fără ABS: evită frânările bruște până la service.', eff: 'Pe motociclete, codurile C țin de obicei de ABS. Cu martorul ABS aprins, ABS-ul e de regulă dezactivat: frânele merg normal, dar roata se poate bloca la o frânare puternică.' },
};

const RANGES = [
  [0x0030, 0x0032, 'o2heat'], [0x0135, 0x0135, 'o2heat'], [0x0100, 0x0104, 'maf'], [0x0105, 0x0109, 'map'],
  [0x0110, 0x0114, 'iat'], [0x0115, 0x0119, 'ect'], [0x0125, 0x0125, 'ect'], [0x0120, 0x0124, 'tps'],
  [0x0130, 0x0134, 'o2'], [0x0170, 0x0172, 'trim'], [0x0195, 0x0198, 'oilt'], [0x0200, 0x0201, 'inj'],
  [0x0261, 0x0262, 'inj'], [0x0611, 0x0611, 'inj'], [0x0230, 0x0232, 'pump'], [0x0627, 0x0629, 'pump'],
  [0x0217, 0x0217, 'hot'], [0x0219, 0x0219, 'overrev'], [0x0300, 0x0301, 'misfire'], [0x0320, 0x0322, 'rpm'],
  [0x0335, 0x0339, 'rpm'], [0x0340, 0x0340, 'cam'], [0x0350, 0x0351, 'coil'], [0x0443, 0x0445, 'evap'],
  [0x0480, 0x0481, 'fan'], [0x0691, 0x0692, 'fan'], [0x0500, 0x0501, 'vss'], [0x0505, 0x0511, 'idle'],
  [0x0512, 0x0512, 'start'], [0x0615, 0x0615, 'start'], [0x0513, 0x0513, 'immo'], [0x0560, 0x0563, 'volt'],
  [0x0600, 0x0600, 'comm'], [0x0601, 0x0606, 'ecu'], [0x0650, 0x0650, 'mil'], [0x0685, 0x0687, 'relay'],
];

export function codeGroup(code) {
  if (!/^[PCBU][0-3][0-9A-F]{3}$/.test(code)) return null;
  if (code[0] === 'U') return 'comm';
  if (code[0] === 'C') return 'chassis';
  if (code[0] !== 'P' || code[1] !== '0') return null;
  const n = parseInt(code.slice(2), 16);
  for (const [a, b, g] of RANGES) if (n >= a && n <= b) return g;
  return null;
}

// Explicatia completa a unui cod: componenta, ce simti la condus, gravitatea si daca poti circula.
export function explain(code, status = null) {
  const t = obdText(code);
  const g = codeGroup(code);
  const G = g ? GROUP[g] : null;
  const sev = G ? G.sev : null;
  const st = status === null || status === undefined ? null : typeof status === 'object' ? status : kwpStatus(status);
  // memorat (nu e prezent acum): defectul a fost, dar acum calculatorul nu-l vede
  const now = !st || st.present || st.storage === 2;
  const ride = sev === null ? null : { ...SEV[sev], ...(G.label ? { label: G.label } : {}), ...(G.text ? { text: G.text } : {}) };
  return { ...t, group: g, sev, eff: G ? G.eff : '', ride, now, status: st };
}

export function obdText(code) {
  const e = OBD_TEXT[code];
  if (e) return { text: e.t, part: e.part || '', tip: e.tip || '', exact: true };
  const sys = code[0];
  const d1 = code[1];
  const d2 = code[2];
  if (sys === 'P') {
    if (d1 === '1' || d1 === '3') return { text: 'Cod specific Piaggio (motor)', part: '', tip: 'Sensul exact e în manualul de service al modelului tău (capitolul injecție, lista de erori a testerului).', exact: false };
    const area = {
      0: 'Măsurare combustibil și aer / control auxiliar emisii',
      1: 'Măsurare combustibil și aer',
      2: 'Măsurare combustibil și aer (circuit injector)',
      3: 'Aprindere / rateuri',
      4: 'Control auxiliar emisii',
      5: 'Viteză, ralanti, intrări auxiliare',
      6: 'Calculator și ieșiri auxiliare',
      7: 'Transmisie',
      8: 'Transmisie',
      9: 'Transmisie',
    }[d2];
    return { text: area ? `${area} (cod generic)` : 'Cod generic grup motopropulsor', part: '', tip: '', exact: false };
  }
  if (sys === 'U') return { text: 'Rețea de comunicație', part: '', tip: '', exact: false };
  if (sys === 'C') return { text: 'Șasiu (ex. ABS)', part: '', tip: '', exact: false };
  if (sys === 'B') return { text: 'Caroserie', part: '', tip: '', exact: false };
  return { text: '', part: '', tip: '', exact: false };
}

const SYMPTOM = [
  [1, 'semnal peste pragul maxim (scurtcircuit la plus sau circuit întrerupt, după senzor)'],
  [2, 'semnal sub pragul minim (scurtcircuit la masă)'],
  [4, 'lipsă semnal'],
  [8, 'semnal invalid / neplauzibil'],
];

// Octetul de stare KWP2000 (hex 'E0' sau numar) -> interpretare.
export function kwpStatus(s) {
  const v = typeof s === 'string' ? parseInt(s, 16) : s;
  if (!Number.isFinite(v)) return null;
  const storage = (v >> 5) & 3;
  const sym = SYMPTOM.filter(([b]) => v & b).map(([, t]) => t);
  return {
    present: storage === 3,
    storage,
    text: ['fără defect în acest moment', 'memorat — nu e prezent acum', 'intermitent', 'prezent acum'][storage],
    mil: !!(v & 0x80),
    pendingTest: !!(v & 0x10),
    symptom: sym,
    hex: v.toString(16).toUpperCase().padStart(2, '0'),
  };
}

export function searchUrl(q) {
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

// Raspunsuri negative (NRC) ISO 14230-3 frecvente.
export const NRC = {
  10: 'cerere respinsă (general)',
  11: 'serviciu nesuportat',
  12: 'subfuncție nesuportată / format invalid',
  13: 'lungime mesaj invalidă',
  21: 'ECU ocupat — reîncearcă',
  22: 'condiții nepotrivite (ex. motorul pornit)',
  23: 'rutină neterminată',
  31: 'identificator în afara intervalului (nu există)',
  33: 'acces securizat necesar',
  78: 'răspuns întârziat (în lucru)',
  79: 'cod de eroare incorect',
  80: 'serviciu nesuportat în sesiunea curentă',
};

export function nrcText(hex) {
  const k = String(hex).toUpperCase().replace(/^0+(?=.)/, '');
  return NRC[k] || NRC[hex] || `cod NRC 0x${hex}`;
}
