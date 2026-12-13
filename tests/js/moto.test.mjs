// Diagnoza intregii motociclete, fara browser: firmware-ul real (WebAssembly, simulator MIU + ABS la 0x28)
// + modelul + sesiunea + controlerele paginii Motocicleta (moto.js, electrical.js), pe ceas virtual.
import assert from 'node:assert/strict';
import test from 'node:test';
import { startMiu } from './harness.mjs';
import { kwpStatus, obdCode } from '../../docs/js/dtc.js';
import { ELEC_STEPS, ElecTest, chargeVerdict, crankVerdict, idleVerdict, restVerdict } from '../../docs/js/electrical.js';
import { Model } from '../../docs/js/model.js';
import { Moto, buildReport, roleFromText } from '../../docs/js/moto.js';
import { VBAT_DEFAULTS, vbatVolts } from '../../docs/js/sensors.js';

const fresh = (h, k) => {
  const m = h.model.metric(k);
  return m && !m.stale && Number.isFinite(m.v) ? m.v : null;
};
const tools = (h) => ({
  moto: new Moto({ model: h.model, session: h.session, schedule: h.schedule, cancel: h.cancel }),
  elec: new ElecTest({ model: h.model, session: h.session, schedule: h.schedule, cancel: h.cancel, demo: () => true }),
});
const polling = (h) => h.model.st.s === 'polling' && !h.model.st.m && fresh(h, 'rpm') !== null;

// ------------------------------------------------------------------ unitare
test('verdicte electrice: pragurile din surse', () => {
  assert.equal(restVerdict(12.9).level, 'ok');
  assert.equal(restVerdict(12.6).title, 'Bună');
  assert.equal(restVerdict(12.2).level, 'warn');
  assert.equal(restVerdict(11.8).level, 'bad');
  assert.equal(restVerdict(13.5).level, 'warn'); // sarcina de suprafata
  assert.equal(restVerdict(NaN), null);
  assert.equal(crankVerdict({ min: 10.4, v0: 12.6, v1: 13.9 }).level, 'ok');
  assert.match(crankVerdict({ min: 10.4, v0: 12.6, v1: 13.9 }).text, /alternatorul încarcă/);
  assert.equal(crankVerdict({ min: 9.7, v0: 12.6, v1: 12.5 }).title, 'Acceptabilă');
  assert.equal(crankVerdict({ min: 9.1, v0: 12.4, v1: 12.3 }).level, 'bad');
  assert.equal(crankVerdict({ min: 12.4, v0: 12.6, v1: 12.6 }).title, 'Nu am văzut pornirea');
  assert.equal(idleVerdict(12.7, 12.6).level, 'warn');
  assert.equal(idleVerdict(13.8, 12.6).level, 'ok');
  assert.equal(idleVerdict(15.6, 12.6).level, 'bad');
  assert.equal(chargeVerdict(14.4).level, 'ok');
  assert.equal(chargeVerdict(13.6).level, 'warn'); // lumini stinse: 14,0-15,0
  assert.equal(chargeVerdict(13.6, { lights: true }).level, 'ok'); // lumini aprinse: 13,0-14,5
  assert.equal(chargeVerdict(15.1).title, 'La limita de sus');
  assert.equal(chargeVerdict(15.4).title, 'Supraîncărcare');
  assert.equal(chargeVerdict(12.7).title, 'Nu încarcă');
  // divizorul 100 k / 10 k: 1145 mV pe pin = 12,595 V
  assert.ok(Math.abs(vbatVolts(1145, VBAT_DEFAULTS) - 12.595) < 1e-9);
  assert.ok(Math.abs(vbatVolts(1145, { ratio: 11, cal: 1.01 }) - 12.72095) < 1e-9);
});

test('rolul unui modul: doar dupa textul de identificare', () => {
  assert.equal(roleFromText('ABS-SIM DEMO DEMO-ABS-01'), 'ABS');
  assert.equal(roleFromText('CBS unit'), 'ABS');
  assert.equal(roleFromText('IMMO 2'), 'imobilizator');
  assert.equal(roleFromText('Cruscotto'), 'bord');
  assert.equal(roleFromText('ABSOLUT'), null); // nu un cuvant intreg
  assert.equal(roleFromText(''), null);
});

