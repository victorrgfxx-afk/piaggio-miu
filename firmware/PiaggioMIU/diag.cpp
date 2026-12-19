#include "diag.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "config.h"

namespace pmiu {

static const uint32_t T_STD = 800;    // valori / identificare (P2max KWP2000 = 50 ms; marja mare)
static const uint32_t T_DTC = 2500;   // citire erori (poate veni pe mai multe cadre)
static const uint32_t T_LONG = 3000;  // stergere erori (ECU poate cere timp: 7F 14 78)
static const uint32_t T_SCAN = 500;
static const uint32_t SLOW_PERIOD = 2000;
static const uint32_t RECONNECT_PERIOD = 4000;
static const uint32_t STAT_PERIOD = 2000;
static const uint32_t ADC_PERIOD = 500;
static const uint32_t VBAT_PERIOD = 500;
// Captura tensiunii la pornire (VCAP): esantion la ~2 ms, medii pe blocuri de 20 ms (filtreaza zgomotul
// ADC si varfurile de cateva ms de la cuplarea demarorului), anvelopa min/max pe 100 ms.
static const uint32_t VCAP_PERIOD = 2;
static const uint32_t VCAP_BLOCK = 20;
static const uint32_t VCAP_BUCKET = 100;
static const uint32_t VCAP_DEF = 6000;
static const uint32_t VCAP_MIN = 1000;
static const uint32_t VCAP_MAX = 10000;  // = VCAP_BUCKETS * VCAP_BUCKET

// Optiunile de identificare (KWP2000 1A xx) citite de INFO. 0x80 = tabel complet (format Marelli),
// 0x90..0x9C = campurile standard ISO 14230-3 (VIN, numere hardware/software, data programarii...).
static const uint8_t INFO_OPTS[] = {0x80, 0x81, 0x86, 0x87, 0x8A, 0x8C, 0x90, 0x91, 0x92, 0x93,
                                    0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0x9B, 0x9C};
static const int INFO_COUNT = (int)(sizeof INFO_OPTS / sizeof INFO_OPTS[0]);

// Variantele de citire a erorilor (ISO 14230-3). Prima care primeste raspuns pozitiv ramane.
struct DtcMethod {
  uint8_t q[4];
  uint8_t n;
};
static const DtcMethod DTC_M[] = {
    // readDTCByStatus: erori memorate + stare. Grupa FF00 / FFFF: de obicei "toate grupele", dar valorile
    // grupelor tin de fiecare ECU (ISO 14230-3); de aceea se incearca mai multe variante.
    {{0x18, 0x00, 0xFF, 0x00}, 4},
    {{0x18, 0x02, 0xFF, 0x00}, 4},  // idem, varianta "identified DTC and status"
    {{0x18, 0x00, 0xFF, 0xFF}, 4},
    {{0x18, 0x02, 0xFF, 0xFF}, 4},
    {{0x17, 0xFF, 0x00, 0x00}, 3},  // readStatusOfDTC
    {{0x13, 0xFF, 0x00, 0x00}, 3},  // readDiagnosticTroubleCodes (fara stare)
    {{0x13, 0x00, 0x00, 0x00}, 1},
};
static const int DTC_COUNT = (int)(sizeof DTC_M / sizeof DTC_M[0]);

// Variantele de stergere (clearDiagnosticInformation 14 + grupa).
static const uint8_t CLR_M[][3] = {{0x14, 0xFF, 0x00}, {0x14, 0xFF, 0xFF}, {0x14, 0x00, 0x00}};
static const int CLR_COUNT = (int)(sizeof CLR_M / sizeof CLR_M[0]);

static void hex2(uint8_t v, char* out) { snprintf(out, 3, "%02X", (unsigned)v); }
static void hex4(uint16_t v, char* out) { snprintf(out, 5, "%04X", (unsigned)v); }

// NRC care inseamna "nu stiu cererea asta" (alta varianta poate merge); restul = cerere inteleasa, refuzata.
static bool nrcUnsupported(uint8_t nrc) { return nrc == 0x11 || nrc == 0x12 || nrc == 0x31; }

Diag::Diag(IClock& clk, IOut& out, const Links& links, Config& cfg, IConfigStore* store, IAdc* adc)
    : _c(clk),
      _o(out),
      _l(links),
      _cfg(cfg),
      _store(store),
      _adc(adc),
      _vbat(nullptr),
      _main(nullptr),
      _demo(false),
      _stName("idle"),
      _mode(MD_IDLE),
      _prevMode(MD_IDLE),
      _n(0),
      _fidx(0),
      _sidx(0),
      _phase(0),
      _adcPoll(false),
      _obdKnown(false),
      _obdOk(false),
      _dtcM(-1),
      _clrM(-1),
      _mDtcM(-1),
      _mClrM(-1),
      _sessOk(-1),
      _scanSvc(0x21),
      _scanCur(0),
      _scanTo(0),
      _scanFound(0),
      _infoIdx(0),
      _modAddr(0),
      _msCur(0),
      _msFrom(0),
      _msTo(0),
      _msFound(0),
      _msSlow(false),
      _reconT(0),
      _statT(0),
      _adcT(0),
      _vbatT(0),
      _rqT(0),
      _cycles(0),
      _cyclesAtStat(0),
      _reqs(0),
      _errs(0) {
  memset(_obdSup, 0, sizeof _obdSup);
  memset(_it, 0, sizeof _it);
  memset(&_vc, 0, sizeof _vc);
  _jb[0] = 0;
}

// ------------------------------------------------------------------ iesire

void Diag::log(char level, const char* msg) {
  Json j(_jb, sizeof _jb);
  char l[2] = {level, 0};
  j.begin().str("t", "log").str("l", l).str("m", msg).end();
  _o.line(j.c_str());
}

void Diag::emitSimple(const char* t) {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", t).end();
  _o.line(j.c_str());
}

void Diag::tagMod(Json& j) {
  if (!_modAddr) return;
  char h[3];
  hex2(_modAddr, h);
  j.str("m", h);
}

void Diag::emitDone(const char* t) {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", t);
  tagMod(j);
  j.end();
  _o.line(j.c_str());
}

void Diag::emitErr(const char* ctx, const char* msg) {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "err").str("c", ctx).str("m", msg).end();
  _o.line(j.c_str());
}

void Diag::emitSt(const char* s) {
  _stName = s;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "st").str("s", s);
  j.str("link", _main ? _main->name() : "");
  j.boolean("demo", _demo);
  bool k = isK() && _l.k->connected();
  j.num("kp", k ? _l.k->profileIndex() : -1);
  j.num("p3", k ? _l.k->p3() : 0);
  j.boolean("kwp", kwp());
  j.boolean("obd", _obdOk);
  if (_main && _main->connected() && _main->target()) {
    char ta[3];
    hex2(_main->target(), ta);
    j.str("ta", ta);
  }
  tagMod(j);
  j.end();
  _o.line(j.c_str());
}

void Diag::emitCfg() {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "cfg");
  j.num("kf", _cfg.kForce).num("kp", _cfg.kPref).num("p4", _cfg.p4).num("p3", _cfg.p3);
  j.num("echo", _cfg.echo).num("sess", _cfg.sess).num("adc", _cfg.adc).num("ta", _cfg.addr);
  j.unum("bd", _cfg.baud ? _cfg.baud : 10400);
  j.num("vb", _cfg.vbat);
  j.arrOpen("profiles");
  for (int i = 0; i < K_PROFILE_COUNT; i++) j.raw(i ? ",\"" : "\"").raw(K_PROFILES[i].name).raw("\"");
  j.arrClose();
  j.end();
  _o.line(j.c_str());
}

void Diag::emitObdSup() {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "info").str("k", "obdsup").boolean("ok", _obdOk);
  j.hex("d", _obdSup, _obdKnown ? 32 : 0);
  j.end();
  _o.line(j.c_str());
}

