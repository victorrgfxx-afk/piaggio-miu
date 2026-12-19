// Placa ESP32 din interfata. Pinii difera intre Arduino Nano ESP32 (ESP32-S3, placa implicita) si
// ESP32 DevKit (ESP32 clasic, WROOM-32); firmware-ul e acelasi (config.h alege pinii dupa placa).
// Firmware-ul 1.2.1+ isi spune placa in HELLO ("board"), iar aplicatia o tine minte in setari;
// pana la prima conectare se foloseste placa aleasa in Setari.
export const BOARDS = {
  nano: {
    id: 'nano',
    name: 'Arduino Nano ESP32',
    short: 'Nano ESP32', // in tabele si pe schema
    chip: 'ESP32-S3',
    rx: 'D2', // <- L9637D pin 1 (RX)
    tx: 'D3', // -> L9637D pin 4 (TX)
    oil: 'A0', // senzorul NTC de ulei (optional)
    bat: 'A1', // divizorul pentru tensiunea bateriei (optional)
    led: 'LED-ul L (D13)',
    pwr: 'VIN', // intrarea de alimentare de la buck
    pwrV: '7,5 V', // la cat se regleaza buck-ul (VIN: tipic 7 V; placa nu are intrare de 5 V)
    pwrNote: 'Nano ESP32 nu are intrare de 5 V: se alimentează pe VIN (tipic 7 V), iar VBUS e doar ieșire de la USB.',
    j1: 'scoate jumperul când legi placa la USB (programare sau Serial Monitor), ca să fie o singură sursă odată. Pe scuter folosești Bluetooth și J1 rămâne pus.',
    // etichetele de pe schema (ce scrie langa pin pe placa)
    lbl: { rx: 'D2', tx: 'D3', oil: 'A0', bat: 'A1' },
  },
  devkit: {
    id: 'devkit',
    name: 'ESP32 DevKit',
    short: 'ESP32',
    chip: 'WROOM-32',
    rx: 'GPIO16',
    tx: 'GPIO17',
    oil: 'GPIO34',
    bat: 'GPIO35',
    led: 'LED-ul de pe GPIO2',
    pwr: '5V / VIN',
    pwrV: '5,0 V',
    pwrNote: '',
    j1: 'scoate jumperul când legi ESP32 la USB. Espressif cere o singură sursă de alimentare odată (USB sau pinul 5V). Pe scuter folosești Bluetooth și J1 rămâne pus.',
    lbl: { rx: 'GPIO16 · RX2', tx: 'GPIO17 · TX2', oil: 'GPIO34 · D34', bat: 'GPIO35' },
  },
};
export const BOARD_IDS = Object.keys(BOARDS);
export const DEFAULT_BOARD = 'nano';

let cur = BOARDS[DEFAULT_BOARD];

export function setBoard(id) {
  cur = BOARDS[id] || BOARDS[DEFAULT_BOARD];
  return cur;
}

export const board = () => cur;

// Numele din HELLO ("Arduino Nano ESP32" / "ESP32 DevKit") -> id; null pentru firmware vechi
// (fara camp), simulator sau un nume necunoscut.
export function boardFromHello(name) {
  if (typeof name !== 'string') return null;
  if (/nano/i.test(name)) return 'nano';
  if (/devkit/i.test(name)) return 'devkit';
  return null;
}