test('model: liniile altor module nu ating calculatorul de motor', () => {
  const m = new Model({ now: () => 5000 });
  const h = (o) => m.handle(JSON.stringify(o));
  h({ t: 'st', s: 'polling', ta: '10' });
  h({ t: 'dtc', src: 'kwp', list: [{ c: '0130', s: '20' }], n: 1 });
  h({ t: 'mods', from: '01', to: 'EF', init: 'fast', n: 238 });
  assert.equal(m.modscan.running, true);
  h({ t: 'mod', a: '28', src: '28', kb: 'E98F', kwp: true, init: 'fast' });
  h({ t: 'modp', a: '28', found: 1 });
  h({ t: 'modd', n: 1, abort: false });
  assert.equal(m.modscan.running, false);
  assert.equal(m.modscan.found, 1);
  h({ t: 'st', s: 'connected', m: '28', ta: '28' });
  assert.equal(m.connected(), false); // sesiune cu alt modul, nu cu motorul
  assert.equal(m.modSession(), '28');
  assert.equal(m.engineAddrGuess(), '10'); // ta din sesiunea cu modulul nu schimba adresa motorului
  h({ t: 'info', k: '1a', o: '80', d: '4142532D53494D', m: '28' });
  h({ t: 'dtc', src: 'kwp', list: [{ c: '5021', s: '20' }], n: 1, m: '28' });
  h({ t: 'dtcd', m: '28' });
  h({ t: 'clr', src: 'kwp', ok: true, m: '28' });
  const e = m.mods.get('28');
  assert.equal(e.text, 'ABS-SIM');
  assert.equal(obdCode(e.dtc.list[0].c), 'C1021');
  assert.equal(e.clr.ok, true);
  // motorul: neatins
  assert.equal(m.dtc.kwp.list.length, 1);
  assert.equal(obdCode(m.dtc.kwp.list[0].c), 'P0130');
  assert.equal(m.dtc.clrKwp ?? null, null);
  assert.equal(m.dtcCount(), 1);
  // la o scanare noua, ce nu raspunde si nu are date dispare; ce are date ramane (marcat absent)
  h({ t: 'mods', from: '01', to: 'EF', init: 'fast', n: 238 });
  h({ t: 'mod', a: '41', src: '41', kb: 'E98F', kwp: true, init: 'fast' });
  h({ t: 'modd', n: 1, abort: false });
  assert.equal(m.mods.get('28').present, false);
  assert.equal(m.mods.get('41').present, true);
  h({ t: 'mods', from: '01', to: 'EF', init: 'fast', n: 238 });
  h({ t: 'modd', n: 0, abort: false });
  assert.equal(m.mods.has('41'), false);
  assert.equal(m.mods.has('28'), true);
});

test('raport fara date: sectiunile, fara valori inventate', () => {
  const m = new Model({ now: () => 1000 });
  const r = buildReport({ model: m, settings: { vehicle: { name: 'Beverly', engine: 'MIU G3' } }, now: new Date(2026, 0, 2, 10, 30) });
  assert.match(r, /^RAPORT DE DIAGNOZĂ\n/);
  assert.match(r, /Vehicul: Beverly · MIU G3/);
  assert.match(r, /1\. CALCULATORUL DE MOTOR/);
  assert.match(r, /erori: necitite/);
  assert.match(r, /scanare: nefăcută/);
  assert.match(r, /nemăsurată/);
  assert.match(r, /CE NU ACOPERĂ/);
  assert.doesNotMatch(r, /DEMO/);
});