void Diag::emitUnsup(char kind, uint8_t id, const char* why, int nrc) {
  Json j(_jb, sizeof _jb);
  char k[2] = {(char)tolower((unsigned char)kind), 0};
  char h[3];
  hex2(id, h);
  j.begin().str("t", "unsup").str("k", k).str("id", h).str("why", why);
  if (nrc >= 0) {
    char n[3];
    hex2((uint8_t)nrc, n);
    j.str("nrc", n);
  }
  j.end();
  _o.line(j.c_str());
}

void Diag::emitStat() {
  uint32_t now = _c.ms();
  uint32_t dt = now - _statT;
  if (dt == 0) dt = 1;
  uint32_t dc = _cycles - _cyclesAtStat;
  _statT = now;
  _cyclesAtStat = _cycles;
  char hz[16];
  unsigned x10 = (unsigned)(dc * 10000u / dt);
  snprintf(hz, sizeof hz, "%u.%u", x10 / 10, x10 % 10);
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "stat").key("hz").raw(hz).unum("rq", _reqs).unum("err", _errs).unum("ms", now).end();
  _o.line(j.c_str());
}

void Diag::emitSim() {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "sim");
  if (_l.simctl) _l.simctl->describe(j);
  j.end();
  _o.line(j.c_str());
}

// ------------------------------------------------------------------ comenzi

void Diag::command(const char* line) {
  char buf[640];
  strncpy(buf, line, sizeof buf - 1);
  buf[sizeof buf - 1] = 0;
  char* s = buf;
  while (*s == ' ' || *s == '\t') s++;
  size_t L = strlen(s);
  while (L && (s[L - 1] == '\r' || s[L - 1] == '\n' || s[L - 1] == ' ' || s[L - 1] == '\t')) s[--L] = 0;
  if (!*s) return;
  char* a = strchr(s, ' ');
  if (a) {
    *a++ = 0;
    while (*a == ' ') a++;
  } else {
    a = s + strlen(s);
  }
  for (char* p = s; *p; p++) *p = (char)toupper((unsigned char)*p);

  if (!strcmp(s, "HELLO")) cmdHello();
  else if (!strcmp(s, "PING")) emitSimple("pong");
  else if (!strcmp(s, "STATUS")) emitSt(_stName);
  else if (!strcmp(s, "CONNECT")) cmdConnect(a);
  else if (!strcmp(s, "DISCONNECT")) {
    leaveTask();
    _mode = MD_IDLE;
    disconnectAll();
    _modAddr = 0;
    emitSt("idle");
  } else if (!strcmp(s, "POLL")) cmdPoll(a);
  else if (!strcmp(s, "STOP")) {
    leaveTask();
    _mode = MD_IDLE;
    emitSt(connected() ? "connected" : "idle");
  } else if (!strcmp(s, "DTC")) cmdDtc();
  else if (!strcmp(s, "CLEAR")) cmdClear();
  else if (!strcmp(s, "INFO")) cmdInfo();
  else if (!strcmp(s, "RAW")) cmdRaw(a, false);
  else if (!strcmp(s, "RAW!")) cmdRaw(a, true);
  else if (!strcmp(s, "SCAN")) cmdScan(a);
  else if (!strcmp(s, "DEMO")) cmdDemo(a);
  else if (!strcmp(s, "CFG")) cmdCfg(a);
  else if (!strcmp(s, "SIM")) cmdSim(a);
  else if (!strcmp(s, "MODSCAN")) cmdModScan(a);
  else if (!strcmp(s, "VCAP")) cmdVcap(a);
  else if (!strcmp(s, "KTEST")) cmdKtest();
  else emitErr("cmd", "comanda necunoscuta");
}

void Diag::cmdHello() {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "hello").str("fw", FW_VERSION).str("dev", DEVICE_NAME).str("board", BOARD_NAME).num("proto", 1);
  j.boolean("demo", _demo).boolean("sim", _l.sim != nullptr).boolean("adc", _adc != nullptr);
  j.boolean("mods", true).boolean("vbat", _vbat != nullptr).boolean("ktest", true);
  j.end();
  _o.line(j.c_str());
  emitCfg();
  emitSt(_stName);
}

// CONNECT [K|S|A]: calculatorul de motor (linia K / simulator / automat).
// CONNECT @xx: alt modul de pe linia K (ex. ABS), la adresa gasita de MODSCAN. Nu se salveaza: urmatorul
// CONNECT fara @, POLL, DEMO sau DISCONNECT revine la calculatorul de motor.
void Diag::cmdConnect(char* a) {
  char w = (char)toupper((unsigned char)a[0]);
  uint8_t mod = 0;
  if (w == '@') {
    uint16_t v;
    if (!parseHex16(a + 1, &v) || v < 0x01 || v > 0xEF || v == 0x33) {
      emitErr("connect", "adresa invalida (ex: CONNECT @28; 01..EF, fara 33)");
      return;
    }
    mod = (uint8_t)v;
    w = 'A';
  } else if (w != 'K' && w != 'S') {
    w = 'A';
  }
  leaveTask();
  _mode = MD_IDLE;
  if (w == 'S') {
    if (!_demo && _l.simctl) _l.simctl->control("reset", 1);  // scuter simulat "proaspat"
    _demo = true;
  }
  if (w == 'K') _demo = false;
  if (mod != _modAddr) _mDtcM = _mClrM = -1;  // alt modul: metodele lui se cauta din nou
  _modAddr = mod;
  doConnect(w, false);
}

void Diag::cmdDemo(char* a) {
  leaveTask();
  _mode = MD_IDLE;
  _modAddr = 0;
  if (a[0] == '1') {
    if (_l.simctl) _l.simctl->control("reset", 1);
    _demo = true;
    doConnect('S', false);
  } else {
    _demo = false;
    disconnectAll();
    emitSt("idle");
  }
}

void Diag::cmdCfg(char* a) {
  bool changed = false;
  char* save = nullptr;
  for (char* tok = strtok_r(a, " ", &save); tok; tok = strtok_r(nullptr, " ", &save)) {
    char* eq = strchr(tok, '=');
    if (!eq) continue;
    *eq = 0;
    const char* k = tok;
    const char* vs = eq + 1;
    long v = strtol(vs, nullptr, (vs[0] == '0' && (vs[1] == 'x' || vs[1] == 'X')) ? 16 : 10);
    if (!strcmp(k, "kf")) {
      _cfg.kForce = (int8_t)((v >= -1 && v < K_PROFILE_COUNT) ? v : -1);
    } else if (!strcmp(k, "kp")) {
      _cfg.kPref = (int8_t)((v >= -1 && v < K_PROFILE_COUNT) ? v : -1);
    } else if (!strcmp(k, "p4")) {
      _cfg.p4 = (uint8_t)(v < 0 ? 0 : (v > 20 ? 20 : v));
    } else if (!strcmp(k, "p3")) {
      _cfg.p3 = (uint8_t)(v < 0 ? 0 : (v > 250 ? 250 : v));
    } else if (!strcmp(k, "echo")) {
      _cfg.echo = v ? 1 : 0;
    } else if (!strcmp(k, "sess")) {
      _cfg.sess = v ? 1 : 0;
    } else if (!strcmp(k, "adc")) {
      _cfg.adc = v ? 1 : 0;
    } else if (!strcmp(k, "ta")) {
      _cfg.addr = (uint8_t)((v > 0 && v < 0xFF && v != 0xF1) ? v : 0);
    } else if (!strcmp(k, "bd")) {
      _cfg.baud = (uint16_t)((v >= 1200 && v <= 65000 && v != 10400) ? v : 0);
    } else if (!strcmp(k, "vb")) {
      _cfg.vbat = v ? 1 : 0;
    } else {
      continue;
    }
    changed = true;
  }
  if (changed && _store) _store->save(_cfg);
  emitCfg();
}

void Diag::cmdSim(char* a) {
  if (!_demo || !_l.simctl) {
    emitErr("sim", "doar in modul demo");
    return;
  }
  char* save = nullptr;
  for (char* tok = strtok_r(a, " ", &save); tok; tok = strtok_r(nullptr, " ", &save)) {
    char* eq = strchr(tok, '=');
    if (!eq) continue;
    *eq = 0;
    _l.simctl->control(tok, strtol(eq + 1, nullptr, 10));
  }
  emitSim();
}

