// Bordul, fara browser: viteza din GPS (Geolocation simulat), cursa, martorii si starea pe intelesul
// oricui, pe datele reale ale firmware-ului (WebAssembly, simulatorul MIU), pe ceas virtual.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memStorage, startMiu } from './harness.mjs';
import { COLD_C, bordCodes, bordState, speedMaxOf, speedSrcText } from '../../docs/js/bord.js';
import { GPS_ACC_MAX, Gps, haversine, speedFrom } from '../../docs/js/gps.js';
import { Model } from '../../docs/js/model.js';
import { Moto } from '../../docs/js/moto.js';
import { Trip } from '../../docs/js/trip.js';

// Geolocation simulat: watchPosition inregistreaza functiile; testul trimite pozitii.
function fakeGeo() {
  const w = new Map();
  let id = 0;
  return {
    watchPosition(ok, err, opts) {
      w.set(++id, { ok, err, opts });
      return id;
    },
    clearWatch(i) {
      w.delete(i);
    },
    send(p) {
      for (const x of w.values()) x.ok(p);
    },
    fail(code) {
      for (const x of w.values()) x.err({ code });
    },
    get n() {
      return w.size;
    },
    get opts() {
      return [...w.values()][0].opts;
    },
  };
}
const pos = (lat, lon, { acc = 5, speed = null, t } = {}) => ({ coords: { latitude: lat, longitude: lon, accuracy: acc, speed }, timestamp: t });
const polling = (h) => h.model.st.s === 'polling' && h.model.metric('rpm') && !h.model.metric('rpm').stale;

test('GPS: distanta haversine si viteza din pozitii', () => {
  // 0,001 grade de latitudine = 111,19 m (raza medie 6371,0088 km)
  const d = haversine({ lat: 44.4, lon: 26.1 }, { lat: 44.401, lon: 26.1 });
  assert.ok(Math.abs(d - 111.195) < 0.01, String(d));
  assert.equal(speedFrom({ speed: 10, t: 0 }, null), 36); // m/s -> km/h
  assert.equal(speedFrom({ speed: null, t: 0 }, null), null);
  // fara viteza de la GPS: din doua pozitii la 2 s distanta
  const a = { lat: 44.4, lon: 26.1, acc: 5, t: 0 };
  const b = { lat: 44.4002, lon: 26.1, acc: 5, t: 2000, speed: null };
  assert.ok(Math.abs(speedFrom(b, a) - (22.239 / 2) * 3.6) < 0.05);
  // deplasare sub incertitudinea pozitiei: pe loc
  assert.equal(speedFrom({ ...b, lat: 44.40001, acc: 8 }, a), 0);
  // intervale prea lungi / prea scurte: necunoscut
  assert.equal(speedFrom({ ...b, t: 20000 }, a), null);
  assert.equal(speedFrom({ ...b, t: 300 }, a), null);
});

test('GPS: permisiune, precizie, viteza in model (sursa GPS), oprire', () => {
  let t = 1000;
  const model = new Model({ now: () => t });
  const geo = fakeGeo();
  const g = new Gps({ model, geo, now: () => t });
  const states = [];
  g.on('state', (s) => states.push(s));
  assert.equal(g.state, 'off');
  assert.equal(g.start(), true);
  assert.equal(g.running, true);
  assert.equal(geo.opts.enableHighAccuracy, true);
  assert.equal(g.state, 'asking');
  // fix imprecis: nu se foloseste
  geo.send(pos(44.4, 26.1, { acc: GPS_ACC_MAX + 15, speed: 12 }));
  assert.equal(g.state, 'weak');
  assert.equal(model.metric('speed').v, null);
  // fix bun, cu viteza: 12,5 m/s = 45 km/h
  geo.send(pos(44.4, 26.1, { acc: 6, speed: 12.5, t: 10000 }));
  assert.equal(g.state, 'on');
  const m = model.metric('speed');
  assert.equal(m.v, 45);
  assert.equal(m.src.gps, true);
  assert.equal(speedSrcText(m.src), 'GPS');
  // zgomotul pe loc (sub 3 km/h): 0
  t += 1000;
  geo.send(pos(44.4, 26.1, { acc: 6, speed: 0.6, t: 11000 }));
  assert.equal(model.metric('speed').v, 0);
  // fara viteza de la browser: din pozitii (22,24 m in 2 s = 40 km/h)
  t += 2000;
  geo.send(pos(44.4002, 26.1, { acc: 5, speed: null, t: 13000 }));
  assert.ok(Math.abs(model.metric('speed').v - 40.03) < 0.05, String(model.metric('speed').v));
  // valoarea expira daca GPS-ul tace
  t += 7000;
  assert.equal(model.metric('speed').stale, true);
  // oprit: modelul uita viteza GPS, browserul nu mai trimite
  g.stop();
  assert.equal(geo.n, 0);
  assert.equal(model.gps, null);
  assert.equal(g.state, 'off');
  // permisiune refuzata
  g.start();
  geo.fail(1);
  assert.equal(g.state, 'denied');
  assert.equal(g.running, false);
  assert.equal(geo.n, 0);
  // semnal pierdut (timeout): ramane pornit, stare "slab"
  g.start();
  geo.fail(3);
  assert.equal(g.state, 'weak');
  assert.equal(g.running, true);
  assert.deepEqual(states.slice(0, 3), ['asking', 'weak', 'on']);
  // fara Geolocation in browser
  const g2 = new Gps({ model, geo: null });
  assert.equal(g2.state, 'unavailable');
  assert.equal(g2.start(), false);
});

