// Senzorul propriu pe intrarea analogica a ESP32 (GPIO34), de regula pentru temperatura uleiului.
// Montaj recomandat (vezi Ajutor): termistor NTC intre GPIO34 si masa, rezistenta de polarizare
// intre 3,3 V si GPIO34. Tensiunea masurata: V = Vref * R / (R + Rp)  =>  R = Rp * V / (Vref - V).
// Temperatura din ecuatia Beta: 1/T = 1/T25 + ln(R/R25) / B   (T in kelvin).

export const ADC_DEFAULTS = { mode: 'none', r25: 10000, beta: 3950, rp: 2200, vref: 3300, a: 0.1, b: 0, off: 0 };

export function ntcResistance(mv, rp = 2200, vref = 3300) {
  if (!Number.isFinite(mv) || mv <= 15 || mv >= vref - 15) return null; // capete: fir intrerupt / scurt
  return (rp * mv) / (vref - mv);
}

export function ntcTemp(mv, c = ADC_DEFAULTS) {
  const r = ntcResistance(mv, c.rp, c.vref);
  if (r === null) return null;
  const invT = 1 / 298.15 + Math.log(r / c.r25) / c.beta;
  const t = 1 / invT - 273.15 + (c.off || 0);
  return Number.isFinite(t) && t > -60 && t < 250 ? t : null;
}

// Tensiunea asteptata la o temperatura data (pentru verificari si pentru alegerea rezistentei).
export function ntcMv(tC, c = ADC_DEFAULTS) {
  const r = c.r25 * Math.exp(c.beta * (1 / (tC + 273.15) - 1 / 298.15));
  return (c.vref * r) / (r + c.rp);
}

// Valoarea senzorului extern, dupa modul ales in Setari: 'ntc' (grade C) sau 'linear' (a * mV + b).
export function adcValue(mv, c) {
  if (!c || c.mode === 'none' || !Number.isFinite(mv)) return null;
  if (c.mode === 'ntc') return ntcTemp(mv, { ...ADC_DEFAULTS, ...c });
  if (c.mode === 'linear') {
    const v = c.a * mv + c.b;
    return Number.isFinite(v) ? v : null;
  }
  return null;
}