// ------------------------------------------------------------------ legatura

int Diag::rq(const uint8_t* q, int n, uint32_t to) {
  if (!_main) return TR_NOLINK;
  _reqs++;
  int r = _main->request(q, n, _rsp, sizeof _rsp, to);
  _rqT = _main->txDoneMs();
  if (r < 0) _errs++;
  return r;
}

int Diag::rqMulti(const uint8_t* q, int n, PayloadCb cb, void* ctx, uint32_t to) {
  if (!_main) return TR_NOLINK;
  _reqs++;
  int r = _main->requestMulti(q, n, cb, ctx, to);
  _rqT = _main->txDoneMs();
  if (r < 0) _errs++;
  return r;
}

void Diag::disconnectAll() {
  if (_l.k) _l.k->disconnect();
  if (_l.sim) _l.sim->disconnect();
  _main = nullptr;
  _obdKnown = false;
  _obdOk = false;
  _sessOk = -1;
  memset(_obdSup, 0, sizeof _obdSup);
}

// which: 'K' linia K, 'S' simulator, 'A' automat (simulator in modul demo, altfel linia K).
// quick: reconectare -> doar varianta de protocol care a mers ultima data (cautarea completa dureaza).
bool Diag::doConnect(char which, bool quick) {
  disconnectAll();
  emitSt("connecting");
  IDiagTransport* m = nullptr;
  bool mod = _modAddr != 0;
  if (which == 'S' || (_demo && which == 'A')) {
    if (_l.sim) {
      _l.sim->setModule(_modAddr);
      if (_l.sim->connect(*this)) {
        m = _l.sim;
        _demo = true;
      }
    }
  } else if (_l.k) {
    _demo = false;
    KLine* k = _l.k;
    // Modul (CONNECT @xx): fast init si apoi init la 5 baud la adresa lui; profilul preferat al
    // calculatorului de motor nu se foloseste si nu se modifica.
    int forced = mod ? -1 : _cfg.kForce;
    if (!mod && quick && forced < 0 && _cfg.kPref >= 0) forced = _cfg.kPref;
    k->setForced(forced);
    k->setPreferred(mod ? -1 : _cfg.kPref);
    k->setP4(_cfg.p4);
    k->setP3(_cfg.p3);
    k->setEcho(_cfg.echo != 0);
    k->setBaud(_cfg.baud);
    k->setTarget(mod ? _modAddr : _cfg.addr);
    k->setMask(mod ? K_MASK_MODULE : K_MASK_ALL);
    if (k->connect(*this)) {
      m = k;
      int pi = k->profileIndex();
      if (!mod && pi >= 0 && pi != _cfg.kPref) {
        _cfg.kPref = (int8_t)pi;
        if (_store) _store->save(_cfg);
      }
    }
  } else {
    log('e', "Firmware fara linie K");
  }
  if (!m) {
    _main = nullptr;
    emitSt("error");
    return false;
  }
  _main = m;
  emitSt("connected");
  startSession();
  tuneP3();
  if (!mod) probeObd();  // OBD (SAE J1979) are sens doar la calculatorul de motor
  for (int i = 0; i < _n; i++) {  // suportul se reevalueaza (alt ECU / alta sesiune)
    _it[i].st = 0;
    _it[i].fails = 0;
    _it[i].last = 0;
  }
  emitSt(_mode == MD_POLL ? "polling" : "connected");
  return true;
}

bool Diag::ensureConn() {
  if (connected()) return true;
  return doConnect(autoWhich(), true);
}

// StartDiagnosticSession 10 81 (sesiunea standard). Unele ECU-uri o cer inainte de citiri; daca e
// refuzata sau ignorata, continuam: majoritatea raspund la 0x21 / 0x18 si fara ea.
void Diag::startSession() {
  _sessOk = -1;
  if (!_cfg.sess || !kwp()) return;
  uint8_t q[2] = {0x10, 0x81};
  int r = rq(q, 2, T_STD);
  char m[96];
  if (r >= 1 && _rsp[0] == 0x50) {
    _sessOk = 1;
    log('d', "Sesiune de diagnoza standard (10 81) acceptata");
    return;
  }
  _sessOk = 0;
  if (r >= 3 && _rsp[0] == 0x7F)
    snprintf(m, sizeof m, "10 81 refuzat de ECU (NRC %02X): continui fara", (unsigned)_rsp[2]);
  else
    snprintf(m, sizeof m, "10 81 fara raspuns (%s): continui fara", trText(r));
  log('d', m);
}

// P3 (pauza dupa raspuns) implicit 55 ms e sigur dar lent. Daca utilizatorul nu a fixat P3,
// incercam valori mai mici; ramane prima care merge de 3 ori la rand.
void Diag::tuneP3() {
  if (!isK() || _cfg.p3 || !_l.k->connected()) return;
  KLine* k = _l.k;
  static const uint8_t cand[] = {8, 25};
  for (uint8_t p : cand) {
    if (p >= k->p3()) break;
    uint8_t prev = k->p3();
    k->applyP3(p);
    bool ok = true;
    for (int i = 0; i < 3 && ok; i++) {
      _reqs++;
      ok = k->alive();
      if (!ok) _errs++;
    }
    if (ok) {
      char m[48];
      snprintf(m, sizeof m, "P3 optimizat: %u ms", (unsigned)p);
      log('i', m);
      return;
    }
    k->applyP3(prev);
    if (!k->connected()) return;
  }
  k->applyP3(0);
}

bool Diag::obdSupported(uint8_t pid) const {
  if (pid == 0) return true;
  int i = pid - 1;
  return (_obdSup[i / 8] & (0x80 >> (i % 8))) != 0;
}

bool Diag::readObdSupport() {
  uint8_t q[2] = {0x01, 0x00};
  int r = rq(q, 2, T_STD);
  if (r < 6 || _rsp[0] != 0x41 || _rsp[1] != 0x00) return false;
  memset(_obdSup, 0, sizeof _obdSup);
  memcpy(_obdSup, _rsp + 2, 4);
  for (int base = 0x20; base <= 0xE0; base += 0x20) {
    if (!obdSupported((uint8_t)base)) break;
    q[1] = (uint8_t)base;
    r = rq(q, 2, T_STD);
    if (r < 6 || _rsp[0] != 0x41 || _rsp[1] != base) break;
    memcpy(_obdSup + base / 8, _rsp + 2, 4);
  }
  _obdKnown = true;
  return true;
}

// OBD (SAE J1979) e optional pe scutere: il folosim doar daca ECU-ul raspunde la 01 00.
void Diag::probeObd() {
  _obdOk = false;
  _obdKnown = false;
  memset(_obdSup, 0, sizeof _obdSup);
  if (!connected()) return;
  if (readObdSupport()) {
    _obdOk = true;
    log('i', "ECU raspunde si la OBD (SAE J1979): valorile standard sunt disponibile");
  } else if (_main->obdOnly()) {
    log('w', "Sesiune OBD fara raspuns la 01 00");
  } else {
    log('d', "ECU nu raspunde la OBD 01 00 (normal la MIU): folosesc doar KWP2000");
  }
  emitObdSup();
}

void Diag::enterTask(Mode m, const char* st) {
  if (_mode != MD_SCAN && _mode != MD_INFO) _prevMode = _mode;
  _mode = m;
  _statT = _c.ms();
  _cyclesAtStat = _cycles;
  emitSt(st);
}

// Inchide o sarcina in curs (scanare / identificare) si revine la modul anterior.
void Diag::leaveTask() {
  if (_mode == MD_MODS) {
    finishMods(true, nullptr);
    return;
  }
  if (_mode == MD_VCAP) {
    finishVcap(true);
    return;
  }
  if (_mode == MD_SCAN) {
    Json j(_jb, sizeof _jb);
    char sv[3];
    hex2(_scanSvc, sv);
    j.begin().str("t", "scand").str("s", sv).num("n", _scanFound).boolean("abort", _scanCur < _scanTo).end();
    _o.line(j.c_str());
  } else if (_mode == MD_INFO) {
    emitDone("infod");
  } else {
    return;
  }
  _mode = _prevMode == MD_POLL ? MD_POLL : MD_IDLE;
  _prevMode = MD_IDLE;
  emitSt(_mode == MD_POLL ? "polling" : (connected() ? "connected" : "idle"));
}