// ------------------------------------------------------------------ cap-coada (demo)
test('demo: diagnoza completa — erori MIU, module (ABS 0x28 cu C1021), inapoi la citirea live', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h) && h.model.dtc.done > 0, 20000), 'nu a ajuns la citire');
  const { moto, elec } = tools(h);
  const n0 = h.sent.length;
  assert.equal(moto.full(), true);
  assert.equal(moto.full(), false); // o singura sarcina odata
  assert.ok(h.until(() => !moto.busy(), 150000), 'diagnoza nu s-a terminat');
  const L = moto.last;
  assert.equal(L.kind, 'full');
  assert.equal(L.ok, true, JSON.stringify(L.errors));
  assert.deepEqual(L.errors, []);
  assert.equal(moto.away, false);
  const cmds = h.sent.slice(n0);
  assert.equal(cmds[0], 'DTC');
  assert.equal(cmds[1], 'MODSCAN F');
  const i28 = cmds.indexOf('CONNECT @28');
  assert.ok(i28 > 1, cmds.join(' | '));
  assert.deepEqual(cmds.slice(i28, i28 + 3), ['CONNECT @28', 'INFO', 'DTC']);
  assert.ok(cmds.slice(i28 + 3).some((c) => c.startsWith('POLL')), 'nu a reluat citirea live');
  // scanarea: 238 de adrese (fara 33), doua module (motorul si ABS-ul)
  const ms = h.model.modscan;
  assert.equal(ms.n, 238);
  assert.equal(ms.done, 238);
  assert.equal(ms.found, 2);
  assert.equal(ms.abort, false);
  const eng = h.model.engineAddrGuess();
  assert.ok(eng && h.model.mods.get(eng).present, `motorul (${eng}) lipseste din scanare`);
  assert.deepEqual(moto.others(), ['28']);
  const abs = h.model.mods.get('28');
  assert.equal(abs.kwp, true);
  assert.match(abs.text, /ABS-SIM DEMO/);
  assert.equal(roleFromText(abs.text), 'ABS');
  assert.deepEqual(abs.dtc.list.map((x) => obdCode(x.c)), ['C1021']);
  const st = kwpStatus(abs.dtc.list[0].s);
  assert.equal(st.present, false); // memorat
  // motorul: erorile lui neatinse de module, citirea live din nou
  assert.deepEqual(h.model.dtc.kwp.list.map((x) => obdCode(x.c)), ['P0130', 'P0505']);
  assert.ok(h.until(() => polling(h), 10000));
  assert.equal(h.model.connected(), true);
  // raportul
  const r = buildReport({ model: h.model, elec, moto, settings: h.settings, app: 'test' });
  assert.match(r, /MOD DEMO/);
  assert.match(r, /P0130/);
  assert.match(r, /0x28 — ABS-SIM DEMO.*\[ABS\]/);
  assert.match(r, /C1021 {2}Șasiu \(ex\. ABS\) — memorat/);
  assert.match(r, /2 module răspund/);
  assert.match(r, /calculatorul de motor \(vezi punctul 1\)/);
});

test('demo: ABS — defect prezent, stergere refuzata de defect, apoi stearsa; inapoi la motor', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h), 20000));
  const { moto } = tools(h);
  h.send('SIM abs=1');
  h.run(500);
  assert.equal(moto.read('28'), true);
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(moto.last.ok, true, JSON.stringify(moto.last.errors));
  assert.equal(moto.away, true); // ramane la modul pana la "inapoi" / iesirea din pagina
  assert.equal(h.model.connected(), false);
  const e = h.model.mods.get('28');
  const s = kwpStatus(e.dtc.list[0].s);
  assert.equal(s.present, true);
  assert.equal(s.mil, true);
  // stergere cu defectul prezent: codul revine imediat
  assert.equal(moto.clear('28'), true);
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(e.clr.ok, true);
  assert.deepEqual(e.dtc.list.map((x) => obdCode(x.c)), ['C1021']);
  // defectul rezolvat: memorat, apoi sters
  h.send('SIM abs=0');
  h.run(300);
  assert.equal(moto.clear('28'), true);
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(e.dtc.list.length, 0);
  assert.equal(moto.back(), true);
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(moto.away, false);
  assert.equal(moto.lastBack.ok, true);
  assert.equal(moto.last.kind, 'clear'); // revenirea nu inlocuieste rezultatul sarcinii
  assert.ok(h.until(() => polling(h), 10000), 'citirea live nu a revenit');
});

test('demo: scanarea oprita de utilizator -> STOP si inapoi la motor', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h), 20000));
  const { moto } = tools(h);
  assert.equal(moto.scan(), true);
  assert.ok(h.until(() => h.model.modscan.running && h.model.modscan.done > 20, 20000));
  moto.abort();
  assert.ok(h.sent.includes('STOP'));
  assert.equal(moto.last.err, 'oprit');
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(h.model.modscan.abort, true);
  assert.ok(h.model.modscan.done < 238);
  assert.ok(h.until(() => polling(h), 10000), 'citirea live nu a revenit');
  // oprirea revenirii la motor nu o reporneste
  assert.equal(moto.read('28'), true);
  assert.ok(h.until(() => !moto.busy(), 60000));
  assert.equal(moto.away, true);
  assert.equal(moto.back(), true);
  moto.abort();
  assert.equal(moto.busy(), false);
  assert.equal(moto.lastBack.err, 'oprit');
  assert.equal(moto.away, true, 'butonul de revenire trebuie sa ramana');
  // conectarea deja ceruta se termina singura: legatura e din nou cu motorul
  assert.ok(h.until(() => polling(h), 130000), 'motorul nu a revenit');
  assert.equal(moto.away, false);
});

