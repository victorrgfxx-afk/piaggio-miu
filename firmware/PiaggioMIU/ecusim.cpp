#include "ecusim.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

namespace pmiu {

static float lagK(float dt, float tau) { return 1.0f - expf(-dt / tau); }
static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
static uint32_t u(float v) { return v <= 0 ? 0u : (uint32_t)(v + 0.5f); }
static uint8_t u8c(float v) { return (uint8_t)u(clampf(v, 0, 255)); }
static void put16(uint8_t* d, uint32_t v) {
  if (v > 0xFFFF) v = 0xFFFF;
  d[0] = (uint8_t)(v >> 8);
  d[1] = (uint8_t)v;
}

// Senzor NTC al ECU-ului (tip 2.5 kOhm la 20 C, B ~3450) alimentat prin 2.49 kOhm de la 5 V: mV pe intrare.
static uint32_t ntcMv(float tC) {
  float r = 2500.0f * expf(3450.0f * (1.0f / (tC + 273.15f) - 1.0f / 293.15f));
  return u(5000.0f * r / (r + 2490.0f));
}

// Ciclu automat de 60 s (oras): ralanti, plecare, croaziera, plin, decelerare, semafor, rulare lenta.
static float autoThr(float t) {
  static const float K[][2] = {{0, 0},   {9, 0},   {11, 60}, {16, 60}, {17, 35}, {25, 35}, {26, 100},
                               {31, 100}, {32, 0},  {38, 0},  {40, 25}, {46, 25}, {47, 0},  {60, 0}};
  for (unsigned i = 0; i + 1 < sizeof(K) / sizeof(K[0]); i++) {
    if (t >= K[i][0] && t <= K[i + 1][0]) {
      float span = K[i + 1][0] - K[i][0];
      float f = span > 0 ? (t - K[i][0]) / span : 0;
      return K[i][1] + (K[i + 1][1] - K[i][1]) * f;
    }
  }
  return 0;
}

EcuSim::EcuSim(IClock& clk)
    : manual(false), engineOn(true), thrSet(0), tpsFault(false), absFault(false), ktFault(0), _c(clk), _last(0), _init(false),
      _cycT(0), _nd(0), _nad(0), _starts(0) {
  reset();
}

void EcuSim::reset() {
  memset(&_e, 0, sizeof _e);
  _e.amb = 16;
  _e.eng = 16;
  _e.air = 17;
  _e.batt = 12.62f;
  _e.baro = 1004;
  _e.stepper = 70;
  _e.lam = 0.45f;
  _e.runTime = 1234.0f * 360.0f;  // 123.4 ore
  _init = false;
  _cycT = 0;
  manual = false;
  engineOn = true;
  thrSet = 0;
  tpsFault = false;
  absFault = false;
  ktFault = 0;
  _starts = 813;  // 812 porniri anterioare + cea curenta
  // simulatorul porneste cu motorul deja pornit (ca un scuter lasat la ralanti); demarorul (CRANK_S) se
  // simuleaza la urmatoarele porniri (SIM eng=0 -> eng=1, ex. in testul instalatiei electrice)
  _e.running = true;
  _e.rpm = 900;
  _nd = 0;
  setDtc(0x0130, 0x20);  // sonda lambda: memorata, nu e prezenta acum
  setDtc(0x0505, 0x20);  // ralanti (stepper): memorata
  _nad = 0;
  setAbsDtc(0x5021, 0x20);  // C1021 (cod de producator, inventat pentru demo): memorat
}

void EcuSim::setAbsDtc(uint16_t code, uint8_t st) {
  for (int i = 0; i < _nad; i++)
    if (_adtc[i] == code) {
      _adst[i] = st;
      return;
    }
  if (_nad < 4) {
    _adtc[_nad] = code;
    _adst[_nad] = st;
    _nad++;
  }
}

void EcuSim::setDtc(uint16_t code, uint8_t st) {
  for (int i = 0; i < _nd; i++)
    if (_dtc[i] == code) {
      _dst[i] = st;
      return;
    }
  if (_nd < 8) {
    _dtc[_nd] = code;
    _dst[_nd] = st;
    _nd++;
  }
}

void EcuSim::update() {
  uint32_t now = _c.ms();
  if (!_init) {
    _last = now;
    _init = true;
    return;
  }
  uint32_t dms = now - _last;
  if (dms == 0) return;
  _last = now;
  if (dms > 5000) dms = 5000;
  int steps = (int)((dms + 49) / 50);
  float dt = (float)dms / 1000.0f / (float)steps;
  for (int s = 0; s < steps; s++) step(dt);
}

void EcuSim::step(float dt) {
  ScooterState& e = _e;
  e.t += dt;
  float thrCmd;
  bool on;
  if (!manual) {
    _cycT = fmodf(_cycT + dt, 60.0f);
    thrCmd = autoThr(_cycT);
    on = true;
  } else {
    thrCmd = thrSet;
    on = engineOn;
  }
  e.thr += (thrCmd - e.thr) * lagK(dt, 0.12f);
  if (on && !e.running && !e.cranking) {
    e.cranking = true;  // demarorul invarte motorul pana porneste
    e.crankT = 0;
  } else if (!on) {
    e.running = false;
    e.cranking = false;
  }
  if (e.cranking) {
    e.crankT += dt;
    e.rpm = 320.0f + 60.0f * sinf(e.crankT * 6.2832f * 3.0f);  // ~3 compresii pe secunda
    if (e.crankT >= CRANK_S) {
      e.cranking = false;
      e.running = true;
      e.startT = e.t;
      e.rpm = 1300;
      _starts++;
    }
  }
  float warm = clampf((e.eng - 20.0f) / 40.0f, 0, 1);
  e.rpmIdle = 1950.0f - 300.0f * warm;
  float sinceStart = e.t - e.startT;
  if (e.running) {
    float rpmT = e.rpmIdle + (e.thr / 100.0f) * (8200.0f - e.rpmIdle);
    e.rpm += (rpmT - e.rpm) * lagK(dt, 0.45f);
    e.runTime += dt;
  } else if (!e.cranking) {
    e.rpm += (0 - e.rpm) * lagK(dt, 0.25f);
    if (e.rpm < 30) e.rpm = 0;
  }
  float spT = e.running && e.rpm > 3300 ? (e.rpm - 3300.0f) * 0.021f : 0;
  e.speed += (spT - e.speed) * lagK(dt, spT > e.speed ? 3.0f : 5.0f);
  if (spT == 0 && e.speed < 0.3f) e.speed = 0;  // oprit (pragul doar la franare: pasii de simulare pot fi de 1 ms)

  float engT = e.running ? 88.0f + e.thr * 0.08f : e.amb;
  float tau = e.running ? 160.0f / (1.0f + e.thr / 60.0f) : 900.0f;
  e.eng += (engT - e.eng) * clampf(dt / tau, 0, 1);
  float airT = e.amb + 4.0f + (e.eng - e.amb) * 0.12f - e.speed * 0.05f;
  e.air += (airT - e.air) * lagK(dt, 20.0f);
  if (e.cranking) {
    // demarorul trage curent mare: ~10 V, cu o scadere la fiecare compresie si un varf scurt la cuplare
    e.batt = e.crankT < 0.008f ? 9.4f : 10.3f - 0.35f * sinf(e.crankT * 6.2832f * 3.0f);
  } else {
    float bT = 12.62f;
    if (e.running) bT = e.rpm < 2500 ? 13.6f + clampf((e.rpm - 1500.0f) / 1000.0f, 0, 1) * 0.6f : 14.2f;
    e.batt += (bT - e.batt) * lagK(dt, 1.5f);
  }

  e.cutoff = e.running && e.thr < 1.0f && e.rpm > e.rpmIdle + 900.0f;
  e.coldStart = e.running && e.eng < 45.0f;
  e.fullLoad = e.running && e.thr > 85.0f;
  e.closedLoop = e.running && e.eng > 40.0f && sinceStart > 25.0f && e.thr < 75.0f && !e.cutoff;

  if (!e.running || e.cutoff) {
    e.inj = 0;
  } else {
    float enrich = 1.0f + clampf((45.0f - e.eng) / 45.0f, 0, 1) * 0.45f;
    if (sinceStart < 5.0f) enrich *= 1.3f;  // imbogatire dupa pornire
    e.inj = (2.0f + e.thr * 0.075f) * enrich * (1.0f + e.lamCorr / 100.0f);
  }
  e.adv = e.running ? 9.0f + clampf((e.rpm - 1700.0f) / 6500.0f, 0, 1) * 24.0f - e.thr * 0.06f +
                          (e.coldStart ? 3.0f : 0.0f)
                    : 0;
  if (!e.running)
    e.lam += (0.45f - e.lam) * lagK(dt, 3.0f);
  else if (e.cutoff)
    e.lam += (0.06f - e.lam) * lagK(dt, 0.2f);
  else if (e.thr >= 75.0f)
    e.lam += (0.86f - e.lam) * lagK(dt, 0.2f);
  else if (e.closedLoop)
    e.lam = 0.45f + 0.38f * sinf(e.t * 6.3f);
  else
    e.lam += (0.72f - e.lam) * lagK(dt, 1.0f);
  float corrT = e.closedLoop ? 2.5f + 2.0f * sinf(e.t * 0.21f) : 0;
  e.lamCorr += (corrT - e.lamCorr) * lagK(dt, 1.5f);
  float stT = e.running ? 55.0f + (1.0f - warm) * 45.0f + (e.thr > 1.0f ? 8.0f : 0.0f) : 70.0f;
  e.stepper += (stT - e.stepper) * lagK(dt, 1.0f);
  e.baro = 1004.0f + sinf(e.t * 0.01f);

  // defect simulat la senzorul clapetei (P0120): prezent + martor aprins cat timp e activ,
  // apoi ramane memorat (nu mai e prezent) pana la stergere
  int fi = -1;
  for (int i = 0; i < _nd; i++)
    if (_dtc[i] == 0x0120) fi = i;
  if (tpsFault) {
    if (fi < 0)
      setDtc(0x0120, 0xE0);
    else
      _dst[fi] = 0xE0;
  } else if (fi >= 0 && _dst[fi] == 0xE0) {
    _dst[fi] = 0x20;
  }
}

// Harta INVENTATA pentru demo (vezi docs/js/profiles.js, profilul "Simulator demo").
int EcuSim::lid(uint8_t id, uint8_t* d) {
  const ScooterState& e = _e;
  switch (id) {
    case 0x01: {
      float jit = e.running ? sinf(e.t * 3.1f) * 12.0f : 0;
      put16(d + 0, u(e.rpm + jit));                     // turatie, rpm
      put16(d + 2, u(e.rpmIdle));                       // turatie tinta ralanti, rpm
      d[4] = u8c(e.eng + 40.0f);                        // temperatura motor, C + 40
      d[5] = u8c(e.air + 40.0f);                        // temperatura aer, C + 40
      d[6] = u8c(e.batt * 10.0f);                       // baterie, 0.1 V
      d[7] = u8c(tpsFault ? 0 : e.thr * 0.82f * 2.0f);  // unghi clapeta, 0.5 grade
      put16(d + 8, u(e.inj / 0.004f));                  // timp injectie, 4 us
      d[10] = u8c((e.adv + 20.0f) * 2.0f);              // avans, 0.5 grade - 20
      d[11] = u8c(e.lam * 1000.0f / 5.0f);              // sonda lambda, 5 mV
      d[12] = u8c(128.0f + e.lamCorr * 4.0f);           // corectie lambda, 0.25 % - 32
      d[13] = u8c(e.stepper);                           // stepper ralanti, pasi
      put16(d + 14, u(e.baro));                         // presiune atmosferica, mbar
      d[16] = u8c(e.speed);                             // viteza, km/h
      d[17] = (uint8_t)((e.running ? 0x01 : 0) | (e.thr < 1.5f ? 0x02 : 0) | (e.closedLoop ? 0x04 : 0) |
                        (e.coldStart ? 0x08 : 0) | (e.cutoff ? 0x10 : 0) | (e.fullLoad ? 0x20 : 0));
      return 18;
    }
    case 0x02:
      put16(d + 0, tpsFault ? 4980 : u(500.0f + e.thr * 40.0f));  // tensiune senzor clapeta, mV
      put16(d + 2, ntcMv(e.eng));                                // tensiune senzor temp. motor, mV
      put16(d + 4, ntcMv(e.air));                                // tensiune senzor temp. aer, mV
      put16(d + 6, u(e.lam * 1000.0f));                          // sonda lambda, mV
      return 8;
    case 0x03:
      d[0] = 128 + 12;                            // autoadaptare lambda, 0.25 % - 32 (= +3 %)
      d[1] = 128 + 6;                             // autoadaptare ralanti, pasi - 128
      put16(d + 2, u(e.runTime / 360.0f));        // ore motor, 0.1 h
      put16(d + 4, _starts);                      // numar porniri
      return 6;
    default:
      return -1;
  }
}

static int putStr(uint8_t* d, int max, const char* s) {
  int n = (int)strlen(s);
  if (n > max) n = max;
  memcpy(d, s, (size_t)n);
  return n;
}

int EcuSim::ident(uint8_t opt, uint8_t* d, int max) {
  switch (opt) {
    case 0x80: return putStr(d, max, "MIU-SIM DEMO 0000");
    case 0x91: return putStr(d, max, "DEMO-0001");
    case 0x92: return putStr(d, max, "MM-HW-SIM");
    case 0x94: return putStr(d, max, "MM-SW-SIM-1.0");
    case 0x97: return putStr(d, max, "MIU-SIM");
    default: return -1;
  }
}

static int neg(uint8_t* r, uint8_t sid, uint8_t nrc) {
  r[0] = 0x7F;
  r[1] = sid;
  r[2] = nrc;
  return 3;
}

int EcuSim::handle(const uint8_t* q, int n, uint8_t* r, int max) {
  update();
  if (n < 1 || max < 40) return 0;
  uint8_t sid = q[0];
  switch (sid) {
    case 0x10:
      if (n == 2 && q[1] == 0x81) {
        r[0] = 0x50;
        r[1] = 0x81;
        return 2;
      }
      return neg(r, sid, 0x12);
    case 0x3E:
      r[0] = 0x7E;
      if (n > 1) {
        r[1] = q[1];
        return 2;
      }
      return 1;
    case 0x1A: {
      if (n != 2) return neg(r, sid, 0x12);
      int k = ident(q[1], r + 2, max - 2);
      if (k < 0) return neg(r, sid, 0x12);
      r[0] = 0x5A;
      r[1] = q[1];
      return 2 + k;
    }
    case 0x21: {
      if (n != 2) return neg(r, sid, 0x12);
      int k = lid(q[1], r + 2);
      if (k < 0) return neg(r, sid, 0x31);
      r[0] = 0x61;
      r[1] = q[1];
      return 2 + k;
    }
    case 0x18: {
      if (n != 4) return neg(r, sid, 0x12);
      int k = 0;
      r[k++] = 0x58;
      r[k++] = (uint8_t)_nd;
      for (int i = 0; i < _nd && k + 3 <= max; i++) {
        r[k++] = (uint8_t)(_dtc[i] >> 8);
        r[k++] = (uint8_t)_dtc[i];
        r[k++] = _dst[i];
      }
      return k;
    }
    case 0x14: {
      if (n != 3) return neg(r, sid, 0x12);
      int w = 0;
      for (int i = 0; i < _nd; i++) {  // raman doar defectele prezente acum
        if ((_dst[i] & 0x60) == 0x60) {
          _dtc[w] = _dtc[i];
          _dst[w] = _dst[i];
          w++;
        }
      }
      _nd = w;
      r[0] = 0x54;
      r[1] = q[1];
      r[2] = q[2];
      return 3;
    }
    default:
      return neg(r, sid, 0x11);  // inclusiv OBD 01..0A: MIU nu e calculator OBD
  }
}

bool EcuSim::control(const char* key, long v) {
  update();
  if (!strcmp(key, "reset")) {
    reset();
  } else if (!strcmp(key, "auto")) {
    manual = v == 0;
    if (!manual) engineOn = true;
  } else if (!strcmp(key, "eng")) {
    manual = true;
    engineOn = v != 0;
    thrSet = 0;
  } else if (!strcmp(key, "thr")) {
    manual = true;
    thrSet = clampf((float)v, 0, 100);
  } else if (!strcmp(key, "fault")) {
    tpsFault = v != 0;
  } else if (!strcmp(key, "abs")) {
    absFault = v != 0;
    if (absFault) setAbsDtc(0x5021, 0xE0);  // prezent acum, martor ABS aprins
    else
      for (int i = 0; i < _nad; i++)
        if (_adtc[i] == 0x5021 && _adst[i] == 0xE0) _adst[i] = 0x20;  // ramane memorat
  } else if (!strcmp(key, "kt")) {
    ktFault = v >= 0 && v <= 3 ? (int)v : 0;
  } else if (!strcmp(key, "amb")) {
    _e.amb = clampf((float)v, -20, 45);
  } else if (!strcmp(key, "cold")) {
    if (v) {
      _e.eng = _e.amb;
      _e.air = _e.amb + 1;
      _e.running = false;
      _e.cranking = false;
      _e.rpm = 0;
    }
  } else {
    return false;
  }
  return true;
}

void EcuSim::describe(Json& j) {
  update();
  j.num("auto", manual ? 0 : 1).num("eng", _e.running ? 1 : 0).num("thr", (long)u(manual ? thrSet : _e.thr));
  j.num("fault", tpsFault ? 1 : 0).num("amb", (long)(_e.amb < 0 ? _e.amb - 0.5f : _e.amb + 0.5f));
  j.num("abs", absFault ? 1 : 0).num("crank", _e.cranking ? 1 : 0).num("kt", ktFault);
}

// Modulul ABS simulat: doar ce are sens pentru diagnoza (identificare, erori, stergere, sesiune).
int EcuSim::handleAbs(const uint8_t* q, int n, uint8_t* r, int max) {
  update();
  if (n < 1 || max < 40) return 0;
  uint8_t sid = q[0];
  switch (sid) {
    case 0x10:
      if (n == 2 && q[1] == 0x81) {
        r[0] = 0x50;
        r[1] = 0x81;
        return 2;
      }
      return neg(r, sid, 0x12);
    case 0x3E:
      r[0] = 0x7E;
      if (n > 1) {
        r[1] = q[1];
        return 2;
      }
      return 1;
    case 0x1A: {
      if (n != 2) return neg(r, sid, 0x12);
      const char* t = nullptr;
      if (q[1] == 0x80) t = "ABS-SIM DEMO";
      else if (q[1] == 0x91) t = "DEMO-ABS-01";
      else if (q[1] == 0x94) t = "ABS-SW-SIM-1.0";
      if (!t) return neg(r, sid, 0x12);
      r[0] = 0x5A;
      r[1] = q[1];
      return 2 + putStr(r + 2, max - 2, t);
    }
    case 0x18: {
      if (n != 4) return neg(r, sid, 0x12);
      int k = 0;
      r[k++] = 0x58;
      r[k++] = (uint8_t)_nad;
      for (int i = 0; i < _nad && k + 3 <= max; i++) {
        r[k++] = (uint8_t)(_adtc[i] >> 8);
        r[k++] = (uint8_t)_adtc[i];
        r[k++] = _adst[i];
      }
      return k;
    }
    case 0x14: {
      if (n != 3) return neg(r, sid, 0x12);
      int w = 0;
      for (int i = 0; i < _nad; i++) {  // raman doar defectele prezente acum
        if ((_adst[i] & 0x60) == 0x60) {
          _adtc[w] = _adtc[i];
          _adst[w] = _adst[i];
          w++;
        }
      }
      _nad = w;
      r[0] = 0x54;
      r[1] = q[1];
      r[2] = q[2];
      return 3;
    }
    default:
      return neg(r, sid, 0x11);
  }
}

bool SimTransport::connect(ILog& log) {
  _on = false;
  if (_tgt == EcuSim::ENGINE_ADDR) {
    log.log('i', "DEMO: simulator MIU activ (date generate, nu de la scuter)");
  } else if (_tgt == EcuSim::ABS_ADDR) {
    log.log('i', "DEMO: modul ABS simulat la adresa 0x28 (date generate)");
  } else {
    char m[64];
    snprintf(m, sizeof m, "DEMO: niciun modul la adresa 0x%02X", (unsigned)_tgt);
    _c.delayMs(1500);
    log.log('w', m);
    return false;
  }
  _on = true;
  return true;
}

int SimTransport::probeAddr(uint8_t addr, bool slow, ModuleInfo* out) {
  _on = false;  // ca pe linia K: sondarea inchide sesiunea curenta
  _c.delayMs(slow ? PROBE_SLOW_MS : PROBE_MS);
  bool eng = addr == EcuSim::ENGINE_ADDR;
  bool abs = addr == EcuSim::ABS_ADDR && !slow;  // ABS-ul simulat stie doar fast init
  if (!eng && !abs) return 0;
  if (out) {
    out->addr = addr;
    out->src = addr;
    out->kb1 = eng ? 0xEF : 0xE9;
    out->kb2 = 0x8F;
    out->kwp = true;
    out->slow = slow;
    out->nrc = 0;
  }
  return 1;
}

int SimTransport::request(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t) {
  if (!_on) return TR_NOLINK;
  _txDone = _c.ms();
  int k = _tgt == EcuSim::ABS_ADDR ? _s.handleAbs(req, n, rsp, max) : _s.handle(req, n, rsp, max);
  // ~1 ms pe octet la 10400 baud + antet/checksum + pauzele P2/P3
  _c.delayMs(_lat + (uint32_t)n + (uint32_t)(k > 0 ? k : 0) + 8);
  return k > 0 ? k : TR_TIMEOUT;
}

int SimTransport::requestMulti(const uint8_t* req, int n, PayloadCb cb, void* ctx, uint32_t to) {
  uint8_t r[264];
  int k = request(req, n, r, sizeof r, to);
  if (k <= 0) return k;
  cb(ctx, r, k);
  return 1;
}

}  // namespace pmiu