// ------------------------------------------------------------------ citire ciclica

// POLL L=01,02 l=03 O=0C,05 o=0F A=1
//   L/l = KWP2000 0x21 local ID (majuscula = la fiecare ciclu, minuscula = rar, ~0.5 Hz)
//   O/o = OBD mod 01 PID; A=1 = si tensiunea de pe intrarea analogica
void Diag::cmdPoll(char* a) {
  leaveTask();
  if (_modAddr) {  // valorile live sunt ale calculatorului de motor: inchidem sesiunea cu modulul
    _modAddr = 0;
    disconnectAll();
  }
  _n = 0;
  _adcPoll = false;
  char* s1 = nullptr;
  for (char* tok = strtok_r(a, " ", &s1); tok; tok = strtok_r(nullptr, " ", &s1)) {
    char kind = tok[0];
    if (!kind || tok[1] != '=') continue;
    if (kind == 'A' || kind == 'a') {
      _adcPoll = tok[2] == '1';
      continue;
    }
    char K = (char)toupper((unsigned char)kind);
    if (K != 'L' && K != 'O') continue;
    bool fast = kind == K;
    char* s2 = nullptr;
    for (char* it = strtok_r(tok + 2, ",", &s2); it; it = strtok_r(nullptr, ",", &s2)) {
      uint16_t v;
      if (!parseHex16(it, &v) || v > 0xFF) continue;
      bool dup = false;
      for (int i = 0; i < _n; i++) dup |= _it[i].kind == (uint8_t)K && _it[i].id == (uint8_t)v;
      if (dup || _n >= MAX_ITEMS) continue;
      Item& x = _it[_n++];
      x.kind = (uint8_t)K;
      x.id = (uint8_t)v;
      x.fast = fast ? 1 : 0;
      x.st = 0;
      x.fails = 0;
      x.last = 0;
    }
  }
  _phase = 0;
  _fidx = 0;
  _sidx = 0;
  _mode = MD_POLL;
  _statT = _c.ms();
  _cyclesAtStat = _cycles;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "poll").num("n", _n).boolean("adc", _adcPoll).end();
  _o.line(j.c_str());
  if (!connected())
    _reconT = 0;  // pollStep() se conecteaza
  else
    emitSt("polling");
}

bool Diag::itemReady(Item& it) {
  if (it.st == 2) return false;
  if (it.st == 0) {
    const char* why = nullptr;
    if (it.kind == 'L' && !kwp())
      why = "nokwp";  // sesiune doar OBD: serviciile KWP2000 nu exista
    else if (it.kind == 'O' && !_obdOk)
      why = "noobd";
    else if (it.kind == 'O' && _obdKnown && !obdSupported(it.id))
      why = "nosup";
    if (why) {
      it.st = 2;
      emitUnsup((char)it.kind, it.id, why, -1);
      return false;
    }
    it.st = 1;
  }
  return true;
}

void Diag::readItem(Item& it) {
  uint8_t sid = it.kind == 'L' ? 0x21 : 0x01;
  uint8_t q[2] = {sid, it.id};
  int r = rq(q, 2, T_STD);
  it.last = _c.ms();
  if (!it.last) it.last = 1;
  if (r >= 2 && _rsp[0] == (uint8_t)(sid + 0x40) && _rsp[1] == it.id) {
    it.fails = 0;
    Json j(_jb, sizeof _jb);
    char h[3];
    hex2(it.id, h);
    j.begin().str("t", it.kind == 'L' ? "l" : "o").str("id", h).hex("d", _rsp + 2, r - 2).unum("ms", _rqT).end();
    _o.line(j.c_str());
    return;
  }
  if (r >= 3 && _rsp[0] == 0x7F && _rsp[1] == sid) {
    uint8_t nrc = _rsp[2];
    if (nrc == 0x22 && ++it.fails < 5) return;  // conditii momentan incorecte: mai incercam
    it.st = 2;
    emitUnsup((char)it.kind, it.id, "nrc", nrc);
    return;
  }
  if (r == TR_TIMEOUT && connected()) {
    // Fara raspuns de doua ori la rand, desi ECU-ul raspunde la altceva -> identificatorul e ignorat.
    if (++it.fails >= 2 && _main->alive()) {
      it.st = 2;
      emitUnsup((char)it.kind, it.id, "timeout", -1);
    }
    return;
  }
  if (r > 0) {  // raspuns pozitiv cu alt identificator / alt format
    if (++it.fails >= 3) {
      it.st = 2;
      emitUnsup((char)it.kind, it.id, "format", -1);
    }
    return;
  }
  it.fails++;
}

void Diag::slowStep() {
  uint32_t now = _c.ms();
  for (int k = 0; k < _n; k++) {
    int i = (_sidx + k) % _n;
    Item& it = _it[i];
    if (it.fast) continue;
    if (it.last && now - it.last < SLOW_PERIOD) continue;
    if (!itemReady(it)) continue;
    _sidx = (i + 1) % _n;
    readItem(it);
    return;
  }
}

void Diag::adcStep() {
  if (!_adc) return;
  uint32_t now = _c.ms();
  if (_adcT && now - _adcT < ADC_PERIOD) return;
  _adcT = now ? now : 1;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "adc").num("mv", _adc->readMv()).unum("ms", now).end();
  _o.line(j.c_str());
}

void Diag::vbatStep() {
  uint32_t now = _c.ms();
  if (_vbatT && now - _vbatT < VBAT_PERIOD) return;
  _vbatT = now ? now : 1;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "vbat").num("mv", _vbat->readMv()).unum("ms", now).end();
  _o.line(j.c_str());
}

void Diag::pollStep() {
  if (!connected()) {
    uint32_t now = _c.ms();
    if (_reconT == 0 || now - _reconT >= RECONNECT_PERIOD) {
      if (_main) emitSt("lost");
      if (doConnect(autoWhich(), true)) {
        _phase = 0;
        _fidx = 0;
      }
      _reconT = _c.ms();
      if (!_reconT) _reconT = 1;
    }
    return;
  }
  switch (_phase) {
    case 0:  // valorile rapide, cate una pe apel (aplicatia ramane receptiva intre cereri)
      while (_fidx < _n) {
        Item& it = _it[_fidx++];
        if (!it.fast || !itemReady(it)) continue;
        readItem(it);
        return;
      }
      _phase = 1;
      _fidx = 0;
      break;
    case 1:
      slowStep();
      _phase = 2;
      break;
    default:
      _phase = 0;
      _cycles++;
      break;
  }
}

bool Diag::service() {
  uint32_t r0 = _reqs;
  if (_mode == MD_POLL) {
    pollStep();
    // nimic de citit (lista goala sau totul nesuportat): pastram sesiunea deschisa (P3max = 5 s)
    if (_reqs == r0 && _main && _main->connected()) _main->idle();
  } else if (_mode == MD_SCAN) {
    scanStep();
  } else if (_mode == MD_INFO) {
    infoStep();
  } else if (_mode == MD_MODS) {
    modsStep();
  } else if (_mode == MD_VCAP) {
    vcapStep();
  } else if (_main) {
    if (_main->connected()) {
      _main->idle();
    } else {
      emitSt("lost");  // ex. contact oprit in timpul sesiunii
      disconnectAll();
    }
  }
  if (_mode != MD_VCAP) {
    if (_cfg.adc || (_adcPoll && _mode == MD_POLL)) adcStep();
    if (_cfg.vbat && _vbat) vbatStep();
  }
  if ((_mode == MD_POLL || _mode == MD_SCAN || _mode == MD_INFO) && _c.ms() - _statT >= STAT_PERIOD) emitStat();
  return _reqs != r0 || _mode == MD_VCAP;  // in captura: fara pauze in bucla principala
}

