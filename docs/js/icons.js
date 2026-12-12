// Iconite contur (24x24, stroke currentColor). Desenate pentru aplicatie.

function gearPath() {
  const teeth = 8;
  const ro = 9.2;
  const ri = 7.1;
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const w = (Math.PI * 2) / teeth;
    const seq = [
      [ri, a0 - w * 0.5],
      [ri, a0 - w * 0.22],
      [ro, a0 - w * 0.14],
      [ro, a0 + w * 0.14],
      [ri, a0 + w * 0.22],
    ];
    for (const [r, a] of seq) pts.push([12 + r * Math.cos(a), 12 + r * Math.sin(a)]);
  }
  return `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
}

const P = {
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2.2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2.2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2.2"/>',
  activity: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>',
  chart: '<path d="M4 4.5V19.5H20"/><path d="m7.5 15 3.5-4.2 3 2.6 4.5-6.2"/>',
  alert: '<path d="M10.3 4.9 2.9 17.6a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4"/><path d="M12 17h.01"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9.5 9.5h5v5h-5z"/><path d="M9 2.8V6M15 2.8V6M9 18v3.2M15 18v3.2M2.8 9H6M2.8 15H6M18 9h3.2M18 15h3.2"/>',
  db: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  flask: '<path d="M9 3.5h6"/><path d="M10.5 3.5v5.2L5.3 17.6a2 2 0 0 0 1.7 2.9h10a2 2 0 0 0 1.7-2.9l-5.2-8.9V3.5"/><path d="M7.6 14.5h8.8"/>',
  flash: '<path d="M12 3.5v10.5"/><path d="m7.5 9.5 4.5 4.5 4.5-4.5"/><path d="M4.5 16.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.1-2.4 3.6"/><path d="M12 17h.01"/>',
  gear: `<path d="${gearPath()}"/><circle cx="12" cy="12" r="2.8"/>`,
  plus: '<path d="M12 5v14M5 12h14"/>',
  bolt: '<path d="M13 2.8 5 13.5h6l-1 7.7 8-10.7h-6z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  arrow: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
  bt: '<path d="m7 7.5 10 9-5 4.5v-18l5 4.5-10 9"/>',
  usb: '<path d="M12 3v14"/><circle cx="12" cy="19" r="2"/><path d="m9.5 5.5 2.5-2.5 2.5 2.5"/><path d="M12 13.5 7.5 11V8.5"/><circle cx="7.5" cy="7.3" r="1.2"/><path d="m12 11.5 4.5-2.2V7.5"/><path d="M15.5 5.5h2v2h-2z"/>',
  demo: '<circle cx="12" cy="12" r="8.5"/><path d="M10 8.8v6.4l5.2-3.2z"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.8h5V7"/><path d="m6.5 7 .9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevron: '<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  thermo: '<path d="M14 14.8V5.2a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path d="M12 10.5v6"/>',
  gauge: '<path d="M4.6 17.5a8.5 8.5 0 1 1 14.8 0"/><path d="m12 13.5 4-4"/><circle cx="12" cy="13.5" r="1"/>',
  battery: '<rect x="3" y="7.5" width="16" height="9" rx="2"/><path d="M21.5 10.5v3"/><path d="M6.5 10.5v3M9.5 10.5v3"/>',
  wind: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 15h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 12h7"/>',
  egr: '<path d="M6.3 8A7 7 0 0 1 19 12"/><path d="M17.7 16A7 7 0 0 1 5 12"/><path d="M19 7.2V12h-4.8"/><path d="M5 16.8V12h4.8"/>',
  mountain: '<path d="m3 19 6.5-11 4 6.5 2.5-3.5L21 19z"/>',
  load: '<path d="M5.5 18.5 18.5 5.5"/><circle cx="7.3" cy="7.3" r="2.2"/><circle cx="16.7" cy="16.7" r="2.2"/>',
  turbo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.7"/><path d="M12 9.3Q12.65 5.83 18.7 6.77M14.57 11.17Q18.06 10.71 19.05 16.75M13.59 14.18Q15.1 17.37 9.66 20.17M10.41 14.18Q7.85 16.61 3.51 12.3M9.43 11.17Q6.34 9.48 9.09 4.01"/>',
  drop: '<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z"/>',
  oil: '<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z"/><path d="M9.4 14.2a2.7 2.7 0 0 0 2.6 2.6"/>',
  pedal: '<rect x="7" y="3.5" width="10" height="13" rx="3"/><path d="M9.8 7.5h4.4M9.8 10.5h4.4"/><path d="M12 16.5v4"/>',
  rail: '<circle cx="12" cy="12" r="8.5"/><path d="m12 12 3.6-3.6"/><path d="M7.5 15.8h9"/>',
  record: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5 7 7M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
  ext: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  file: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/><path d="M9 13h6M9 16.5h4"/>',
  car: '<path d="M4.5 16.5V12l2-5h11l2 5v4.5"/><path d="M3.5 12h17"/><path d="M4.5 16.5h15v2h-15z"/><circle cx="8" cy="14.3" r=".9"/><circle cx="16" cy="14.3" r=".9"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M4 12h16"/>',
  term: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5"/>',
  cable: '<path d="M7 3.5v4M11 3.5v4"/><rect x="5" y="7.5" width="8" height="5" rx="1.5"/><path d="M9 12.5v2.5a4 4 0 0 0 4 4h2a4 4 0 0 0 4-4V8.5"/><path d="M17 6.5h4"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.8 12.5a9.2 9.2 0 0 1 12.4 0"/><path d="M9 16a4.6 4.6 0 0 1 6 0"/><path d="M12 19.5h.01"/>',
  save: '<path d="M5 4.5h11l3 3v12H5z"/><path d="M8 4.5v5h7v-5"/><path d="M8 19.5v-5h8v5"/>',
  throttle: '<path d="M3 12h3.5"/><rect x="6.5" y="8.5" width="13" height="7" rx="3.5"/><path d="M10.5 8.5v7M14.5 8.5v7"/>',
  spark: '<path d="M12 2.8v3.4M12 17.8v3.4M2.8 12h3.4M17.8 12h3.4M5.5 5.5l2.4 2.4M16.1 16.1l2.4 2.4M5.5 18.5l2.4-2.4M16.1 7.9l2.4-2.4"/><circle cx="12" cy="12" r="2.6"/>',
  lambda: '<path d="M6 20.5 11.6 10"/><path d="M6.5 3.5h3L18 20.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.3V12l3.2 2"/>',
  key: '<circle cx="7.8" cy="15.7" r="3.6"/><path d="m10.4 13.1 8.6-8.6"/><path d="m16 7.5 2.6 2.6M13.8 9.7l2 2"/>',
  scooter: '<circle cx="6" cy="17.5" r="2.5"/><circle cx="18" cy="17.5" r="2.5"/><path d="M8.5 17.5h7"/><path d="M18 15 15.6 6.5H13"/><path d="M15.6 6.5h3"/><path d="M3.5 14.5h7.8l1.2 3"/><path d="M5 14.5 6 12h4.5"/>',
  learn: '<path d="m4 20.5 10.5-10.5"/><path d="m12.8 8.2 3 3"/><path d="M17.5 2.8v3.4M15.8 4.5h3.4M20 9.5v2.4M18.8 10.7h2.4M9.5 3v2.4M8.3 4.2h2.4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1"/>',
  upload: '<path d="M12 15V3.8"/><path d="m7.5 8.3 4.5-4.5 4.5 4.5"/><path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
};

export function icon(name, size = 18, sw = 1.7) {
  const body = P[name] || P.help;
  const fill = name === 'more' ? 'currentColor' : 'none';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICONS = Object.keys(P);
