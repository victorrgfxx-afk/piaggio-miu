// Marimile afisate in aplicatie si sursele lor, in ordinea preferintei.
//   p    = camp din profilul MIU (octeti din raspunsurile 21 xx, decodati dupa profil)
//   o    = PID OBD mod 01 (doar daca ECU-ul raspunde la OBD; k = factor de conversie)
//   calc = calculata din alte marimi
//   adc  = senzor propriu pe intrarea analogica a ESP32 (ex. NTC pentru uleiul motorului)
//   vbat = tensiunea bateriei masurata de interfata (divizor pe A1 la Nano ESP32, GPIO35 la DevKit)
//   gps  = viteza din GPS-ul telefonului (doar daca MIU / OBD nu o dau)
// Un MIU calculeaza benzina din pozitia clapetei si turatie (plus presiunea din admisie, unde exista senzor): nu are turbo si nici
// debitmetru (MAF); marimile echivalente utile sunt clapeta, timpul de injectie si sonda lambda.

export const METRICS = {
  rpm: { name: 'Turație motor', short: 'Turație', unit: 'rot/min', dec: 0, min: 0, max: 10000, group: 'motor', icon: 'gauge', src: [{ p: 'rpm' }, { o: 0x0c }] },
  rpmIdleSp: { name: 'Turație ralanti — specificată (țintă)', short: 'Ralanti țintă', unit: 'rot/min', dec: 0, min: 0, max: 3000, group: 'motor', icon: 'gauge', src: [{ p: 'rpmIdleSp' }] },
  tpsPct: { name: 'Clapetă accelerație', short: 'Clapetă', unit: '%', dec: 0, min: 0, max: 100, group: 'motor', icon: 'throttle', src: [{ p: 'tpsPct' }, { calc: 'tpsPct' }, { o: 0x11 }, { o: 0x45 }] },
  tps: { name: 'Clapetă — unghi', short: 'Unghi clapetă', unit: '°', dec: 1, min: 0, max: 90, group: 'motor', icon: 'throttle', src: [{ p: 'tps' }] },
  tpsV: { name: 'Senzor clapetă — tensiune', short: 'Senzor clapetă', unit: 'mV', dec: 0, min: 0, max: 5000, group: 'motor', icon: 'bolt', src: [{ p: 'tpsV' }] },
  load: { name: 'Sarcină calculată', short: 'Sarcină', unit: '%', dec: 0, min: 0, max: 100, group: 'motor', icon: 'load', src: [{ p: 'load' }, { o: 0x04 }] },
  adv: { name: 'Avans aprindere', short: 'Avans', unit: '°', dec: 1, min: -10, max: 50, group: 'motor', icon: 'spark', src: [{ p: 'adv' }, { o: 0x0e }] },
  stepper: { name: 'Motoraș pas-cu-pas ralanti — poziție', short: 'Stepper', unit: 'pași', dec: 0, min: 0, max: 255, group: 'motor', icon: 'sliders', src: [{ p: 'stepper' }] },
  speed: { name: 'Viteză', short: 'Viteză', unit: 'km/h', dec: 0, min: 0, max: 160, group: 'motor', icon: 'gauge', src: [{ p: 'speed' }, { o: 0x0d }, { gps: true }] },
  map: { name: 'Presiune galerie admisie (MAP)', short: 'MAP', unit: 'mbar', dec: 0, min: 200, max: 1100, group: 'motor', icon: 'wind', src: [{ p: 'map' }, { o: 0x0b, k: 10 }] },

  inj: { name: 'Timp de injecție', short: 'Injecție', unit: 'ms', dec: 2, min: 0, max: 20, group: 'comb', icon: 'drop', src: [{ p: 'inj' }] },
  duty: { name: 'Factor de umplere injector', short: 'Umplere injector', unit: '%', dec: 1, min: 0, max: 100, group: 'comb', icon: 'drop', src: [{ calc: 'duty' }] },
  lambdaV: { name: 'Sondă lambda — tensiune', short: 'Lambda', unit: 'mV', dec: 0, min: 0, max: 1000, group: 'comb', icon: 'lambda', src: [{ p: 'lambdaV' }, { o: 0x14 }] },
  lambdaCorr: { name: 'Corecție lambda (buclă închisă)', short: 'Corecție λ', unit: '%', dec: 1, min: -25, max: 25, group: 'comb', icon: 'lambda', src: [{ p: 'lambdaCorr' }, { o: 0x06 }] },
  lamAdapt: { name: 'Autoadaptare amestec', short: 'Adaptare λ', unit: '%', dec: 1, min: -25, max: 25, group: 'comb', icon: 'lambda', src: [{ p: 'lamAdapt' }, { o: 0x07 }] },
  idleAdapt: { name: 'Autoadaptare ralanti', short: 'Adaptare ralanti', unit: 'pași', dec: 0, min: -60, max: 60, group: 'comb', icon: 'sliders', src: [{ p: 'idleAdapt' }] },

  eng: { name: 'Temperatură motor', short: 'Motor', unit: '°C', dec: 0, min: -20, max: 140, group: 'temp', icon: 'thermo', src: [{ p: 'eng' }, { o: 0x05 }] },
  oil: { name: 'Temperatură ulei motor', short: 'Ulei', unit: '°C', dec: 0, min: -20, max: 150, group: 'temp', icon: 'oil', src: [{ p: 'oil' }, { o: 0x5c }, { adc: 'ntc' }] },
  iat: { name: 'Temperatură aer admisie', short: 'Aer admisie', unit: '°C', dec: 0, min: -20, max: 80, group: 'temp', icon: 'thermo', src: [{ p: 'iat' }, { o: 0x0f }] },
  engV: { name: 'Senzor temperatură motor — tensiune', short: 'NTC motor', unit: 'mV', dec: 0, min: 0, max: 5000, group: 'temp', icon: 'bolt', src: [{ p: 'engV' }] },
  iatV: { name: 'Senzor temperatură aer — tensiune', short: 'NTC aer', unit: 'mV', dec: 0, min: 0, max: 5000, group: 'temp', icon: 'bolt', src: [{ p: 'iatV' }] },

  batt: { name: 'Tensiune baterie', short: 'Baterie', unit: 'V', dec: 1, min: 10, max: 15.5, group: 'diverse', icon: 'battery', src: [{ p: 'batt' }, { o: 0x42 }, { vbat: true }] },
  vbat: { name: 'Tensiune baterie — măsurată de interfață (divizor)', short: 'Baterie (interfață)', unit: 'V', dec: 2, min: 8, max: 16, group: 'diverse', icon: 'battery', src: [{ vbat: true }] },
  baro: { name: 'Presiune atmosferică', short: 'Atmosferică', unit: 'mbar', dec: 0, min: 700, max: 1100, group: 'diverse', icon: 'mountain', src: [{ p: 'baro' }, { o: 0x33, k: 10 }] },
  hours: { name: 'Ore de funcționare motor', short: 'Ore motor', unit: 'h', dec: 1, min: 0, max: 20000, group: 'diverse', icon: 'clock', src: [{ p: 'hours' }] },
  starts: { name: 'Număr de porniri', short: 'Porniri', unit: '', dec: 0, min: 0, max: 65535, group: 'diverse', icon: 'key', src: [{ p: 'starts' }] },
  runtime: { name: 'Timp de la pornire', short: 'De la pornire', unit: 's', dec: 0, min: 0, max: 3600, group: 'diverse', icon: 'clock', src: [{ p: 'runtime' }, { o: 0x1f }] },
  adc: { name: 'Intrare analogică ESP32 (senzor propriu)', short: 'ADC', unit: 'mV', dec: 0, min: 0, max: 3300, group: 'diverse', icon: 'bolt', src: [{ adcRaw: true }] },
};

