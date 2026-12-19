// Autotestul interfetei (comanda KTEST din firmware 1.2+): rezultatul brut -> pasi pe intelesul tuturor,
// fiecare cu ce trebuie verificat cand nu trece. Testul nu are nevoie de ECU: linia K in repaus, bucla
// TX -> L9637D -> K -> RX, ecoul a 16 octeti la viteza liniei si (daca divizorul e montat) cei 12 V.
// Fara DOM (ruleaza si in testele Node).
import { fmtV } from './electrical.js';
import { vbatVolts } from './sensors.js';
import { board } from './board.js';

// Sub atat, pe pinul de +12 V al interfetei practic nu e tensiune (doar zgomotul ADC-ului).
const V_NONE = 2;
const V_LOW = 10.5;

export function ktestVerdict(r, vbatCfg = null) {
  if (!r) return null;
  const items = [];
  const v = Number.isFinite(r.vb) ? vbatVolts(r.vb, vbatCfg || undefined) : null;
  if (v !== null) {
    const none = v < V_NONE;
    const low = !none && v < V_LOW;
    items.push({
      id: 'vbat',
      ok: !none && !low,
      warn: low,
      label: 'Alimentarea de 12 V a interfeței',
      bad: 'Nu ajung 12 V la interfață',
      value: fmtV(v, 1),
      fix: none
        ? 'Nu ajung 12 V la interfață. Pune contactul (pe multe scutere mufa de diagnoză are +12 V doar cu contactul pus), apoi verifică pinul de +12 V al mufei, siguranța F1 și firul până la interfață.'
        : low
          ? 'Tensiune mică: bateria e descărcată sau o legătură are rezistență mare. Încarcă bateria; sub ~10 V calculatorul și linia K pot funcționa nesigur.'
          : '',
    });
  }
  const idle = !!r.idle;
  items.push({
    id: 'idle',
    ok: idle,
    label: 'Linia K în repaus',
    bad: 'Linia K e la masă (0 V)',
    value: idle ? 'sus (≈ 12 V)' : 'jos (0 V)',
    fix: idle
      ? ''
      : v !== null && v < V_NONE
        ? 'Linia e jos pentru că lipsesc cei 12 V (vezi primul pas).'
        : 'Linia K stă la masă: lipsesc 12 V pe L9637D pinul 7 (VS) sau rezistorul de 510 Ω dintre pinii 6 și 7, ori ai legat linia K la un pin de masă al mufei. Cu multimetrul: pinul 6 al L9637D trebuie să aibă ≈ 11–12 V față de masă.',
  });
  const loopRun = idle;
  items.push({
    id: 'loop',
    ok: loopRun && !!r.loop,
    skip: !loopRun,
    label: 'Comanda ESP32 ajunge pe linie',
    bad: 'Comanda ESP32 nu ajunge pe linia K',
    value: !loopRun ? 'netestat' : r.loop ? 'da' : 'nu',
    fix:
      loopRun && !r.loop
        ? `Semnalul de la ESP32 nu trage linia jos sau nu se vede înapoi. Verifică firul ${board().tx} → L9637D pin 4 (TX), firul L9637D pin 1 (RX) → ${board().rx} (${board().name}), 3,3 V pe pinul 3 și masa pe pinul 5. Firele TX și RX inversate dau exact acest rezultat.`
        : '',
  });
  const relRun = loopRun && !!r.loop;
  items.push({
    id: 'rel',
    ok: relRun && !!r.rel,
    skip: !relRun,
    label: 'Linia revine sus după comandă',
    bad: 'Linia K nu revine sus după comandă',
    value: !relRun ? 'netestat' : r.rel ? 'da' : 'nu',
    fix: relRun && !r.rel ? 'Linia rămâne jos după comandă: rezistorul de 510 Ω lipsește sau are altă valoare, ori linia K e în scurt la masă pe cablu.' : '',
  });
  const echoRun = relRun && !!r.rel && r.n > 0;
  const echoOk = echoRun && r.ok === r.n;
  const baud = r.baud || 10400;
  items.push({
    id: 'echo',
    ok: echoOk,
    skip: !echoRun,
    label: `Ecoul octeților la ${baud.toLocaleString('ro-RO')} baud`,
    bad: 'Ecoul octeților e greșit',
    value: !echoRun ? 'netestat' : `${r.ok} din ${r.n} corecți`,
    fix: !echoRun || echoOk
      ? ''
      : r.ok === 0 && r.got === undefined
        ? `Pinul RX vede linia, dar portul serial al ESP32 nu primește niciun octet: firul de la L9637D pin 1 trebuie să fie la ${board().lbl.rx} (${board().name}), iar firmware-ul trebuie să fie PiaggioMIU (pagina Firmware).`
        : `Unii octeți se întorc greșit (ex. ${r.sent ? `0x${r.sent} → ${r.got ? `0x${r.got}` : 'nimic'}` : 'diferiți'}): zgomot sau masă comună slabă între ESP32, L9637D și scuter. Scurtează firele TX/RX, pune condensatorul C1 lângă pinul 3 și verifică lipiturile de masă.`,
  });
  const fail = items.find((x) => !x.ok && !x.skip && !x.warn);
  const warn = items.find((x) => x.warn);
  const ok = !fail;
  return {
    ok,
    level: fail ? 'bad' : warn ? 'warn' : 'ok',
    demo: !!r.demo,
    title: fail ? fail.bad : warn ? 'Interfața merge, dar alimentarea e slabă' : 'Interfața funcționează',
    text: fail
      ? fail.fix
      : warn
        ? warn.fix
        : `Linia K, transceiverul L9637D și ecoul sunt în regulă${v !== null ? `, iar alimentarea are ${fmtV(v, 1)}` : ''}. Testul nu are nevoie de calculator: conectarea la MIU urmează imediat.`,
    items,
    first: fail || null,
  };
}
