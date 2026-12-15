import assert from 'node:assert/strict';
import test from 'node:test';
import { SIM_PROFILE, autoProfile, coverage, decodeLid, exportProfile, fieldRaw, fieldValue, findProfile, importProfile, removeField, setField, validateProfile } from '../../docs/js/profiles.js';
import { ADC_DEFAULTS, adcValue, ntcMv, ntcTemp } from '../../docs/js/sensors.js';
import { OBD_TEXT, SEV, codeGroup, explain, kwpStatus, nrcText, obdCode, obdText } from '../../docs/js/dtc.js';
import { decodePid, supportedFromHex } from '../../docs/js/obd.js';
import { planPoll } from '../../docs/js/planner.js';
import { Model } from '../../docs/js/model.js';
import { battCandidates, contrast, niceness, rpmCandidates, tempCandidates, tpsCandidates } from '../../docs/js/learn.js';
import { METRICS, fieldTargets, sourceIndex } from '../../docs/js/metrics.js';
import { memStorage } from './harness.mjs';
import { ProfileStore } from '../../docs/js/store.js';
import { DEVICE_PREFIX, Session } from '../../docs/js/session.js';

test('campuri: big/little endian, cu semn, biti, raspuns prea scurt', () => {
  const b = [0x12, 0x34, 0xff, 0x80, 0x05];
  assert.equal(fieldRaw(b, { off: 0, len: 2 }), 0x1234);
  assert.equal(fieldRaw(b, { off: 0, len: 2, le: true }), 0x3412);
  assert.equal(fieldRaw(b, { off: 2, len: 1, signed: true }), -1);
  assert.equal(fieldRaw(b, { off: 2, len: 2, signed: true }), -128); // 0xFF80
  assert.equal(fieldRaw(b, { off: 4, bit: 0 }), 1);
  assert.equal(fieldRaw(b, { off: 4, bit: 1 }), 0);
  assert.equal(fieldRaw(b, { off: 4, len: 2 }), null);
  assert.equal(fieldValue([100], { off: 0, a: 0.5, b: -20 }), 30);
  assert.equal(fieldValue([], { off: 0 }), null);
});

test('profilul simulatorului: decodare 21 01 cunoscuta', () => {
  // 1950 rpm, tinta 1950, 60 C, 25 C, 13,8 V, 20 grade, 3 ms, ...
  const d = [0x07, 0x9e, 0x07, 0x9e, 100, 65, 138, 40, 0x02, 0xee, 70, 90, 136, 100, 0x03, 0xec, 0, 0b000101];
  const v = Object.fromEntries(decodeLid(SIM_PROFILE, '01', d).map((x) => [x.key, x.v]));
  assert.equal(v.rpm, 1950);
  assert.equal(v.eng, 60);
  assert.equal(v.iat, 25);
  assert.ok(Math.abs(v.batt - 13.8) < 1e-9);
  assert.equal(v.tps, 20);
  assert.ok(Math.abs(v.inj - 3.0) < 1e-9);
  assert.equal(v.adv, 15);
  assert.equal(v.lambdaV, 450);
  assert.equal(v.lambdaCorr, 2);
  assert.equal(v.baro, 1004);
  assert.equal(v.fRun, 1);
  assert.equal(v.fClosed, 0);
  assert.equal(v.fLoop, 1);
  assert.equal(coverage(SIM_PROFILE, '01').size, 18);
});

