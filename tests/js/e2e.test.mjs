// Aplicatia Piaggio MIU cap-coada, fara browser: firmware-ul real (WebAssembly, simulator MIU) +
// modelul + sesiunea + asistentul de invatare, pe ceas virtual.
import assert from 'node:assert/strict';
import test from 'node:test';
import { startMiu } from './harness.mjs';
import { SIM_PROFILE, fieldValue, setField } from '../../docs/js/profiles.js';
import { Wizard } from '../../docs/js/wizard.js';
import { kwpStatus, obdCode } from '../../docs/js/dtc.js';

const fresh = (h, k) => {
  const m = h.model.metric(k);
  return m && !m.stale && Number.isFinite(m.v) ? m.v : null;
};
const key = (c) => `${c.lid}:${c.f.off}:${c.f.len}`;
const dtcReads = (h) => h.lines.filter((l) => l.includes('"t":"dtcd"')).length;
const readDtc = (h, cmd) => {
  const n = dtcReads(h);
  h.send(cmd);
  return h.until(() => dtcReads(h) > n, 10000);
};

test('demo: conectare -> identificare -> profilul simulatorului -> citire ciclica', async () => {
  const h = await startMiu({ settings: { adc: { mode: 'ntc' } } });
  assert.ok(h.until(() => h.model.st.s === 'polling' && fresh(h, 'rpm') !== null, 20000), 'nu a ajuns la citire');
  // interfata 1.2+: intai autotestul (linia K, L9637D, ecoul), apoi calculatorul
  assert.deepEqual(h.sent.slice(0, 5), ['HELLO', 'KTEST', 'CONNECT S', 'INFO', 'POLL L=01,02 l=03 A=1']);
  assert.equal(h.model.dev.ktest, true);
  assert.equal(h.model.ktest.ok, 16);
  assert.equal(h.model.ktest.demo, true);
  assert.equal(h.model.profile.id, 'sim');
  assert.match(h.model.ecu.text, /MIU-SIM/);
  assert.equal(h.model.st.kwp, true);
  assert.equal(h.model.ecu.obdOk, false); // MIU nu e calculator OBD
  h.run(6000);
  const want = ['rpm', 'rpmIdleSp', 'tpsPct', 'tps', 'tpsV', 'eng', 'iat', 'engV', 'iatV', 'batt', 'inj', 'duty', 'adv', 'lambdaV', 'lambdaCorr', 'stepper', 'baro', 'speed', 'lamAdapt', 'idleAdapt', 'hours', 'starts', 'oil', 'adc'];
  for (const k of want) assert.notEqual(fresh(h, k), null, `lipseste ${k}`);
  assert.ok(fresh(h, 'rpm') > 1000 && fresh(h, 'rpm') < 8500);
  assert.ok(fresh(h, 'batt') > 12 && fresh(h, 'batt') < 15);
  assert.ok(Math.abs(fresh(h, 'hours') - 123.4) < 0.3);
  assert.ok(fresh(h, 'starts') >= 812);
  assert.ok(Math.abs(fresh(h, 'baro') - 1004) <= 2);
  // uleiul (NTC extern pe GPIO34, simulat): eng - 3 grade, dar nu sub temperatura mediului (16)
  const exp = Math.max(16, fresh(h, 'eng') - 3);
  assert.ok(Math.abs(fresh(h, 'oil') - exp) < 1.6, `ulei ${fresh(h, 'oil')} vs ${exp}`);
  // marimi care nu exista pe MIU: nimic inventat
  assert.equal(fresh(h, 'map'), null);
  assert.equal(fresh(h, 'load'), null);
  // turatia din aplicatie = octetii 0-1 din 21 01 (harta simulatorului)
  const b = h.model.lids.get('01').bytes;
  assert.equal(fresh(h, 'rpm'), fieldValue(b, SIM_PROFILE.lids['01'].fields[0]));
  assert.ok(h.lines.length > 100);
  for (const l of h.lines) JSON.parse(l);
});