export const GROUPS = {
  motor: 'Motor și clapetă',
  comb: 'Injecție și amestec',
  temp: 'Temperaturi',
  diverse: 'Alimentare și contoare',
};

export const METRIC_KEYS = Object.keys(METRICS);

// Stari binare (biti din raspunsurile MIU), afisate ca indicatoare.
export const FLAGS = {
  fRun: 'Motor pornit',
  fClosed: 'Clapetă închisă',
  fLoop: 'Buclă închisă lambda',
  fCold: 'Îmbogățire la rece',
  fCut: 'Cut-off la decelerare',
  fFull: 'Sarcină maximă',
  fFan: 'Ventilator pornit',
  fMil: 'Martor motor aprins',
};
export const FLAG_KEYS = Object.keys(FLAGS);

// Ce marimi depind de ce surse (pentru actualizari incrementale). Marimile calculate se
// reevalueaza la orice valoare noua.
export function sourceIndex() {
  const idx = new Map();
  const add = (k, m) => {
    if (!idx.has(k)) idx.set(k, new Set());
    idx.get(k).add(m);
  };
  for (const [key, m] of Object.entries(METRICS)) {
    for (const s of m.src) {
      if (s.p) add(`p:${s.p}`, key);
      if (s.o !== undefined) add(`o:${s.o}`, key);
      if (s.calc) add('calc', key);
      if (s.adc || s.adcRaw) add('adc', key);
      if (s.vbat) add('vbat', key);
      if (s.gps) add('gps', key);
    }
  }
  return idx;
}

export function srcLabel(s) {
  if (!s) return '';
  if (s.p) return 'MIU';
  if (s.o !== undefined) return 'OBD';
  if (s.adc || s.adcRaw) return 'ADC';
  if (s.vbat) return 'ESP32';
  if (s.gps) return 'GPS';
  return 'calc';
}

// Ce poate reprezenta un camp de profil: marimile de mai sus (fara cele calculate) + starile binare.
export function fieldTargets() {
  const out = [];
  for (const [k, m] of Object.entries(METRICS)) if (m.src.some((s) => s.p === k)) out.push({ key: k, name: m.name, unit: m.unit, bit: false });
  for (const [k, n] of Object.entries(FLAGS)) out.push({ key: k, name: n, unit: '', bit: true });
  return out;
}