test('validare / import / export profil', () => {
  const bad = validateProfile({ name: 'x', lids: { ZZ: {}, '1': { fields: [{ key: 'rpm', off: 0, len: 3 }, { key: 'eng', off: 2 }, { key: 'f', off: 1, bit: 9 }] } } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length === 3, bad.errors.join('; '));
  assert.deepEqual(Object.keys(bad.profile.lids), ['01']);
  assert.deepEqual(bad.profile.lids['01'].fields, [{ key: 'eng', off: 2, len: 1, a: 1, b: 0 }]);
  const e = exportProfile(SIM_PROFILE);
  assert.equal(e.profile.builtin, undefined);
  const back = importProfile(JSON.parse(JSON.stringify(e)));
  assert.equal(back.ok, true);
  assert.deepEqual(back.profile.lids, JSON.parse(JSON.stringify(SIM_PROFILE.lids)));
  assert.equal(importProfile({ app: 'altceva' }).ok, true); // obiect gol -> profil gol valid
  assert.equal(validateProfile(null).ok, false);
});

test('alegerea profilului dupa textul de identificare', () => {
  const store = new ProfileStore(memStorage());
  assert.equal(findProfile(store.all(), 'MIU-SIM DEMO 0000 DEMO-0001').id, 'sim');
  assert.equal(findProfile(store.all(), 'MIU G3 2345'), null);
  const p = autoProfile('MIU G3 1234567 SW-0042', new Map([['01', { n: 22, d: '00' }], ['05', { n: 4 }]]));
  assert.deepEqual(Object.keys(p.lids), ['01', '05']);
  assert.equal(p.lids['01'].size, 22);
  assert.deepEqual(p.match, ['1234567']);
  store.save(p);
  assert.equal(findProfile(store.all(), 'MIU G3 1234567 SW-0042').id, p.id);
  // persistat si recitit
  const store2 = new ProfileStore(store.s);
  assert.equal(store2.get(p.id).name, p.name);
  assert.throws(() => store.save(SIM_PROFILE));
  const c = store.copyOf(SIM_PROFILE, 'Al meu');
  assert.equal(c.builtin, undefined);
  assert.notEqual(c.id, 'sim');
});

test('setField: o marime mapata o data, suprapunerile inlocuite, bitii raman', () => {
  let p = { id: 'u1', name: 'x', lids: { '01': { rate: 'fast', fields: [{ key: 'rpm', off: 0, len: 2, a: 1, b: 0 }, { key: 'fRun', off: 5, bit: 0 }, { key: 'eng', off: 5, len: 1, a: 1, b: -40 }] } } };
  p = setField(p, '02', { key: 'rpm', off: 2, len: 2, a: 0.25, b: 0 });
  assert.deepEqual(p.lids['01'].fields.map((f) => f.key), ['fRun', 'eng']);
  assert.deepEqual(p.lids['02'].fields, [{ key: 'rpm', off: 2, len: 2, a: 0.25, b: 0 }]);
  p = setField(p, '01', { key: 'iat', off: 4, len: 2, a: 1, b: -40 }); // acopera octetul 5 (eng)
  assert.deepEqual(p.lids['01'].fields.map((f) => f.key), ['iat', 'fRun']);
  p = removeField(p, '01', 'fRun');
  assert.deepEqual(p.lids['01'].fields.map((f) => f.key), ['iat']);
  const fromBuiltin = setField(SIM_PROFILE, '01', { key: 'oil', off: 16, len: 1, a: 1, b: -40 });
  assert.equal(fromBuiltin.builtin, undefined);
  assert.equal(SIM_PROFILE.lids['01'].fields.find((f) => f.key === 'speed').off, 16); // originalul neatins
});

test('NTC (ulei): ecuatia Beta dus-intors, capete de plaja', () => {
  for (const t of [0, 25, 60, 90, 110, 130]) assert.ok(Math.abs(ntcTemp(ntcMv(t)) - t) < 0.01, `${t}`);
  assert.ok(Math.abs(ntcMv(25) - (3300 * 10000) / 12200) < 0.01);
  assert.equal(ntcTemp(5), null); // scurt la masa
  assert.equal(ntcTemp(3299), null); // fir intrerupt
  assert.equal(adcValue(1000, { ...ADC_DEFAULTS, mode: 'none' }), null);
  assert.equal(adcValue(1000, { ...ADC_DEFAULTS, mode: 'linear', a: 0.1, b: -10 }), 90);
  // rezolutia la 100 C cu 2,2 kOhm: ~17 mV / grad
  assert.ok(ntcMv(99.5) - ntcMv(100.5) > 12);
});

test('coduri de eroare: SAE J2012 si octetul de stare KWP2000', () => {
  assert.equal(obdCode('0120'), 'P0120');
  assert.equal(obdCode('4123'), 'C0123');
  assert.equal(obdCode('C001'), 'U0001');
  assert.equal(obdCode('1234'), 'P1234');
  assert.equal(obdText('P0120').exact, true);
  assert.equal(obdText('P1234').exact, false);
  const s = kwpStatus('E1');
  assert.equal(s.present, true);
  assert.equal(s.mil, true);
  assert.equal(s.symptom.length, 1);
  const m = kwpStatus(0x20);
  assert.equal(m.present, false);
  assert.equal(m.storage, 1);
  assert.equal(nrcText('22'), 'condiții nepotrivite (ex. motorul pornit)');
  assert.match(nrcText('99'), /0x99/);
});

test('erori pe intelesul oricui: fiecare cod cunoscut are gravitate, efect si sfat', () => {
  for (const code of Object.keys(OBD_TEXT)) {
    const e = explain(code, 'E0');
    assert.ok(e.group, `${code} nu are grup`);
    assert.ok([0, 1, 2].includes(e.sev), `${code} fara gravitate`);
    assert.ok(e.eff.length > 20, `${code} fara efect`);
    assert.ok(e.ride && e.ride.label && e.ride.text && ['ok', 'warn', 'bad'].includes(e.ride.tone), `${code} fara sfat`);
    assert.doesNotMatch(e.text + e.eff + e.ride.text, /undefined|null|\bNaN\b/);
  }
  // clapeta = intrarea principala la alfa-N: grav; incalzirea sondei: poti circula
  assert.equal(explain('P0120').sev, 2);
  assert.equal(explain('P0120').ride.label, 'Nu forța motorul');
  assert.equal(explain('P0135').ride.label, SEV[0].label);
  assert.equal(explain('P0130').sev, 1);
  // starea: memorat (01) nu e activ acum; intermitent (10) si prezent (11) sunt
  assert.equal(explain('P0130', 0x20).now, false);
  assert.equal(explain('P0130', 0x40).now, true);
  assert.equal(explain('P0130', 0xe0).now, true);
  assert.equal(explain('P0130').now, true); // OBD mod 03: fara octet de stare
  // sfaturi specifice: imobilizator, supraincalzire, ABS
  assert.equal(explain('P0513').ride.label, 'Motorul nu pornește');
  assert.equal(explain('P0217').ride.label, 'Oprește motorul');
  assert.equal(codeGroup('C1021'), 'chassis');
  assert.match(explain('C1021').eff, /ABS/);
  // coduri fara sens cunoscut: fara gravitate inventata
  assert.equal(explain('P1607').sev, null);
  assert.equal(explain('P1607').ride, null);
  assert.match(explain('P1607').text, /specific Piaggio/);
  assert.equal(explain('B1000').sev, null);
  assert.equal(codeGroup('P0999'), null);
  assert.equal(codeGroup('xyz'), null);
});

test('OBD mod 01: formule si PID-uri suportate', () => {
  assert.equal(decodePid(0x0c, [0x1a, 0xf8]), 1726);
  assert.equal(decodePid(0x05, [130]), 90);
  assert.equal(decodePid(0x0c, [0x1a]), null);
  const s = supportedFromHex('BE1FA813');
  assert.ok(s.has(0x01) && s.has(0x0c) && s.has(0x20) && !s.has(0x02));
});

test('planificare POLL: rapid / rar / invatare / urmarire / OBD / ADC / limita', () => {
  const m = new Model({ settings: {} });
  m.setProfile(SIM_PROFILE);
  assert.equal(planPoll(m).spec, 'POLL L=01,02 l=03');
  assert.equal(planPoll(m, { learn: true, adc: true }).spec, 'POLL L=01,02,03 A=1');
  assert.equal(planPoll(m, { watch: ['03', 0x07] }).spec, 'POLL L=01,02,03,07');
  m.lidUnsup.set('02', 'NRC 31');
  assert.equal(planPoll(m).spec, 'POLL L=01 l=03');
  // ECU care raspunde si la OBD: doar ce nu acopera profilul
  m.st.obd = true;
  m.ecu.obdsup = new Set([0x0c, 0x05, 0x0b, 0x5c, 0x42]);
  assert.equal(planPoll(m).spec, 'POLL L=01 l=03 o=0B,5C');
  m.setProfile(null);
  assert.equal(planPoll(m).spec, 'POLL O=0C o=05,42,0B,5C');
  m.st.obd = false;
  assert.equal(planPoll(m).empty, true);
  const big = { lids: {} };
  for (let i = 1; i <= 60; i++) big.lids[i.toString(16).toUpperCase().padStart(2, '0')] = { rate: i % 2 ? 'fast' : 'slow', fields: [{ key: 'x', off: 0 }] };
  m.setProfile(big);
  const p = planPoll(m);
  assert.equal(p.fast.length + p.slow.length, 48);
  assert.equal(p.fast.length, 30);
});

test('metrici: fiecare camp tinta e afisabil, sursele indexate', () => {
  const idx = sourceIndex();
  for (const t of fieldTargets()) if (!t.bit) assert.ok(idx.get(`p:${t.key}`).has(t.key));
  assert.ok(idx.get('calc').has('duty'));
  for (const [k, m] of Object.entries(METRICS)) assert.ok(m.name && m.unit !== undefined && m.src.length, k);
  // MIU nu are turbo si nici debitmetru: nu exista asemenea marimi inventate
  assert.equal(METRICS.boost, undefined);
  assert.equal(METRICS.maf, undefined);
});

// ---------------------------------------------------------------- invatare pe date sintetice
function cap(rows) {
  const samples = new Map();
  for (const [lid, gen, n = 12] of rows) {
    const a = [];
    for (let i = 0; i < n; i++) a.push({ at: i * 100, b: gen(i) });
    samples.set(lid, a);
  }
  return { samples };
}
const noise = (i, amp = 1) => [0, amp, 0, -amp][i % 4];

test('invatare: clapeta, turatie, baterie pe date sintetice cu zgomot', () => {
  // 21 05: [tps 0.4 %/bit][rpm hi][rpm lo][batt 0.1V][constanta]
  const fr = (tps, rpm, batt) => (i) => [tps + (i % 2), (rpm >> 8) & 255, (rpm + noise(i, 9)) & 255, batt, 0x55];
  const closed = cap([['05', fr(20, 0, 125)]]);
  const open = cap([['05', fr(230, 0, 125)]]);
  const t = tpsCandidates(closed, open);
  assert.equal(t[0].lid, '05');
  assert.equal(t[0].f.off, 0);
  assert.ok(Math.abs(t[0].field.a * 210 - 100) < 1);
  assert.equal(contrast(closed, closed).length, 0);

  const off = cap([['05', fr(20, 0, 125)]]);
  const idle = cap([['05', fr(20, 1650, 138)]]);
  const rev = cap([['05', fr(60, 3600, 142)]]);
  const r = rpmCandidates(idle, rev, off);
  assert.equal(`${r[0].f.off}:${r[0].f.len}`, '1:2');
  assert.equal(r[0].field.a, 1);
  const b = battCandidates(off, cap([['05', fr(20, 3000, 142)]]));
  assert.equal(b[0].f.off, 3);
  assert.equal(b[0].field.a, 0.1);
  assert.equal(niceness(0.1), 1);
  assert.equal(niceness(0.0071), 0.2);
});

test('invatare: temperaturi la pornirea la rece (codare +40)', () => {
  // 21 07: [motor +40][aer +40][constanta 0x38 = 16 C "fals"][contor crescator]
  const trend = cap([['07', (i) => [56 + Math.floor(i / 4), 57 + (i > 60 ? 1 : 0), 0x38, i & 255], 120]]);
  const r = tempCandidates(trend, { t0: 16 });
  assert.equal(r.eng[0].f.off, 0);
  assert.deepEqual([r.eng[0].field.a, r.eng[0].field.b], [1, -40]);
  assert.equal(r.iat[0].f.off, 1); // senzorul care se misca bate constanta care "arata" 16 C
  assert.ok(r.iat.some((c) => c.f.off === 2));
  assert.ok(!r.eng.some((c) => c.f.off === 3)); // contorul porneste de la 0, nu de la temperatura mediului
});

test('interfata gresita (alt dispozitiv cu Nordic UART): nicio comanda MIU, cerere de deconectare', async () => {
  assert.equal(DEVICE_PREFIX, 'PiaggioMIU');
  const model = new Model({ settings: {} });
  const sent = [];
  const settings = { autoPoll: true, autoDtc: true, autoScan: true };
  const s = new Session({ model, profiles: new ProfileStore(memStorage()), settings, send: (c) => sent.push(c), schedule: () => 0, cancel: () => {} });
  const wrong = [];
  s.on('wrongdev', (d) => wrong.push(d));
  // de ex. interfata Patrol DDE (alt firmware, alt vehicul): raspunde la HELLO cu alt nume
  s.hello(false);
  model.handle('{"t":"hello","fw":"1.4.0","dev":"PatrolDDE","proto":1,"demo":false}');
  model.handle('{"t":"st","s":"idle","link":""}');
  model.handle('{"t":"st","s":"connected","link":"K"}');
  assert.deepEqual(wrong, ['PatrolDDE']);
  assert.deepEqual(sent, ['HELLO'], 'fara CONNECT / INFO / DTC catre alta interfata');
  for (const c of ['CLEAR', 'DTC', 'POLL L=01', 'RAW! 14 FF 00']) await assert.rejects(s.send(c), /PatrolDDE/);
  assert.deepEqual(sent, ['HELLO']);
  // interfata corecta (si cu sufix in nume): fluxul normal, CONNECT dupa prima stare
  s.reset();
  sent.length = 0;
  for (const dev of ['PiaggioMIU', 'PiaggioMIU-2']) {
    s.reset();
    sent.length = 0;
    s.hello(false);
    model.handle(`{"t":"hello","fw":"1.0.0","dev":"${dev}","proto":1}`);
    model.handle('{"t":"st","s":"idle","link":""}');
    assert.deepEqual(sent, ['HELLO', 'CONNECT A'], dev);
  }
  assert.deepEqual(wrong, ['PatrolDDE']);
});