// ------------------------------------------------------------------ scanare identificatori

// SCAN [L|I] [de la] [pana la]: L = 21 xx (valori, implicit 01..FE), I = 1A xx (identificare, 80..9F).
void Diag::cmdScan(char* a) {
  char* s = nullptr;
  char* t = strtok_r(a, " ", &s);
  uint8_t svc = 0x21;
  uint16_t from = 0x01, to = 0xFE;
  if (t && (t[0] == 'I' || t[0] == 'i') && !t[1]) {
    svc = 0x1A;
    from = 0x80;
    to = 0x9F;
    t = strtok_r(nullptr, " ", &s);
  } else if (t && (t[0] == 'L' || t[0] == 'l') && !t[1]) {
    t = strtok_r(nullptr, " ", &s);
  }
  char* t2 = t ? strtok_r(nullptr, " ", &s) : nullptr;
  if ((t && (!parseHex16(t, &from) || from > 0xFF)) || (t2 && (!parseHex16(t2, &to) || to > 0xFF))) {
    emitErr("scan", "interval invalid (ex: SCAN L 01 FE)");
    return;
  }
  if (to < from) {
    uint16_t x = to;
    to = from;
    from = x;
  }
  leaveTask();
  if (!ensureConn()) return;
  if (!kwp()) {
    emitErr("scan", "sesiune doar OBD: serviciile KWP2000 nu sunt disponibile");
    return;
  }
  _scanSvc = svc;
  _scanCur = from;
  _scanTo = to;
  _scanFound = 0;
  enterTask(MD_SCAN, "scanning");
}

void Diag::scanStep() {
  if (!connected()) {
    emitErr("scan", "legatura pierduta");
    leaveTask();
    return;
  }
  uint8_t id = (uint8_t)_scanCur;
  uint8_t q[2] = {_scanSvc, id};
  int r = rq(q, 2, T_SCAN);
  char h[3], sv[3];
  hex2(id, h);
  hex2(_scanSvc, sv);
  if (r >= 2 && _rsp[0] == (uint8_t)(_scanSvc + 0x40) && _rsp[1] == id) {
    _scanFound++;
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "scanp").str("s", sv).str("id", h).num("n", r - 2).hex("d", _rsp + 2, r - 2).end();
    _o.line(j.c_str());
  } else if (r >= 3 && _rsp[0] == 0x7F && !nrcUnsupported(_rsp[2])) {
    // exista, dar e refuzat acum (ex. 22 conditii incorecte, 33 acces securizat): il raportam
    char n[3];
    hex2(_rsp[2], n);
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "scanp").str("s", sv).str("id", h).str("nrc", n).end();
    _o.line(j.c_str());
  } else if (r == TR_TIMEOUT) {
    if (!_main->alive() && !connected()) {
      emitErr("scan", "ECU nu mai raspunde");
      leaveTask();
      return;
    }
  }
  bool done = _scanCur >= _scanTo;
  if ((id & 0x0F) == 0x0F || done) {
    char h2[3];
    hex2((uint8_t)_scanTo, h2);
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "scan").str("s", sv).str("at", h).str("to", h2).num("n", _scanFound).end();
    _o.line(j.c_str());
  }
  if (done) {
    leaveTask();
    return;
  }
  _scanCur++;
}

// ------------------------------------------------------------------ restul motocicletei: module, baterie

// MODSCAN [F|S] [de la] [pana la]: cauta modulele care raspund pe linia K (calculator motor, ABS, bord...).
//   F = fast init (implicit, adresele 01..EF, ~0,55 s pe adresa), S = init la 5 baud (~2,8 s pe adresa,
//   doar pe un interval scurt). 33 (adresa functionala OBD) se sare. Fiecare modul gasit e inchis imediat cu
//   StopCommunication. Sesiunea curenta se inchide inainte; la final legatura ramane inchisa: aplicatia se
//   conecteaza apoi la un modul gasit (CONNECT @xx) sau inapoi la calculatorul de motor (CONNECT).
void Diag::cmdModScan(char* a) {
  char* sv = nullptr;
  char* t = strtok_r(a, " ", &sv);
  bool slow = false;
  if (t && !t[1] && strchr("FfSs", t[0])) {
    slow = t[0] == 'S' || t[0] == 's';
    t = strtok_r(nullptr, " ", &sv);
  }
  uint16_t from = 0x01, to = 0xEF;
  char* t2 = t ? strtok_r(nullptr, " ", &sv) : nullptr;
  if ((t && (!parseHex16(t, &from) || from < 0x01 || from > 0xEF)) ||
      (t2 && (!parseHex16(t2, &to) || to < 0x01 || to > 0xEF))) {
    emitErr("modscan", "interval invalid (ex: MODSCAN F 01 EF; adrese 01..EF)");
    return;
  }
  if (t && !t2) to = from;  // o singura adresa
  if (to < from) {
    uint16_t x = to;
    to = from;
    from = x;
  }
  IDiagTransport* tr = modsTransport();
  leaveTask();
  _mode = MD_IDLE;
  disconnectAll();
  _modAddr = 0;
  if (!tr) {
    log('e', "Firmware fara linie K");
    finishMods(true, "fara linie K");
    return;
  }
  if (!_demo && !_l.k->checkLine(*this)) {
    finishMods(true, "cablaj / alimentare L9637D");
    return;
  }
  _msFrom = from;
  _msTo = to;
  _msCur = from;
  _msFound = 0;
  _msSlow = slow;
  int n = 0;
  for (uint16_t x = from; x <= to; x++) n += x != 0x33;
  char f[3], tt[3];
  hex2((uint8_t)from, f);
  hex2((uint8_t)to, tt);
  _mode = MD_MODS;
  emitSt("modscan");
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "mods").str("from", f).str("to", tt).str("init", slow ? "5baud" : "fast").num("n", n);
  j.boolean("demo", _demo).end();
  _o.line(j.c_str());
}

void Diag::modsStep() {
  IDiagTransport* tr = modsTransport();
  if (!tr) {
    finishMods(true, "fara linie K");
    return;
  }
  if (_msCur == 0x33) {  // adresa functionala OBD: nu e un modul anume
    if (_msCur >= _msTo) {
      finishMods(false, nullptr);
      return;
    }
    _msCur++;
  }
  uint8_t a = (uint8_t)_msCur;
  char h[3];
  hex2(a, h);
  {
    ModuleInfo mi;
    memset(&mi, 0, sizeof mi);
    int r = tr->probeAddr(a, _msSlow, &mi);
    if (r < 0) {
      if (r == TR_ECHO) log('e', "Ecou gresit pe linia K in timpul scanarii: verifica legaturile L9637D");
      finishMods(true, r == TR_ECHO ? "ecou gresit pe linia K (cablaj)" : trText(r));
      return;
    }
    if (r > 0) {
      _msFound++;
      uint8_t kb[2] = {mi.kb1, mi.kb2};
      Json j(_jb, sizeof _jb);
      j.begin().str("t", "mod").str("a", h);
      if (mi.src) {
        char sr[3];
        hex2(mi.src, sr);
        j.str("src", sr);
      }
      j.hex("kb", kb, (mi.kb1 || mi.kb2) ? 2 : 0).boolean("kwp", mi.kwp).str("init", mi.slow ? "5baud" : "fast");
      if (mi.nrc) {
        char nr[3];
        hex2(mi.nrc, nr);
        j.str("nrc", nr);
      }
      j.end();
      _o.line(j.c_str());
    }
  }
  {
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "modp").str("a", h).num("found", _msFound).end();
    _o.line(j.c_str());
  }
  if (_msCur >= _msTo) {
    finishMods(false, nullptr);
    return;
  }
  _msCur++;
}

void Diag::finishMods(bool abort, const char* err) {
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "modd").num("n", _msFound).boolean("abort", abort);
  if (err) j.str("err", err);
  j.end();
  _o.line(j.c_str());
  _mode = MD_IDLE;
  _prevMode = MD_IDLE;
  emitSt(connected() ? "connected" : "idle");
}