test('cursa: distanta, timp in miscare, medie, maxima, pauze, resetare, salvare', () => {
  let t = 1000;
  const model = new Model({ now: () => t });
  const storage = memStorage();
  const trip = new Trip({ model, storage, clock: () => 5e12 + t });
  // 36 km/h timp de 60 s (o valoare pe secunda) = 0,6 km
  for (let i = 0; i <= 60; i++) {
    model.gpsFix(36, 5);
    t += 1000;
  }
  assert.ok(Math.abs(trip.d.km - 0.6) < 1e-9, String(trip.d.km));
  assert.equal(trip.d.movingMs, 60000);
  assert.equal(trip.d.maxKmh, 36);
  assert.equal(trip.srcText(), 'GPS');
  // un varf izolat (zgomot) nu devine viteza maxima
  model.gpsFix(140, 5);
  t += 1000;
  model.gpsFix(36, 5);
  t += 1000;
  assert.equal(trip.d.maxKmh, 36);
  // o pauza in date (legatura / semnalul pierdut 30 s): nu se integreaza
  const km = trip.d.km;
  t += 30000;
  model.gpsFix(36, 5);
  assert.equal(trip.d.km, km);
  // oprit la semafor: distanta si timpul in miscare nu cresc
  for (let i = 0; i < 20; i++) {
    t += 1000;
    model.gpsFix(0, 5);
  }
  const moving = trip.d.movingMs;
  t += 1000;
  model.gpsFix(0, 5);
  assert.equal(trip.d.movingMs, moving);
  assert.ok(trip.avgKmh() > 30 && trip.avgKmh() < 80);
  // salvata: o cursa noua o reia din memorie
  trip.save();
  const again = new Trip({ model: new Model({ now: () => t }), storage });
  assert.ok(Math.abs(again.d.km - trip.d.km) < 1e-12);
  assert.equal(again.d.maxKmh, trip.d.maxKmh);
  trip.reset();
  assert.equal(trip.d.km, 0);
  assert.equal(new Trip({ storage }).d.km, 0);
});

test('bord: viteza de la MIU are prioritate fata de GPS; scala vitezometrului', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h), 20000));
  h.send('SIM thr=40');
  assert.ok(h.until(() => (h.model.metric('speed').v || 0) > 10, 30000), 'viteza simulatorului nu creste');
  h.model.gpsFix(77, 5); // GPS pornit in paralel
  h.run(1500);
  const m = h.model.metric('speed');
  assert.equal(m.src.p, 'speed');
  assert.notEqual(m.v, 77);
  assert.equal(speedSrcText(m.src), 'MIU');
  assert.equal(speedMaxOf({}), 140);
  assert.equal(speedMaxOf({ speedMax: 120 }), 120);
  assert.equal(speedMaxOf({ speedMax: 97 }), 140);
});

