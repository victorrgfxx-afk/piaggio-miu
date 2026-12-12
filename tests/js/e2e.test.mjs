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
  assert.deepEqual(h.sent.slice(0, 4), ['HELLO', 'CONNECT S', 'INFO', 'POLL L=01,02 l=03 A=1']);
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