// VCAP [ms]: captura rapida a tensiunii bateriei (implicit 6000 ms, 1000..10000) pentru testul de pornire.
// VCAP STOP: renunta la captura in curs (STOP ar opri si citirea live).
// Raspunsul: medie, minim / maxim ale mediilor pe 20 ms (minimul = tensiunea cea mai mica sustinuta la
// demaror), tensiunea din primele 250 ms (v0) si din ultimele 500 ms (v1), anvelopa min/max pe 100 ms.
// Valorile sunt mV pe pinul ADC: aplicatia le inmulteste cu raportul divizorului (si calibrarea).
// Cererile catre ECU se opresc pe durata capturii, apoi modul anterior (citire live / repaus) continua.
// KTEST: autotestul interfetei, fara ECU. Linia K in repaus, bucla TX -> L9637D -> K -> RX, ecoul a 16
// octeti la viteza liniei si tensiunea de pe GPIO35 (daca divizorul e montat). Inchide sesiunea cu ECU-ul:
// aplicatia reconecteaza dupa test. In demo, rezultatul vine din simulator (cu defectele din SIM kt=1..3).
void Diag::cmdKtest() {
  leaveTask();
  _mode = MD_IDLE;
  _modAddr = 0;
  KSelfTest t;
  memset(&t, 0, sizeof t);
  t.first = -1;
  t.got = -1;
  int fault = 0;
  bool sim = _demo || !_l.k;
  disconnectAll();
  if (!sim) {
    _l.k->selfTest(t);
  } else {
    fault = _l.simctl ? _l.simctl->lineFault() : 0;
    t.idle = fault != 1;
    t.loop = t.idle && fault != 2;
    t.rel = t.loop;
    if (t.rel) {
      t.n = KLine::SELFTEST_N;
      t.ok = fault == 3 ? 11 : t.n;
      if (fault == 3) {
        t.first = 5;
        t.sent = 0xF0;
        t.got = 0xF8;  // un bit pierdut: zgomot / masa proasta
      }
    }
  }
  int vb = -1;
  if (_vbat && (_cfg.vbat || _demo)) vb = fault == 1 ? 3 : _vbat->readMv();
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "ktest").boolean("demo", sim).num("idle", t.idle).num("loop", t.loop).num("rel", t.rel);
  j.num("n", t.n).num("ok", t.ok).num("first", t.first);
  if (t.first >= 0) {
    char h[3];
    hex2(t.sent, h);
    j.str("sent", h);
    if (t.got >= 0) {
      hex2((uint8_t)t.got, h);
      j.str("got", h);
    }
  }
  j.unum("baud", _l.k ? _l.k->baud() : 10400);
  if (vb >= 0) j.num("vb", vb);
  j.end();
  _o.line(j.c_str());
  // nivel 'i': aplicatia afiseaza ea rezultatul, pe intelesul tuturor (linia ramane in Jurnal)
  log('i',
      !t.idle  ? "Autotest: linia K e LOW in repaus (fara 12 V pe VS, fara rezistorul de 510 ohm sau K la masa)"
      : !t.loop ? "Autotest: TX nu ajunge pe linia K (L9637D pin 4 / pin 3 = 3,3 V / pin 1 RX)"
      : !t.rel  ? "Autotest: linia K nu revine HIGH dupa eliberare (rezistorul de 510 ohm / VS)"
      : t.ok != t.n ? "Autotest: ecou gresit la viteza liniei (masa comuna, zgomot, viteza UART)"
                    : "Autotest interfata: linia K, L9637D si ecoul sunt in regula");
  emitSt("idle");
}

void Diag::cmdVcap(char* a) {
  if (toupper((unsigned char)a[0]) == 'S') {  // VCAP STOP: opreste doar captura (citirea live continua)
    if (_mode == MD_VCAP) finishVcap(true);
    return;
  }
  if (!_vbat) {
    emitErr("vcap", "firmware fara intrare pentru tensiunea bateriei");
    return;
  }
  long ms = a[0] ? strtol(a, nullptr, 10) : (long)VCAP_DEF;
  if (ms < (long)VCAP_MIN) ms = VCAP_MIN;
  if (ms > (long)VCAP_MAX) ms = VCAP_MAX;
  leaveTask();
  Mode prev = _mode == MD_POLL ? MD_POLL : MD_IDLE;
  memset(&_vc, 0, sizeof _vc);
  _vc.start = _c.ms();
  _vc.dur = (uint32_t)ms;
  _vc.blk = -1;
  _vc.mn = 0x7FFFFFFF;
  _vc.mx = -1;
  _vc.prev = prev;
  _mode = MD_VCAP;
  emitSt("vcap");
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "vcap").str("s", "start").unum("ms", _vc.dur).end();
  _o.line(j.c_str());
}

void Diag::vcapStep() {
  uint32_t t0 = _c.ms();
  for (;;) {
    uint32_t el = _c.ms() - _vc.start;
    if (el >= _vc.dur) {
      finishVcap(false);
      return;
    }
    if (_c.ms() - t0 >= 40) return;  // inapoi in bucla principala: comenzile (ex. STOP) raman ascultate
    if (el >= _vc.nextAt) {
      vcapSample(el, _vbat->readMv());
      _vc.nextAt = el + VCAP_PERIOD;
    } else {
      _c.delayMs(1);
    }
  }
}

void Diag::vcapSample(uint32_t el, int mv) {
  if (mv < 0) mv = 0;
  int32_t b = (int32_t)(el / VCAP_BLOCK);
  if (b != _vc.blk) {
    vcapBlock();
    _vc.blk = b;
  }
  _vc.bSum += (uint32_t)mv;
  _vc.bN++;
  _vc.n++;
  _vc.sum += (uint32_t)mv;
  if (el < 250) {
    _vc.s0Sum += (uint32_t)mv;
    _vc.s0N++;
  }
  if (el + 500 >= _vc.dur) {
    _vc.s1Sum += (uint32_t)mv;
    _vc.s1N++;
  }
}

// Incheie blocul de 20 ms in curs: media lui intra in minim / maxim si in anvelopa.
void Diag::vcapBlock() {
  if (!_vc.bN || _vc.blk < 0) return;
  int avg = (int)(_vc.bSum / _vc.bN);
  uint32_t t = (uint32_t)_vc.blk * VCAP_BLOCK;
  if (avg < _vc.mn) {
    _vc.mn = avg;
    _vc.tMin = t;
  }
  if (avg > _vc.mx) {
    _vc.mx = avg;
    _vc.tMax = t;
  }
  int k = (int)(t / VCAP_BUCKET);
  if (k < VCAP_BUCKETS) {
    for (int i = _vc.envN; i <= k; i++) {
      _vc.envMin[i] = 0xFFFF;
      _vc.envMax[i] = 0;
    }
    if (k + 1 > _vc.envN) _vc.envN = (uint8_t)(k + 1);
    if (avg < _vc.envMin[k]) _vc.envMin[k] = (uint16_t)avg;
    if (avg > _vc.envMax[k]) _vc.envMax[k] = (uint16_t)avg;
  }
  _vc.bSum = 0;
  _vc.bN = 0;
}

void Diag::finishVcap(bool abort) {
  vcapBlock();
  uint32_t el = _c.ms() - _vc.start;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "vcap").str("s", abort ? "abort" : "done").unum("ms", el < _vc.dur ? el : _vc.dur);
  j.unum("n", _vc.n);
  if (_vc.n) {
    j.num("avg", (long)(_vc.sum / _vc.n)).num("min", _vc.mn).unum("tmin", _vc.tMin);
    j.num("max", _vc.mx).unum("tmax", _vc.tMax);
    if (_vc.s0N) j.num("v0", (long)(_vc.s0Sum / _vc.s0N));
    if (_vc.s1N && !abort) j.num("v1", (long)(_vc.s1Sum / _vc.s1N));
    j.arrOpen("env");
    char t[24];
    for (int i = 0; i < _vc.envN; i++) {
      if (_vc.envMin[i] == 0xFFFF)
        snprintf(t, sizeof t, "%snull", i ? "," : "");
      else
        snprintf(t, sizeof t, "%s[%u,%u]", i ? "," : "", (unsigned)_vc.envMin[i], (unsigned)_vc.envMax[i]);
      j.raw(t);
    }
    j.arrClose();
  }
  j.end();
  _o.line(j.c_str());
  _mode = _vc.prev;
  emitSt(_mode == MD_POLL ? "polling" : (connected() ? "connected" : "idle"));
}

