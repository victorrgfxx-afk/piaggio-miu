// OBD-II mod 01 (SAE J1979 / ISO 15031-5): formule standard. d = octetii de date (A, B, ...).
// MIU G1/G3 raspund de regula doar la KWP2000; firmware-ul verifica 01 00 la conectare si, daca ECU-ul
// raspunde, aplicatia foloseste si PID-urile de mai jos (formule publice, exacte).
const u16 = (d, i = 0) => d[i] * 256 + d[i + 1];

// n = numarul minim de octeti de date
export const PIDS = {
  0x01: { n: 4, name: 'Stare MIL / număr coduri', unit: '', dec: 0, f: (d) => d[0] & 0x7f },
  0x04: { n: 1, name: 'Sarcină calculată', unit: '%', dec: 0, f: (d) => (d[0] * 100) / 255 },
  0x05: { n: 1, name: 'Temperatură motor (lichid răcire)', unit: '°C', dec: 0, f: (d) => d[0] - 40 },
  0x06: { n: 1, name: 'Corecție amestec pe termen scurt', unit: '%', dec: 1, f: (d) => ((d[0] - 128) * 100) / 128 },
  0x07: { n: 1, name: 'Corecție amestec pe termen lung', unit: '%', dec: 1, f: (d) => ((d[0] - 128) * 100) / 128 },
  0x0b: { n: 1, name: 'Presiune galerie admisie (MAP)', unit: 'kPa', dec: 0, f: (d) => d[0] },
  0x0c: { n: 2, name: 'Turație motor', unit: 'rot/min', dec: 0, f: (d) => u16(d) / 4 },
  0x0d: { n: 1, name: 'Viteză vehicul', unit: 'km/h', dec: 0, f: (d) => d[0] },
  0x0e: { n: 1, name: 'Avans aprindere', unit: '°', dec: 1, f: (d) => d[0] / 2 - 64 },
  0x0f: { n: 1, name: 'Temperatură aer admisie', unit: '°C', dec: 0, f: (d) => d[0] - 40 },
  0x10: { n: 2, name: 'Debit masic aer (MAF)', unit: 'g/s', dec: 2, f: (d) => u16(d) / 100 },
  0x11: { n: 1, name: 'Poziție clapetă', unit: '%', dec: 1, f: (d) => (d[0] * 100) / 255 },
  0x14: { n: 2, name: 'Sondă lambda 1 (tensiune)', unit: 'mV', dec: 0, f: (d) => d[0] * 5 },
  0x1c: { n: 1, name: 'Standard OBD', unit: '', dec: 0, f: (d) => d[0] },
  0x1f: { n: 2, name: 'Timp de la pornire', unit: 's', dec: 0, f: (d) => u16(d) },
  0x21: { n: 2, name: 'Distanță cu MIL aprins', unit: 'km', dec: 0, f: (d) => u16(d) },
  0x30: { n: 1, name: 'Încălziri de la ștergerea codurilor', unit: '', dec: 0, f: (d) => d[0] },
  0x31: { n: 2, name: 'Distanță de la ștergerea codurilor', unit: 'km', dec: 0, f: (d) => u16(d) },
  0x33: { n: 1, name: 'Presiune atmosferică', unit: 'kPa', dec: 0, f: (d) => d[0] },
  0x42: { n: 2, name: 'Tensiune modul de control', unit: 'V', dec: 2, f: (d) => u16(d) / 1000 },
  0x43: { n: 2, name: 'Sarcină absolută', unit: '%', dec: 0, f: (d) => (u16(d) * 100) / 255 },
  0x45: { n: 1, name: 'Poziție relativă clapetă', unit: '%', dec: 1, f: (d) => (d[0] * 100) / 255 },
  0x46: { n: 1, name: 'Temperatură exterioară', unit: '°C', dec: 0, f: (d) => d[0] - 40 },
  0x5c: { n: 1, name: 'Temperatură ulei motor', unit: '°C', dec: 0, f: (d) => d[0] - 40 },
};

export const pidHex = (p) => p.toString(16).toUpperCase().padStart(2, '0');

export function decodePid(pid, bytes) {
  const def = PIDS[pid];
  if (!def || bytes.length < def.n) return null;
  const v = def.f(bytes);
  return Number.isFinite(v) ? v : null;
}

// Bitmap-ul de PID-uri suportate (01 00/20/40/...) -> Set de PID-uri.
export function supportedFromHex(hex) {
  const s = new Set();
  if (!hex) return s;
  for (let i = 0; i < hex.length / 2; i++) {
    const byte = parseInt(hex.substr(i * 2, 2), 16);
    for (let b = 0; b < 8; b++) if (byte & (0x80 >> b)) s.add(i * 8 + b + 1);
  }
  return s;
}