test('demo: erori citite automat, sterse, defect simulat la senzorul clapetei', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => h.model.dtc.done > 0, 20000), 'citirea automata a erorilor nu a avut loc');
  const l = h.model.dtc.kwp.list;
  assert.deepEqual(l.map((x) => obdCode(x.c)), ['P0130', 'P0505']);
  const st = kwpStatus(parseInt(l[0].s, 16));
  assert.equal(st.present, false);
  assert.equal(st.mil, false);
  // stergere: ramane doar ce e prezent acum
  assert.ok(readDtc(h, 'CLEAR'));
  assert.equal(h.model.dtc.clrKwp.ok, true);
  assert.equal(h.model.dtc.kwp.list.length, 0);
  // defect TPS: prezent + martor aprins
  h.send('SIM fault=1');
  h.run(1500);
  assert.ok(readDtc(h, 'DTC'));
  const e = h.model.dtc.kwp.list.find((x) => obdCode(x.c) === 'P0120');
  assert.ok(e, 'P0120 lipseste');
  const s = kwpStatus(parseInt(e.s, 16));
  assert.equal(s.present, true);
  assert.equal(s.mil, true);
  // cat timp defectul e prezent, stergerea nu il face sa dispara
  assert.ok(readDtc(h, 'CLEAR'));
  assert.ok(h.model.dtc.kwp.list.some((x) => obdCode(x.c) === 'P0120'));
  // citirea continua dupa erori
  assert.equal(h.model.st.s, 'polling');
});

test('demo: legatura inchisa si redeschisa -> identificare si citire din nou', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => h.model.st.s === 'polling', 20000));
  h.send('DISCONNECT');
  assert.ok(h.until(() => h.model.st.s === 'idle', 5000));
  const n0 = h.sent.filter((c) => c === 'INFO').length;
  h.send(h.session.connectCmd());
  assert.ok(h.until(() => h.model.st.s === 'polling' && h.sent.filter((c) => c === 'INFO').length > n0, 20000));
  assert.equal(h.model.profile.id, 'sim');
  assert.ok(h.until(() => fresh(h, 'rpm') !== null, 5000));
});