// ------------------------------------------------------------------ identificare

void Diag::cmdInfo() {
  leaveTask();
  if (!ensureConn()) return;
  _infoIdx = 0;
  if (!kwp()) {
    _prevMode = _mode;
    _mode = MD_INFO;
    finishInfo();
    return;
  }
  enterTask(MD_INFO, "info");
}

void Diag::infoStep() {
  if (!connected()) {
    emitErr("info", "legatura pierduta");
    leaveTask();
    return;
  }
  if (_infoIdx >= INFO_COUNT) {
    finishInfo();
    return;
  }
  uint8_t opt = INFO_OPTS[_infoIdx++];
  uint8_t q[2] = {0x1A, opt};
  int r = rq(q, 2, T_STD);
  if (r >= 2 && _rsp[0] == 0x5A && _rsp[1] == opt) {
    char o[3];
    hex2(opt, o);
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "info").str("k", "1a").str("o", o).hex("d", _rsp + 2, r - 2);
    tagMod(j);
    j.end();
    _o.line(j.c_str());
  } else if (r == TR_TIMEOUT) {
    if (!_main->alive()) _infoIdx = INFO_COUNT;  // ECU-ul nu mai raspunde deloc: ne oprim
  }
}

void Diag::finishInfo() {
  if (isK() && _l.k->connected()) {
    KLine* k = _l.k;
    uint8_t kb[2] = {k->keyByte1(), k->keyByte2()};
    char e[3], tg[3];
    hex2(k->ecuAddr() ? k->ecuAddr() : k->target(), e);
    hex2(k->target(), tg);
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "info").str("k", "kb").hex("d", kb, 2).num("kp", k->profileIndex());
    j.str("ecu", e).str("tgt", tg).str("init", k->initName());
    j.str("hdr", k->headerNoAddr() ? "noaddr" : "addr").str("len", k->headerLenByte() ? "byte" : "fmt");
    j.num("p3", k->p3()).num("p4", k->p4()).unum("bd", k->baud()).num("sess", _sessOk);
    j.boolean("kwp", kwp());
    tagMod(j);
    j.end();
    _o.line(j.c_str());
  } else if (_modAddr && _main && _main->connected()) {  // simulator: aceleasi campuri, fara linie K
    char e[3];
    hex2(_main->target() ? _main->target() : _modAddr, e);
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "info").str("k", "kb").str("ecu", e).str("tgt", e).str("init", "sim").num("sess", _sessOk);
    j.boolean("kwp", kwp());
    tagMod(j);
    j.end();
    _o.line(j.c_str());
  }
  if (!_modAddr) {
    emitObdSup();
    if (_obdOk) readVin();
  }
  leaveTask();  // trimite "infod"
}

namespace {
struct VinCtx {
  char v[24];
  uint8_t k[20];
  bool have;
  bool can;
};
void vinCb(void* ctx, const uint8_t* p, int len) {
  VinCtx* c = (VinCtx*)ctx;
  if (len < 4 || p[0] != 0x49 || p[1] != 0x02) return;
  if (len >= 20) {  // un singur cadru: 49 02 01 + 17 caractere
    memcpy(c->v, p + 3, 17);
    c->v[17] = 0;
    c->can = true;
    c->have = true;
    return;
  }
  int idx = p[2];  // stil K-line: 5 mesaje a cate 4 octeti
  if (idx < 1 || idx > 5 || len < 7) return;
  memcpy(c->k + (idx - 1) * 4, p + 3, 4);
  c->have = true;
}
}  // namespace

void Diag::readVin() {
  VinCtx ctx;
  memset(&ctx, 0, sizeof ctx);
  uint8_t q[2] = {0x09, 0x02};
  int r = rqMulti(q, 2, vinCb, &ctx, T_STD);
  if (r <= 0 || !ctx.have) return;
  if (!ctx.can) {
    memcpy(ctx.v, ctx.k + 3, 17);
    ctx.v[17] = 0;
  }
  for (int i = 0; i < 17; i++)
    if ((unsigned char)ctx.v[i] < 0x20 || (unsigned char)ctx.v[i] > 0x7E) return;
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "info").str("k", "vin").str("v", ctx.v).end();
  _o.line(j.c_str());
}

// ------------------------------------------------------------------ erori

namespace {
struct KDtcCtx {
  uint8_t sid;  // raspunsul pozitiv asteptat: 0x58 / 0x57 / 0x53
  uint16_t code[64];
  uint8_t st[64];
  bool hasSt;
  bool pos;
  int n;
  int declared;
  int nrc;
  uint8_t raw[64];  // primul cadru pozitiv (pentru depanare / formate necunoscute)
  int rawN;
};

// 58 / 57: [SID] [numar] { [DTC hi] [DTC lo] [stare] (+ date suplimentare) } ...
// 53:      [SID] [numar] { [DTC hi] [DTC lo] } ...
void kdtcCb(void* ctx, const uint8_t* p, int len) {
  KDtcCtx* c = (KDtcCtx*)ctx;
  if (len >= 3 && p[0] == 0x7F) {
    c->nrc = p[2];
    return;
  }
  if (len < 2 || p[0] != c->sid) return;
  if (!c->pos) {
    c->rawN = len < (int)sizeof c->raw ? len : (int)sizeof c->raw;
    memcpy(c->raw, p, (size_t)c->rawN);
  }
  c->pos = true;
  int cnt = p[1];
  c->declared += cnt;
  const uint8_t* d = p + 2;
  int dl = len - 2;
  if (cnt <= 0 || dl < 2) return;
  int w;
  if (c->sid == 0x53 || dl == cnt * 2) {
    w = 2;  // fara octet de stare
  } else if (dl % cnt == 0 && dl / cnt >= 3) {
    w = dl / cnt;  // stare + eventual date de mediu pe fiecare cod
  } else {
    w = 3;
  }
  c->hasSt = w >= 3;
  for (int i = 0; i < cnt && (i + 1) * w <= dl; i++) {
    const uint8_t* e = d + i * w;
    uint16_t code = (uint16_t)((e[0] << 8) | e[1]);
    if (!code) continue;
    bool dup = false;
    for (int k = 0; k < c->n; k++) dup |= c->code[k] == code;
    if (dup || c->n >= 64) continue;
    c->code[c->n] = code;
    c->st[c->n] = w >= 3 ? e[2] : 0;
    c->n++;
  }
}

struct ODtcCtx {
  uint8_t mode;
  uint16_t codes[48];
  int n;
  int nrc;
};
void odtcCb(void* ctx, const uint8_t* p, int len) {
  ODtcCtx* c = (ODtcCtx*)ctx;
  if (len >= 3 && p[0] == 0x7F) {
    c->nrc = p[2];
    return;
  }
  if (len < 1 || p[0] != (uint8_t)(c->mode + 0x40)) return;
  const uint8_t* d = p + 1;
  int dl = len - 1;
  if (dl % 2 == 1) {  // octet de numar (stil ISO 15765 / KWP lung)
    d++;
    dl--;
  }
  for (int i = 0; i + 1 < dl; i += 2) {
    uint16_t code = (uint16_t)((d[i] << 8) | d[i + 1]);
    if (!code) continue;
    bool dup = false;
    for (int k = 0; k < c->n; k++) dup |= c->codes[k] == code;
    if (!dup && c->n < 48) c->codes[c->n++] = code;
  }
}
}  // namespace