test('bord: martori si stare pe intelesul oricui, din datele reale (demo)', async () => {
  // fara legatura cu MIU
  let B = bordState(new Model(), {});
  assert.equal(B.level, 'unk');
  assert.equal(B.title, 'Fără legătură cu MIU');
  assert.equal(B.lit.length, 0);
  const h = await startMiu();
  assert.ok(h.until(() => polling(h) && h.model.dtc.done > 0, 20000));
  h.run(1500);
  B = bordState(h.model, h.settings);
  // erorile demo (P0130, P0505) sunt doar memorate: martorul motorului stins, totul in regula
  assert.deepEqual(B.codes.map((c) => c.code), ['P0130', 'P0505']);
  assert.equal(B.active.length, 0);
  assert.equal(B.lamps.eng, 'off');
  assert.equal(B.level, 'ok');
  assert.equal(B.title, 'Totul în regulă');
  assert.match(B.text, /nicio eroare activă \(2 memorate\)/i);
  // motorul porneste rece in simulator: martor albastru
  assert.ok(B.eng < COLD_C, String(B.eng));
  assert.equal(B.lamps.temp, 'blue');
  assert.ok(B.lit.some((l) => l.k === 'temp' && l.tone === 'blue'));
  // fara modul ABS cunoscut: martorul ABS nu apare
  assert.equal(B.lamps.abs, 'hidden');
  // bateria (din profilul MIU): motorul merge sub 4500 rot/min -> fara verdict de incarcare
  assert.ok(B.batt > 12 && B.batt < 15);
  assert.equal(B.lamps.batt, 'off');
  // defect prezent la clapeta: martorul se aprinde, gravitate maxima, sfat pe inteles
  h.send('SIM fault=1');
  h.run(1500);
  h.send('DTC');
  assert.ok(h.until(() => bordCodes(h.model).some((c) => c.code === 'P0120'), 15000));
  h.run(500);
  B = bordState(h.model, h.settings);
  assert.equal(B.active[0].code, 'P0120');
  assert.equal(B.lamps.eng, 'on');
  assert.equal(B.level, 'bad');
  assert.equal(B.title, 'Nu forța motorul');
  assert.match(B.text, /1 eroare activă/);
  assert.ok(B.lit.some((l) => l.k === 'eng'));
  // pragul de temperatura ales de utilizator: martor rosu, "opreste motorul"
  B = bordState(h.model, { ...h.settings, tempWarn: Math.max(1, Math.floor(B.eng) - 1) });
  assert.equal(B.lamps.temp, 'red');
  assert.equal(B.title, 'Oprește motorul');
  assert.equal(bordState(h.model, { ...h.settings, tempWarn: 'x' }).tempWarn, null);
  // defectul rezolvat si erorile sterse: martorul se stinge
  h.send('SIM fault=0');
  h.run(1500);
  h.send('CLEAR');
  assert.ok(h.until(() => h.model.dtc.clrKwp && h.model.dtc.clrKwp.ok && bordCodes(h.model).length === 0, 20000));
  B = bordState(h.model, h.settings);
  assert.equal(B.lamps.eng, 'off');
  assert.equal(B.level, 'ok');
});

test('bord: martorul ABS dupa scanarea modulelor (defect prezent / memorat)', async () => {
  const h = await startMiu();
  assert.ok(h.until(() => polling(h) && h.model.dtc.done > 0, 20000));
  const moto = new Moto({ model: h.model, session: h.session, schedule: h.schedule, cancel: h.cancel });
  h.send('SIM abs=1');
  h.run(300);
  assert.equal(moto.full(), true);
  assert.ok(h.until(() => !moto.busy(), 150000), 'diagnoza nu s-a terminat');
  assert.ok(h.until(() => polling(h), 10000));
  h.run(1500);
  let B = bordState(h.model, h.settings);
  assert.equal(B.abs.a, '28');
  assert.equal(B.lamps.abs, 'on');
  assert.equal(B.level, 'warn');
  assert.match(B.text, /ABS cu eroare activă/);
  assert.ok(B.lit.some((l) => l.k === 'abs'));
  // memorat (defectul a disparut): martorul ABS stins
  h.model.mods.get('28').dtc.list = [{ c: '5021', s: '20' }];
  B = bordState(h.model, h.settings);
  assert.equal(B.lamps.abs, 'off');
});

test('bord: bateria — supraincarcare, incarcare la turatie mare, descarcata cu motorul oprit', () => {
  let t = 1000;
  const model = new Model({ now: () => t });
  model.st = { s: 'polling', link: 'demo', demo: true };
  model.dtc.kwp = { list: [] };
  const set = (k, v) => {
    const st = model.metrics.get(k);
    st.v = v;
    st.at = t;
    st.src = { p: k };
  };
  set('batt', 15.6);
  set('rpm', 1600);
  let B = bordState(model);
  assert.equal(B.lamps.batt, 'red');
  assert.equal(B.battV.title, 'Supraîncărcare');
  assert.equal(B.level, 'warn');
  set('batt', 12.6);
  set('rpm', 5000);
  B = bordState(model);
  assert.equal(B.battV.title, 'Nu încarcă');
  assert.equal(B.lamps.batt, 'red');
  set('batt', 14.3);
  B = bordState(model);
  assert.equal(B.battV.level, 'ok');
  assert.equal(B.lamps.batt, 'off');
  set('rpm', 0);
  set('batt', 11.7);
  B = bordState(model);
  assert.equal(B.battV.title, 'Descărcată');
  assert.equal(B.lamps.batt, 'red');
  // la turatie mica nu dam verdict de incarcare
  set('rpm', 1700);
  set('batt', 12.9);
  B = bordState(model);
  assert.equal(B.battV.level, 'info');
  assert.equal(B.lamps.batt, 'off');
  // valori vechi (legatura pierduta): ignorate
  t += 20000;
  B = bordState(model);
  assert.equal(B.batt, null);
  assert.equal(B.battV, null);
});