test('demo: ECU necunoscut -> descoperire automata -> asistentul gaseste clapeta, turatia, bateria, temperaturile', async () => {
  const h = await startMiu({ settings: { profileId: 'none' } });
  // descoperirea identificatorilor 21 01..FE
  assert.ok(h.until(() => h.session.phase === 'ready' && h.model.st.s === 'polling', 90000), 'descoperirea nu s-a terminat');
  assert.ok(h.sent.includes('SCAN L'));
  let p = h.model.profile;
  assert.ok(p && !p.builtin && p.id !== 'sim');
  assert.deepEqual(Object.keys(p.lids).sort(), ['01', '02', '03']);
  assert.deepEqual(Object.values(p.lids).map((L) => L.size), [18, 8, 6]);
  assert.equal(h.settings.profileId, p.id);
  assert.ok(h.profiles.get(p.id), 'profilul nou nu e salvat');
  assert.ok(h.storage.getItem('pmiu.profiles.v1').includes(p.id));
  assert.equal(h.sent.filter((c) => c.startsWith('POLL')).pop(), 'POLL l=01,02,03');
  assert.equal(fresh(h, 'rpm'), null); // nimic mapat inca

  const wz = new Wizard({ model: h.model, session: h.session, demo: () => true });
  const run = (id) => {
    wz.start(id, { auto: true });
    assert.equal(h.sent.filter((c) => c.startsWith('POLL')).pop(), 'POLL L=01,02,03'); // invatare: toate la fiecare ciclu
    assert.ok(h.until(() => wz.state === 'done' || wz.state === 'error', 200000), `${id}: nu s-a terminat`);
    assert.equal(wz.state, 'done', wz.error || '');
    return wz.result;
  };
  const apply = (c) => {
    p = setField(h.model.profile, c.lid, c.field);
    h.profiles.save(p);
    h.session.useProfile(p);
  };

  // clapeta: motor oprit, inchisa -> deschisa
  let r = run('tps');
  let top = r[0].cands[0];
  assert.ok(['02:0:2', '01:7:1'].includes(key(top)), `clapeta: ${key(top)}`);
  assert.ok(!r[0].cands.some((c) => c.lid === top.lid && c.f.len === 1 && (c.f.off === top.f.off || c.f.off === top.f.off + 1)), 'bucati din campul de 2 octeti in lista');
  apply(top);
  // dupa invatare: identificatorul cu camp mapat se citeste la fiecare ciclu, restul rar
  assert.equal(h.sent.filter((c) => c.startsWith('POLL')).pop(), `POLL L=${top.lid} l=${['01', '02', '03'].filter((x) => x !== top.lid).join(',')}`);
  h.send('SIM thr=50');
  h.run(3000);
  assert.ok(Math.abs(fresh(h, 'tpsPct') - 50) < 3, `clapeta la 50 %: ${fresh(h, 'tpsPct')}`);
  h.send('SIM thr=0');
  h.run(2000);
  assert.ok(fresh(h, 'tpsPct') < 2);

  // turatia: oprit / ralanti / turat
  r = run('rpm');
  top = r[0].cands[0];
  assert.equal(key(top), '01:0:2');
  assert.deepEqual(top.field, { key: 'rpm', off: 0, len: 2, a: 1, b: 0 });
  assert.ok(top.idleRpm > 1500 && top.idleRpm < 2100 && top.revRpm > 3000 && top.revRpm < 4000);
  apply(top);
  h.run(2000);
  assert.equal(fresh(h, 'rpm'), fieldValue(h.model.lids.get('01').bytes, SIM_PROFILE.lids['01'].fields[0]));

  // bateria: fara multimetru (scale uzuale), apoi cu tensiunile masurate
  r = run('batt');
  top = r[0].cands[0];
  assert.equal(key(top), '01:6:1');
  assert.equal(top.field.a, 0.1);
  assert.ok(Math.abs(top.vOff - 12.55) < 0.1 && Math.abs(top.vRun - 14.2) < 0.1);
  wz.setOpt('v1', '12,55');
  wz.setOpt('v2', 14.2);
  r = wz.reanalyze();
  top = r[0].cands[0];
  assert.equal(key(top), '01:6:1');
  assert.ok(Math.abs(top.field.a - 0.1) < 0.01 && Math.abs(top.field.b) < 0.6, JSON.stringify(top.field));
  apply(r[0].cands[0]);

  // temperaturile: pornire la rece, ralanti ~100 s
  r = run('temp');
  const eng = r.find((g) => g.key === 'eng').cands[0];
  const iat = r.find((g) => g.key === 'iat').cands[0];
  assert.ok(eng && iat, 'lipsesc candidatii de temperatura');
  assert.equal(key(eng), '01:4:1');
  assert.deepEqual([eng.field.a, eng.field.b], [1, -40]);
  assert.ok(eng.rise > 20, `crestere ${eng.rise}`);
  assert.equal(key(iat), '01:5:1');
  assert.deepEqual([iat.field.a, iat.field.b], [1, -40]);
  apply(eng);
  apply(iat);

  // profilul invatat decodeaza la fel ca harta reala a simulatorului
  h.run(3000);
  const b = h.model.lids.get('01').bytes;
  const ref = Object.fromEntries(SIM_PROFILE.lids['01'].fields.filter((f) => f.len).map((f) => [f.key, fieldValue(b, f)]));
  assert.equal(fresh(h, 'rpm'), ref.rpm);
  assert.ok(Math.abs(fresh(h, 'batt') - ref.batt) < 0.15);
  assert.equal(fresh(h, 'eng'), ref.eng);
  assert.equal(fresh(h, 'iat'), ref.iat);
  // profilul salvat contine tot si e ales la urmatoarea conectare (acelasi ECU)
  const saved = h.profiles.get(p.id);
  const keys = Object.values(saved.lids).flatMap((L) => L.fields.map((f) => f.key)).sort();
  assert.deepEqual(keys, ['batt', 'eng', 'iat', 'rpm', 'tpsPct']);
});

test('asistent: fara date (nimic citit) -> eroare clara, nu candidati inventati', async () => {
  const h = await startMiu({ settings: { profileId: 'none', autoScan: false } });
  assert.ok(h.until(() => h.session.phase === 'ready', 20000));
  assert.equal(h.model.profile, null);
  const wz = new Wizard({ model: h.model, session: h.session, demo: () => true });
  wz.start('tps', { auto: true });
  assert.ok(h.until(() => wz.state === 'error' || wz.state === 'done', 60000));
  assert.equal(wz.state, 'error');
  assert.match(wz.error, /Nu am primit/);
  assert.equal(h.session.learn, false);
});