void Diag::readKwpDtc() {
  int8_t& mem = dtcMem();
  int order[DTC_COUNT];
  int no = 0;
  if (mem >= 0) order[no++] = mem;
  for (int i = 0; i < DTC_COUNT; i++)
    if (i != mem) order[no++] = i;
  int lastNrc = -1, lastErr = TR_TIMEOUT;
  for (int k = 0; k < no; k++) {
    const DtcMethod& m = DTC_M[order[k]];
    KDtcCtx ctx;
    memset(&ctx, 0, sizeof ctx);
    ctx.sid = (uint8_t)(m.q[0] + 0x40);
    ctx.nrc = -1;
    int r = rqMulti(m.q, m.n, kdtcCb, &ctx, T_DTC);
    if (ctx.pos) {
      mem = (int8_t)order[k];
      char qh[9];
      toHex(m.q, m.n, qh);
      Json j(_jb, sizeof _jb);
      j.begin().str("t", "dtc").str("src", "kwp").str("q", qh).num("n", ctx.declared).boolean("st", ctx.hasSt);
      j.arrOpen("list");
      for (int i = 0; i < ctx.n; i++) {
        char c[5], s[3];
        hex4(ctx.code[i], c);
        j.elemObjOpen().str("c", c);
        if (ctx.hasSt) {
          hex2(ctx.st[i], s);
          j.str("s", s);
        }
        j.elemObjClose();
      }
      j.arrClose().hex("r", ctx.raw, ctx.rawN);
      tagMod(j);
      j.end();
      _o.line(j.c_str());
      return;
    }
    if (ctx.nrc >= 0) {
      lastNrc = ctx.nrc;
      if (!nrcUnsupported((uint8_t)ctx.nrc)) break;  // cerere inteleasa, dar refuzata acum
      continue;
    }
    lastErr = r;
    if (r == TR_TIMEOUT && !_main->alive()) break;
    if (!connected()) break;
  }
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "dtc").str("src", "kwp");
  if (lastNrc >= 0) {
    char n[3];
    hex2((uint8_t)lastNrc, n);
    j.str("nrc", n);
  } else {
    j.str("err", trText(lastErr));
  }
  tagMod(j);
  j.end();
  _o.line(j.c_str());
}

void Diag::readObdDtc(uint8_t mode) {
  ODtcCtx ctx;
  ctx.mode = mode;
  ctx.n = 0;
  ctx.nrc = -1;
  uint8_t q[1] = {mode};
  int r = rqMulti(q, 1, odtcCb, &ctx, T_DTC);
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "dtc").str("src", "obd").num("mode", mode);
  if (r > 0 && ctx.nrc < 0) {
    j.arrOpen("list");
    for (int i = 0; i < ctx.n; i++) {
      char c[5];
      hex4(ctx.codes[i], c);
      j.elemObjOpen().str("c", c).elemObjClose();
    }
    j.arrClose();
  } else if (ctx.nrc >= 0) {
    char n[3];
    hex2((uint8_t)ctx.nrc, n);
    j.str("nrc", n);
  } else {
    j.str("err", trText(r));
  }
  j.end();
  _o.line(j.c_str());
}

void Diag::cmdDtc() {
  if (_mode == MD_MODS || _mode == MD_VCAP) leaveTask();
  if (!ensureConn()) {
    emitDone("dtcd");
    return;
  }
  if (kwp()) readKwpDtc();
  if (_obdOk) {
    readObdDtc(0x03);
    readObdDtc(0x07);
  } else if (!kwp()) {
    Json j(_jb, sizeof _jb);
    j.begin().str("t", "dtc").str("src", "obd").num("mode", 3).str("err", "obd indisponibil");
    tagMod(j);
    j.end();
    _o.line(j.c_str());
  }
  emitDone("dtcd");
}

void Diag::clearKwp() {
  int order[CLR_COUNT];
  int no = 0;
  int8_t& mem = clrMem();
  if (mem >= 0) order[no++] = mem;
  for (int i = 0; i < CLR_COUNT; i++)
    if (i != mem) order[no++] = i;
  int r = TR_TIMEOUT;
  const uint8_t* q = CLR_M[order[0]];
  for (int k = 0; k < no; k++) {
    q = CLR_M[order[k]];
    r = rq(q, 3, T_LONG);
    if (r >= 1 && _rsp[0] == 0x54) {
      mem = (int8_t)order[k];
      break;
    }
    if (r >= 3 && _rsp[0] == 0x7F && nrcUnsupported(_rsp[2])) continue;
    if (r == TR_TIMEOUT && _main->alive()) continue;
    break;  // refuzat (ex. 22 = motor pornit) sau legatura pierduta
  }
  char qh[7];
  toHex(q, 3, qh);
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "clr").str("src", "kwp").str("q", qh).boolean("ok", r >= 1 && _rsp[0] == 0x54);
  if (r >= 3 && _rsp[0] == 0x7F) {
    char n[3];
    hex2(_rsp[2], n);
    j.str("nrc", n);
  } else if (r < 0) {
    j.str("err", trText(r));
  }
  tagMod(j);
  j.end();
  _o.line(j.c_str());
}

void Diag::clearObd() {
  uint8_t q[1] = {0x04};
  int r = rq(q, 1, T_LONG);
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "clr").str("src", "obd").boolean("ok", r >= 1 && _rsp[0] == 0x44);
  if (r >= 3 && _rsp[0] == 0x7F) {
    char n[3];
    hex2(_rsp[2], n);
    j.str("nrc", n);
  } else if (r < 0) {
    j.str("err", trText(r));
  }
  j.end();
  _o.line(j.c_str());
}

// Sterge erorile (KWP2000 si/sau OBD), apoi le citeste din nou: ce ramane e defect prezent acum.
void Diag::cmdClear() {
  if (_mode == MD_MODS || _mode == MD_VCAP) leaveTask();
  if (!ensureConn()) {
    emitDone("dtcd");
    return;
  }
  if (kwp()) clearKwp();
  if (_obdOk) clearObd();
  if (!kwp() && !_obdOk) emitErr("clr", "ECU nu ofera stergerea erorilor pe aceasta legatura");
  cmdDtc();
}

// ------------------------------------------------------------------ RAW

// Fara RAW! sunt permise doar serviciile de citire (si stergerea erorilor): nimic nu scrie in ECU,
// nu porneste rutine / teste de actuatori si nu reseteaza calculatorul.
static bool rawAllowed(const uint8_t* q, int n) {
  uint8_t sid = q[0];
  if (sid >= 0x01 && sid <= 0x0A) return true;  // OBD (inclusiv 04 = stergere coduri)
  switch (sid) {
    case 0x10:  // doar sesiunea standard (0x85 = programare!)
      return n == 2 && q[1] == 0x81;
    case 0x12:  // freeze frame
    case 0x13:  // citire erori
    case 0x14:  // stergere erori
    case 0x17:
    case 0x18:
    case 0x1A:  // identificare
    case 0x21:  // citire dupa local ID
    case 0x22:  // citire dupa common ID
    case 0x23:  // citire memorie (doar citire)
    case 0x3E:  // tester present
      return true;
    default:
      return false;
  }
}

void Diag::cmdRaw(char* a, bool expert) {
  uint8_t q[255];
  int n = parseHex(a, q, sizeof q);
  if (n <= 0) {
    emitErr("raw", "hex invalid (ex: RAW 21 01)");
    return;
  }
  if (!expert && !rawAllowed(q, n)) {
    emitErr("raw", "serviciu blocat ca masura de siguranta (scriere / rutina / test actuator / reset); RAW! il permite");
    return;
  }
  if (_mode == MD_MODS || _mode == MD_VCAP) leaveTask();
  if (!ensureConn()) return;
  int r = rq(q, n, T_LONG);
  Json j(_jb, sizeof _jb);
  j.begin().str("t", "raw").hex("q", q, n);
  if (r > 0)
    j.hex("r", _rsp, r);
  else
    j.str("e", trText(r));
  tagMod(j);
  j.unum("ms", _rqT).end();
  _o.line(j.c_str());
}

}  // namespace pmiu
