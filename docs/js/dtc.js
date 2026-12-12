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

export function obdText(code) {
  const e = OBD_TEXT[code];
  if (e) return { text: e.t, part: e.part || '', tip: e.tip || '', exact: true };
  const sys = code[0];
  const d1 = code[1];
  const d2 = code[2];
  if (sys === 'P') {
    if (d1 === '1' || d1 === '3') return { text: 'Cod specific producătorului (motor)', part: '', tip: '', exact: false };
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