test('autotestul interfetei: trecut, cazuri de defect (fara 12 V, ecou gresit) si reconectarea dupa test', async () => {
  const { ktestVerdict } = await import('../../docs/js/ktest.js');
  const h = await startMiu();
  const notices = [];
  const verdicts = [];
  h.session.on('notice', (lvl, txt) => notices.push([lvl, txt]));
  h.session.on('ktest', (v) => verdicts.push(v));
  assert.ok(h.until(() => h.model.st.s === 'polling', 20000));
  // pornit manual in timpul citirii: inchide sesiunea, apoi reconecteaza singur
  const n0 = h.sent.length;
  h.session.ktest();
  assert.ok(h.until(() => verdicts.length === 1, 5000));
  assert.equal(verdicts[0].ok, true);
  assert.equal(verdicts[0].level, 'ok');
  assert.equal(verdicts[0].title, 'Interfața funcționează');
  assert.deepEqual(verdicts[0].items.map((x) => x.id), ['vbat', 'idle', 'loop', 'rel', 'echo']); // in demo divizorul e mereu "montat"
  assert.match(verdicts[0].items[0].value, /^1[234],\d V$/); // motorul simulat merge: 12,6–14 V
  assert.ok(h.until(() => h.model.st.s === 'polling', 20000), 'nu a reluat citirea');
  assert.deepEqual(h.sent.slice(n0, n0 + 2), ['KTEST', 'CONNECT S']);
  // fara 12 V: testul cade, aplicatia NU incearca MIU-ul si spune ce sa verifici
  h.send('SIM kt=1');
  h.run(50);
  const n1 = h.sent.length;
  h.session.ktest();
  assert.ok(h.until(() => verdicts.length === 2, 5000));
  h.run(3000);
  assert.equal(verdicts[1].ok, false);
  // cu divizorul de tensiune (in demo e mereu), primul pas spune direct cauza: nu ajung 12 V
  assert.equal(verdicts[1].first.id, 'vbat');
  assert.match(verdicts[1].text, /Nu ajung 12 V/);
  assert.match(verdicts[1].items.find((i) => i.id === 'idle').fix, /lipsesc cei 12 V/);
  assert.ok(!h.sent.slice(n1).some((c) => c.startsWith('CONNECT')), 'a incercat MIU-ul cu interfata defecta');
  assert.equal(h.model.st.s, 'idle');
  assert.match(notices.at(-1)[1], /^Nu ajung 12 V la interfață\. /);
  // fara divizor (fara tensiune masurata): linia K jos -> VS, rezistorul de 510 ohm sau K la masa
  const v = ktestVerdict({ ...h.model.ktest, vb: undefined });
  assert.equal(v.first.id, 'idle');
  assert.match(v.text, /510 Ω/);
  // ecou gresit (zgomot / masa)
  h.send('SIM kt=3');
  h.run(50);
  h.session.ktest({ reconnect: true });
  assert.ok(h.until(() => verdicts.length === 3, 5000));
  assert.equal(verdicts[2].first.id, 'echo');
  assert.match(verdicts[2].items.at(-1).value, /11 din 16/);
  assert.match(verdicts[2].text, /0xF0 → 0xF8/);
  // reparat: testul trece si conectarea la MIU porneste singura
  h.send('SIM kt=0');
  h.run(50);
  h.session.ktest({ reconnect: true });
  assert.ok(h.until(() => verdicts.length === 4, 5000));
  assert.equal(verdicts[3].ok, true);
  assert.ok(h.until(() => h.model.st.s === 'polling', 30000), 'nu s-a reconectat dupa reparare');
  // alimentare slaba (avertisment, nu blocheaza)
  const w = ktestVerdict({ idle: 1, loop: 1, rel: 1, n: 16, ok: 16, first: -1, vb: 900, baud: 10400 }, { on: true, ratio: 11, cal: 1 });
  assert.equal(w.ok, true);
  assert.equal(w.level, 'warn');
  assert.match(w.items[0].value, /9,9 V/);
  // TX nu ajunge pe linie
  const x = ktestVerdict({ idle: 1, loop: 0, rel: 0, n: 0, ok: 0, first: -1 });
  assert.equal(x.first.id, 'loop');
  assert.match(x.text, /D3 → L9637D pin 4/); // placa implicita: Arduino Nano ESP32 (pinii pe DevKit: board.test.mjs)
  assert.equal(x.items.find((i) => i.id === 'echo').skip, true);
  // RX pe alt pin: bucla pe pin merge, UART-ul nu primeste nimic
  const y = ktestVerdict({ idle: 1, loop: 1, rel: 1, n: 16, ok: 0, first: 0, sent: '55' });
  assert.match(y.text, /la D2 \(Arduino Nano ESP32\)/);
  for (const l of h.lines) JSON.parse(l);
});