test('demo: testul electric — repaus, demaror, ralanti, ~5000 rot/min (simulatorul comandat de asistent)', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h), 20000));
  const { elec, moto } = tools(h);
  assert.ok(h.until(() => elec.available(), 3000), 'interfata nu trimite tensiunea');
  const v0 = elec.now();
  assert.ok(v0 > 12 && v0 < 15, `tensiune ${v0}`);
  const runStep = (id, ms = 30000) => {
    elec.start(id);
    assert.equal(elec.busy(), true);
    assert.ok(h.until(() => !elec.busy(), ms), `pasul ${id} nu s-a terminat`);
    assert.equal(elec.error, null, elec.error);
    return elec.results[id];
  };
  const rest = runStep('rest');
  assert.ok(Math.abs(rest.v - 12.62) < 0.06, `repaus ${rest.v}`);
  assert.equal(rest.verdict.title, 'Bună');
  assert.ok(fresh(h, 'rpm') === null || fresh(h, 'rpm') < 50, 'motorul simulat trebuia oprit');

  const cr = runStep('crank');
  assert.ok(cr.min > 9.6 && cr.min < 10.4, `minim la demaror ${cr.min}`);
  assert.ok(cr.v0 > 12.4 && cr.v0 < 13, `inainte ${cr.v0}`);
  assert.ok(cr.v1 > cr.v0 + 0.3, `dupa ${cr.v1}`); // a pornit si incarca
  assert.equal(cr.verdict.level, 'ok');
  assert.ok(cr.tmin >= 1200 && cr.tmin < 2300, `minimul la ${cr.tmin} ms`);
  assert.equal(cr.env.length, 60);
  assert.ok(h.lines.some((l) => l.includes('"s":"vcap"')));
  assert.ok(h.until(() => polling(h), 5000), 'citirea live nu a continuat dupa captura');

  const idle = runStep('idle');
  assert.ok(idle.v > 13.4 && idle.v < 14.3, `ralanti ${idle.v}`);
  assert.equal(idle.verdict.level, 'ok');

  elec.lights = false;
  const rev = runStep('rev');
  assert.ok(Math.abs(rev.v - 14.2) < 0.1, `5000 rot/min: ${rev.v}`);
  assert.equal(rev.verdict.title, 'Încărcare corectă');
  assert.ok(rev.rpm > 4500 && rev.rpm < 5500, `turatie ${rev.rpm}`);
  assert.equal(rev.rpmWarn, undefined);
  assert.equal(h.sent.at(-1), 'SIM thr=0'); // demo: inapoi la ralanti

  const r = buildReport({ model: h.model, elec, moto, settings: h.settings });
  assert.match(r, /Bateria în repaus: 12,6\d V — Bună/);
  assert.match(r, /Pornirea \(demarorul\): minim (9,[6-9]|10,[0-3])\d V/);
  assert.match(r, /~5000 rot\/min \(lumini stinse, \d{4} rot\/min\): 14,[12]\d V — Încărcare corectă/);
  for (const s of ELEC_STEPS) assert.ok(elec.results[s.id], s.id);
  elec.stop(true);
  assert.equal(h.sent.at(-1), 'SIM thr=0 auto=1');
});

test('demo: captura oprita (VCAP STOP) nu opreste citirea live; fara intrare de tensiune -> eroare clara', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h), 20000));
  const { elec } = tools(h);
  elec.start('crank');
  assert.ok(h.until(() => elec.state === 'capture', 10000));
  h.run(800);
  elec.stop(true);
  assert.ok(h.sent.includes('VCAP STOP'));
  assert.equal(elec.busy(), false);
  assert.ok(h.until(() => h.lines.some((l) => l.includes('"t":"vcap"') && l.includes('"s":"abort"')), 3000));
  h.send('SIM auto=1');
  assert.ok(h.until(() => polling(h), 10000));
  // fara liniile "vbat" (intrare oprita): pasul de masurare spune de ce nu are valori
  h.send('CFG vb=0');
  h.run(1500);
  assert.ok(h.until(() => !elec.available(), 5000));
  const e2 = new ElecTest({ model: h.model, session: h.session, schedule: h.schedule, cancel: h.cancel, demo: () => false });
  e2.start('rest');
  assert.ok(h.until(() => !e2.busy(), 10000));
  assert.match(e2.error, /Nu am primit tensiunea bateriei/);
});
