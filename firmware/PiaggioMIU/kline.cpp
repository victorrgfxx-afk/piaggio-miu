#include "kline.h"

#include <stdio.h>
#include <string.h>

namespace pmiu {

static const uint8_t OBD_ADDR = 0x33;

// Ordinea conteaza: intai fast init (rapid, folosit de ECU-urile Marelli KWP2000), apoi init la 5 baud.
// 0x10 / 0x11 / 0x12 sunt adresele uzuale ale calculatorului de motor in KWP2000; 0x33 = OBD functional.
const KProfile K_PROFILES[] = {
    {"KWP2000 fast-init 0x10", KI_FAST, 0x10, 55},
    {"KWP2000 fast-init 0x11", KI_FAST, 0x11, 55},
    {"KWP2000 fast-init 0x12", KI_FAST, 0x12, 55},
    {"OBD ISO 14230-4 fast-init", KI_FAST, OBD_ADDR, 55},
    {"KWP2000 5-baud 0x10", KI_5BAUD, 0x10, 55},
    {"KWP2000 5-baud 0x11", KI_5BAUD, 0x11, 55},
    {"KWP2000 5-baud 0x12", KI_5BAUD, 0x12, 55},
    {"OBD 5-baud 0x33", KI_5BAUD, OBD_ADDR, 55},
};
const int K_PROFILE_COUNT = (int)(sizeof(K_PROFILES) / sizeof(K_PROFILES[0]));

// Cererile folosite la verificarea legaturii (si ca keep-alive): prima care primeste raspuns ramane.
static const uint8_t Q_TP[2] = {0x3E, 0x01};   // TesterPresent
static const uint8_t Q_ID[2] = {0x1A, 0x80};   // ReadEcuIdentification
static const uint8_t Q_OBD[2] = {0x01, 0x00};  // OBD: PID-uri suportate

static uint8_t sumAdd(const uint8_t* d, int n) {
  uint8_t s = 0;
  for (int i = 0; i < n; i++) s = (uint8_t)(s + d[i]);
  return s;
}

namespace {
class NullLog : public ILog {
 public:
  void log(char, const char*) override {}
};
NullLog g_null;
}  // namespace

KLine::KLine(IByteLink& link, IClock& clk)
    : _l(link),
      _c(clk),
      _p(&K_PROFILES[0]),
      _pi(-1),
      _pref(-1),
      _forced(-1),
      _mask(K_MASK_ALL),
      _connected(false),
      _active(false),
      _echoOn(true),
      _noAddr(false),
      _lenByte(false),
      _initDone(false),
      _answered(false),
      _initNrc(0),
      _fr(KF_ISO),
      _target(0x10),
      _ecu(0),
      _tgtOv(0),
      _baud(10400),
      _aliveQ(Q_TP),
      _aliveN(2),
      _idleFails(0),
      _p3(55),
      _p3cfg(0),
      _p4(0),
      _p4cfg(0),
      _lastRx(0),
      _lastTx(0),
      _fails(0),
      _kb1(0),
      _kb2(0),
      _lastErr(0),
      _log(&g_null) {
  strcpy(_name, "K-line");
}

const char* KLine::initName() const { return _p->init == KI_FAST ? "fast" : "5baud"; }

uint32_t KLine::lastActivity() const { return (int32_t)(_lastRx - _lastTx) > 0 ? _lastRx : _lastTx; }

void KLine::idleWait(uint32_t ms) {
  uint32_t el = _c.ms() - lastActivity();
  if (el < ms) _c.delayMs(ms - el);
}

void KLine::waitP3() {
  uint32_t el = _c.ms() - _lastRx;
  if (el < _p3) _c.delayMs(_p3 - el);
}

// Verifica cablajul fara ECU: linia trebuie sa fie HIGH in repaus, iar TX=LOW trebuie sa se vada pe RX
// (TX -> L9637D -> K -> comparator -> RX).
int KLine::lineTest() {
  _l.end();
  _active = false;
  _l.setTx(true);
  _c.delayMs(10);
  if (_l.rxLevel() == 0) {
    _c.delayMs(100);
    if (_l.rxLevel() == 0) return LT_STUCK_LOW;
  }
  _l.setTx(false);
  _c.delayMs(3);
  int lv = _l.rxLevel();
  _l.setTx(true);
  _c.delayMs(3);
  _lastTx = _c.ms();
  return lv == 0 ? LT_OK : LT_NO_LOOP;
}

// Modelul de octeti pentru ecou: fronturi in toate pozitiile (55/AA), linia tinuta jos ~0,9 ms (00),
// tinuta sus (FF) si combinatii. Fara init si fara antet: un ECU KWP2000 ii ignora (asteapta fast init
// sau adresa la 5 baud), deci testul se poate face si cu scuterul legat.
static const uint8_t SELFTEST_PAT[KLine::SELFTEST_N] = {0x55, 0xAA, 0x00, 0xFF, 0x0F, 0xF0, 0x33, 0xCC,
                                                         0x5A, 0xA5, 0x01, 0x80, 0x7E, 0xE7, 0x96, 0x69};

void KLine::selfTest(KSelfTest& t) {
  memset(&t, 0, sizeof t);
  t.first = -1;
  t.got = -1;
  disconnect();
  _l.end();
  _active = false;
  _l.setTx(true);
  _c.delayMs(10);
  int lv = _l.rxLevel();
  if (lv == 0) {
    _c.delayMs(100);
    lv = _l.rxLevel();
  }
  t.idle = lv ? 1 : 0;
  if (t.idle) {
    _l.setTx(false);
    _c.delayMs(3);
    t.loop = _l.rxLevel() == 0 ? 1 : 0;
    _l.setTx(true);
    _c.delayMs(3);
    t.rel = _l.rxLevel() ? 1 : 0;
  }
  if (t.idle && t.loop && t.rel) {
    _l.begin(_baud);
    _c.delayMs(5);
    _l.clearInput();
    t.n = SELFTEST_N;
    for (int i = 0; i < SELFTEST_N; i++) {
      _l.write(SELFTEST_PAT + i, 1);
      int b = _l.read(ECHO_TIMEOUT);
      if (b == SELFTEST_PAT[i]) {
        t.ok++;
      } else if (t.first < 0) {
        t.first = (int16_t)i;
        t.sent = SELFTEST_PAT[i];
        t.got = (int16_t)b;
      }
    }
    _c.delayMs(5);
    _l.clearInput();
    _l.end();
  }
  _lastTx = _c.ms();
}

bool KLine::checkLine(ILog& log) {
  int lt = lineTest();
  if (lt == LT_STUCK_LOW) {
    log.log('e',
            "Linia K e blocata LOW: verifica +12V pe L9637D pin 7 (VS), rezistenta 510R intre K (pin 6) si VS, "
            "masa comuna ESP32 - L9637D - scuter");
    _lastErr = TR_BUS;
    return false;
  }
  if (lt == LT_NO_LOOP) {
    log.log('e',
            "TX nu se vede pe RX: verifica L9637D pin 4 (TX) <- GPIO TX, pin 1 (RX) -> GPIO RX, pin 3 = 3.3V, "
            "pin 5 = GND, pin 7 = +12V");
    _lastErr = TR_ECHO;
    return false;
  }
  return true;
}

bool KLine::connect(ILog& log) {
  _log = &log;
  disconnect();
  _lastErr = 0;
  if (!checkLine(log)) return false;
  int order[16];
  int n = 0;
  if (_forced >= 0 && _forced < K_PROFILE_COUNT) {
    order[n++] = _forced;
  } else {
    if (_pref >= 0 && _pref < K_PROFILE_COUNT && (_mask & (1u << _pref))) order[n++] = _pref;
    for (int i = 0; i < K_PROFILE_COUNT; i++)
      if (i != _pref && (_mask & (1u << i))) order[n++] = i;
  }
  // Trecerea 1: P4 configurat (implicit 0 = octeti lipiti). Trecerea 2: P4 = 6 ms (unele ECU-uri Marelli
  // nu accepta octetii testerului lipiti), doar pentru fast init si pentru variantele la 5 baud la care
  // ECU-ul a raspuns la init dar nu si la cereri.
  bool initOk[16];
  memset(initOk, 0, sizeof initOk);
  for (int pass = 0; pass < 2; pass++) {
    _p4 = pass == 0 ? _p4cfg : (uint8_t)(_p4cfg >= 5 ? 0 : 6);
    for (int k = 0; k < n; k++) {
      int idx = order[k];
      if (pass == 1 && K_PROFILES[idx].init == KI_5BAUD && !initOk[k]) continue;
      if (connectProfile(idx, log)) return true;
      if (_lastErr == TR_ECHO) return false;
      initOk[k] = _initDone;
    }
  }
  if (_tgtOv) {
    char m[160];
    snprintf(m, sizeof m,
             "Niciun raspuns la adresa 0x%02X pe linia K (nici fast init, nici init la 5 baud). Contact pus? "
             "Modulul e legat la aceeasi linie K?",
             (unsigned)_tgtOv);
    log.log('w', m);
  } else {
    log.log('w',
            "ECU MIU nu raspunde pe linia K. Contact pus (cheia pe ON)? Firul K la pinul corect al mufei de "
            "diagnoza? Masa comuna? Vezi Ajutor > Depanare.");
  }
  return false;
}

bool KLine::connectProfile(int idx, ILog& log) {
  _log = &log;
  if (idx < 0 || idx >= K_PROFILE_COUNT) return false;
  _connected = false;
  _p = &K_PROFILES[idx];
  _pi = idx;
  _target = (_tgtOv && _p->target != OBD_ADDR) ? _tgtOv : _p->target;
  _fr = _target == OBD_ADDR ? KF_ISO_FUNC : KF_ISO;
  _noAddr = false;
  _lenByte = false;
  _ecu = 0;
  _p3 = _p3cfg ? _p3cfg : _p->p3ms;
  _kb1 = _kb2 = 0;
  _lastErr = 0;
  _initDone = false;
  char m[112];
  if (_target != _p->target)
    snprintf(m, sizeof m, "Incerc %s cu adresa fortata 0x%02X (P4=%u ms)", _p->name, (unsigned)_target, (unsigned)_p4);
  else
    snprintf(m, sizeof m, "Incerc %s (P4=%u ms)", _p->name, (unsigned)_p4);
  log.log('i', m);

  _l.end();
  _active = false;
  _l.setTx(true);
  bool ok = _p->init == KI_FAST ? fastInit() : slowInit();
  if (!ok) {
    if (_lastErr == TR_ECHO) log.log('e', "Ecou gresit pe linia K in timpul init: verifica legaturile L9637D");
    _l.end();
    return false;
  }
  _initDone = true;
  applyKeyBytes();
  _active = true;
  _connected = true;
  _fails = 0;
  _idleFails = 0;
  if (probe()) {
    if (_target != _p->target)
      snprintf(_name, sizeof _name, "K-line KWP2000 %s @0x%02X", _p->init == KI_FAST ? "fast-init" : "5-baud",
               (unsigned)_target);
    else
      snprintf(_name, sizeof _name, "K-line %s", _p->name);
    snprintf(m, sizeof m, "Conectat: %s, octeti cheie %02X %02X, ECU 0x%02X%s", _p->name, (unsigned)_kb1,
             (unsigned)_kb2, (unsigned)(_ecu ? _ecu : _target), _noAddr ? ", antet fara adrese" : "");
    log.log('i', m);
    return true;
  }
  if (_lastErr == TR_ECHO) {
    log.log('e',
            "Ecou lipsa/gresit pe linia K: verifica L9637D (pin 1 RX, pin 4 TX, pin 3 VCC, pin 7 VS) si "
            "legatura la K");
  } else {
    snprintf(m, sizeof m, "ECU a raspuns la init (%s, octeti cheie %02X %02X) dar nu si la cereri", _p->name,
             (unsigned)_kb1, (unsigned)_kb2);
    log.log('w', m);
  }
  _connected = false;
  _active = false;
  _l.end();
  return false;
}

// O cerere oarecare trebuie sa primeasca un raspuns (pozitiv SAU negativ): asa stim ca sesiunea merge.
bool KLine::probe() {
  const uint8_t* q[3];
  int nq = 0;
  if (_fr == KF_ISO) {
    q[nq++] = Q_TP;
    q[nq++] = Q_ID;
    q[nq++] = Q_OBD;
  } else {
    q[nq++] = Q_OBD;
  }
  for (int i = 0; i < nq; i++) {
    int r = transact(q[i], 2, _rx, sizeof _rx, PROBE_TIMEOUT, nullptr, nullptr);
    if (r > 0) {
      _aliveQ = q[i];
      _aliveN = 2;
      return true;
    }
    _lastErr = r;
    if (r == TR_ECHO) return false;
  }
  return false;
}

bool KLine::alive() {
  if (!_connected) return false;
  return exec(_aliveQ, _aliveN, _rx, sizeof _rx, PROBE_TIMEOUT, nullptr, nullptr) > 0;
}

// Scanarea modulelor: StartCommunication la o adresa (fast init cu asteptare scurta sau init la 5 baud).
// Un modul care raspunde e inchis imediat cu StopCommunication (0x82), ca sa nu ramana in sesiune cat
// sondam urmatoarea adresa. Un raspuns la 5 baud cu octeti cheie non-KWP2000 conteaza tot ca modul gasit.
int KLine::probeAddr(uint8_t addr, bool slow, ModuleInfo* out) {
  if (_connected || _active) disconnect();
  _connected = false;
  _initDone = false;
  _fr = KF_ISO;
  _noAddr = false;
  _lenByte = false;
  _target = addr;
  _ecu = 0;
  _kb1 = _kb2 = 0;
  _lastErr = 0;
  _p3 = _p3cfg ? _p3cfg : 55;
  _p4 = _p4cfg;
  _l.end();
  _active = false;
  _l.setTx(true);
  bool ok = slow ? slowInit() : fastInit(SCAN_WAIT);
  if (_lastErr == TR_ECHO) {
    _l.end();
    return TR_ECHO;
  }
  if (!ok && !_answered) {
    _l.end();
    return 0;
  }
  if (out) {
    out->addr = addr;
    out->src = _ecu;
    out->kb1 = _kb1;
    out->kb2 = _kb2;
    out->kwp = ok && _kb2 == 0x8F;
    out->slow = slow;
    out->nrc = _initNrc;
  }
  if (ok && _fr != KF_ISO9141) {
    applyKeyBytes();
    _active = true;
    uint8_t q = 0x82;
    transact(&q, 1, _rx, sizeof _rx, 150, nullptr, nullptr);
  }
  _active = false;
  _l.end();
  return 1;
}

void KLine::disconnect() {
  if (_active && _connected && _fr != KF_ISO9141) {
    uint8_t q = 0x82;  // StopCommunication: ECU-ul inchide sesiunea imediat
    transact(&q, 1, _rx, sizeof _rx, 150, nullptr, nullptr);
  }
  if (_active) _l.end();
  _connected = false;
  _active = false;
  strcpy(_name, "K-line");
}

// ISO 14230-2: octetul cheie 1 spune ce formate de antet accepta ECU-ul.
//   bit0 AL0 lungime in octetul de format, bit1 AL1 octet de lungime separat,
//   bit2 HB0 antet de 1 octet (fara adrese), bit3 HB1 antet cu adresa tinta/sursa, bit6 = 1.
void KLine::applyKeyBytes() {
  _noAddr = false;
  _lenByte = false;
  if (_fr != KF_ISO || _kb2 != 0x8F || !(_kb1 & 0x40)) return;
  bool al0 = _kb1 & 0x01, al1 = _kb1 & 0x02, hb0 = _kb1 & 0x04, hb1 = _kb1 & 0x08;
  _noAddr = !hb1 && hb0;
  _lenByte = !al0 && al1;
}

bool KLine::fastInit(uint32_t waitMs) {
  _l.end();
  _active = false;
  _l.setTx(true);
  idleWait(W5_IDLE);
  _l.setTx(false);  // TiniL = 25 ms
  _c.delayMs(25);
  _l.setTx(true);  // TWuP - TiniL = 25 ms
  uint32_t t = _c.ms();
  _l.begin(_baud);
  _l.clearInput();
  while (_c.ms() - t < 25) _c.delayUs(250);
  uint8_t sc = 0x81;  // StartCommunication
  _answered = false;
  _initNrc = 0;
  int e = sendFrame(&sc, 1);
  if (e < 0) {
    _lastErr = e;
    return false;
  }
  uint32_t t0 = _c.ms();
  for (;;) {
    uint32_t el = _c.ms() - t0;
    if (el >= waitMs) break;
    int r = recvFrame(_rx, sizeof _rx, waitMs - el);
    if (r == TR_TIMEOUT) break;
    _lastRx = _c.ms();
    if (r >= 1 && _rx[0] == 0xC1) {
      _kb1 = r > 1 ? _rx[1] : 0;
      _kb2 = r > 2 ? _rx[2] : 0;
      _answered = true;
      return true;
    }
    if (r >= 2 && _rx[0] == 0x7F && _rx[1] == 0x81) {  // modul prezent, dar refuza sesiunea
      _answered = true;
      _initNrc = r >= 3 ? _rx[2] : 0;
      break;
    }
  }
  _lastRx = _c.ms();
  _lastErr = TR_TIMEOUT;
  return false;
}

bool KLine::slowInit() {
  _l.end();
  _active = false;
  _l.setTx(true);
  idleWait(W5_IDLE);
  const uint8_t addr = _target;
  _l.setTx(false);  // bit de start, 5 baud = 200 ms/bit
  _c.delayMs(200);
  for (int i = 0; i < 8; i++) {
    _l.setTx(((addr >> i) & 1) != 0);
    _c.delayMs(200);
  }
  _l.setTx(true);  // bit de stop / linie libera
  _l.begin(_baud);
  _l.clearInput();
  _lastTx = _c.ms();
  _answered = false;
  _initNrc = 0;
  int s = _l.read(200 + 330);  // bit stop + W1 (max 300 ms)
  if (s >= 0) _answered = true;  // ceva a raspuns la adresa trimisa (chiar daca nu cu 0x55)
  if (s != 0x55) {
    _lastRx = _c.ms();
    _lastErr = TR_TIMEOUT;
    if (s >= 0) {
      char m[112];
      snprintf(m, sizeof m, "Init 5 baud 0x%02X: primit 0x%02X in loc de 0x55 (ECU la alta viteza decat %lu baud?)",
               (unsigned)addr, (unsigned)s, (unsigned long)_baud);
      _log->log('d', m);
    }
    return false;
  }
  int k1 = _l.read(40);
  int k2 = _l.read(40);
  if (k1 < 0 || k2 < 0) {
    _lastRx = _c.ms();
    _lastErr = TR_TIMEOUT;
    return false;
  }
  _kb1 = (uint8_t)k1;
  _kb2 = (uint8_t)k2;
  bool kwp = _kb2 == 0x8F;
  if (!kwp && addr != OBD_ADDR) {
    // ECU-ul a raspuns, dar cu un protocol non-KWP2000 (ex. protocol Marelli vechi): il raportam.
    char m[128];
    snprintf(m, sizeof m,
             "ECU la 0x%02X a raspuns la init 5 baud cu octetii cheie %02X %02X (protocol non-KWP2000, "
             "nesuportat inca)",
             (unsigned)addr, (unsigned)_kb1, (unsigned)_kb2);
    _log->log('w', m);
    _lastErr = TR_FORMAT;
    _lastRx = _c.ms();
    return false;
  }
  _c.delayMs(30);  // W4 = 25..50 ms
  uint8_t inv = (uint8_t)~_kb2;
  _l.write(&inv, 1);
  if (_echoOn) {
    int e = _l.read(ECHO_TIMEOUT);
    if (e != inv) {
      _lastErr = TR_ECHO;
      return false;
    }
  } else {
    _l.flush();
  }
  _lastTx = _c.ms();
  int c = _l.read(150);
  _lastRx = _c.ms();
  if (c != (uint8_t)~addr) {
    _lastErr = TR_TIMEOUT;
    return false;
  }
  // KB2 = 0x8F -> ISO 14230 (KWP2000) cu init lent; altfel ISO 9141-2 (doar la 0x33).
  if (kwp)
    _fr = addr == OBD_ADDR ? KF_ISO_FUNC : KF_ISO;
  else
    _fr = KF_ISO9141;
  return true;
}

int KLine::sendFrame(const uint8_t* d, int n) {
  uint8_t* f = _tf;
  int k = 0;
  if (n <= 0 || n > 255) return TR_OVERFLOW;
  if (_fr == KF_ISO9141) {
    if (n > 7) return TR_OVERFLOW;
    f[k++] = 0x68;
    f[k++] = 0x6A;
    f[k++] = TESTER;
  } else {
    uint8_t fmt = _noAddr ? 0x00 : (_fr == KF_ISO_FUNC ? 0xC0 : 0x80);
    bool lenInFmt = n <= 63 && !_lenByte;
    f[k++] = (uint8_t)(fmt | (lenInFmt ? n : 0));
    if (!_noAddr) {
      f[k++] = _target;
      f[k++] = TESTER;
    }
    if (!lenInFmt) f[k++] = (uint8_t)n;
  }
  memcpy(f + k, d, (size_t)n);
  k += n;
  f[k] = sumAdd(f, k);
  k++;

  _l.clearInput();
  if (_p4 == 0) {
    _l.write(f, (size_t)k);
  } else {
    for (int i = 0; i < k; i++) {
      _l.write(f + i, 1);
      _l.flush();
      if (i + 1 < k) _c.delayMs(_p4);
    }
  }
  int e = 0;
  if (_echoOn) {
    // L9637D: tot ce trimitem apare si pe RX. Ecoul trebuie sa fie identic (altfel coliziune/cablaj).
    for (int i = 0; i < k; i++) {
      int b = _l.read(ECHO_TIMEOUT);
      if (b < 0 || (uint8_t)b != f[i]) {
        e = TR_ECHO;
        break;
      }
    }
  } else {
    _l.flush();
  }
  _lastTx = _c.ms();
  if (e) {
    _c.delayMs(20);
    _l.clearInput();
  }
  return e;
}

void KLine::drain() {
  for (int i = 0; i < 300; i++)
    if (_l.read(P1_MAX) < 0) break;
}

int KLine::recvFrame(uint8_t* pl, int max, uint32_t firstTimeout) {
  uint8_t* f = _rf;
  int b = _l.read(firstTimeout);
  if (b < 0) return TR_TIMEOUT;
  f[0] = (uint8_t)b;
  int k = 1;

  if (_fr == KF_ISO9141) {
    // Fara camp de lungime: cadrul se termina la o pauza > P1max.
    while (k < (int)sizeof _rf) {
      int x = _l.read(GAP_9141);
      if (x < 0) break;
      f[k++] = (uint8_t)x;
    }
    if (k < 5) return TR_FORMAT;
    if (sumAdd(f, k - 1) != f[k - 1]) return TR_CHECKSUM;
    if (f[2] == TESTER) return TR_FORMAT;  // propriul cadru (ecou neconsumat)
    int n = k - 4;
    if (n > max) return TR_OVERFLOW;
    _ecu = f[2];
    memcpy(pl, f + 3, (size_t)n);
    return n;
  }

  uint8_t fmt = f[0];
  int L = fmt & 0x3F;
  bool addr = (fmt & 0xC0) != 0;
  int hdr = 1 + (addr ? 2 : 0) + (L == 0 ? 1 : 0);
  for (; k < hdr; k++) {
    int x = _l.read(P1_MAX);
    if (x < 0) return TR_FORMAT;
    f[k] = (uint8_t)x;
  }
  int len = L ? L : f[hdr - 1];
  int total = hdr + len + 1;
  if (total > (int)sizeof _rf) {
    drain();
    return TR_OVERFLOW;
  }
  for (; k < total; k++) {
    int x = _l.read(P1_MAX);
    if (x < 0) return TR_FORMAT;
    f[k] = (uint8_t)x;
  }
  if (sumAdd(f, total - 1) != f[total - 1]) {
    drain();
    return TR_CHECKSUM;
  }
  if (addr) {
    if (f[1] != TESTER) return TR_FORMAT;  // nu e pentru noi (sau propriul cadru, cu ecoul oprit)
    _ecu = f[2];
  }
  if (len > max) return TR_OVERFLOW;
  memcpy(pl, f + hdr, (size_t)len);
  return len;
}

int KLine::transact(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t timeoutMs, PayloadCb cb,
                    void* ctx) {
  waitP3();
  int e = sendFrame(req, n);
  if (e < 0) {
    _lastRx = _c.ms();
    return e;
  }
  _txDone = _c.ms();
  uint32_t start = _c.ms();
  uint32_t limit = timeoutMs;
  int frames = 0;
  int lastErr = TR_TIMEOUT;
  for (;;) {
    uint32_t wait;
    if (frames > 0) {
      wait = MULTI_GAP;
    } else {
      uint32_t el = _c.ms() - start;
      if (el >= limit) break;
      wait = limit - el;
    }
    int r = recvFrame(rsp, max, wait);
    if (r == TR_TIMEOUT) break;
    _lastRx = _c.ms();
    if (r < 0) {
      lastErr = r;
      if (r == TR_FORMAT || frames > 0) continue;
      return r;  // checksum / overflow: cererea se repeta din exec()
    }
    if (r >= 3 && rsp[0] == 0x7F && rsp[1] == req[0] && rsp[2] == 0x78) {
      // responsePending: ECU cere timp suplimentar (ex. stergere erori)
      start = _c.ms();
      limit = PENDING_TIMEOUT;
      continue;
    }
    bool pos = r >= 1 && rsp[0] == (uint8_t)(req[0] + 0x40);
    bool neg = r >= 2 && rsp[0] == 0x7F && rsp[1] == req[0];
    if (!pos && !neg) continue;  // cadru strain
    if (!cb) return r;
    cb(ctx, rsp, r);
    frames++;
    if (neg) break;
  }
  _lastRx = _c.ms();
  return frames > 0 ? frames : lastErr;
}

void KLine::noteResult(int r) {
  if (r > 0) {
    _fails = 0;
    return;
  }
  if (r == TR_TIMEOUT || r == TR_ECHO || r == TR_CHECKSUM || r == TR_FORMAT || r == TR_NOLINK) {
    if (++_fails >= FAILS_TO_DROP) {
      _connected = false;
      _active = false;
      _l.end();
      _log->log('w', "Legatura pe linia K s-a pierdut (prea multe erori la rand)");
    }
  }
}

// Sesiunea KWP2000 expira dupa P3max = 5 s fara trafic: o refacem (acelasi profil, fara cautare).
bool KLine::reinit() {
  _fr = _target == OBD_ADDR ? KF_ISO_FUNC : KF_ISO;
  _noAddr = false;
  _lenByte = false;
  uint8_t kb1 = _kb1, kb2 = _kb2;
  bool ok = _p->init == KI_FAST ? fastInit() : slowInit();
  if (!ok) {
    _kb1 = kb1;
    _kb2 = kb2;
    return false;
  }
  applyKeyBytes();
  _active = true;
  return true;
}

int KLine::exec(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t timeoutMs, PayloadCb cb, void* ctx) {
  if (!_connected) return TR_NOLINK;
  bool fresh = false;
  if (!_active || _c.ms() - lastActivity() > 4500) {
    if (!reinit()) {
      noteResult(TR_NOLINK);
      return TR_NOLINK;
    }
    fresh = true;
  }
  int r = transact(req, n, rsp, max, timeoutMs, cb, ctx);
  // busyRepeatRequest / routineNotComplete
  for (int i = 0; i < 3 && !cb && r >= 3 && rsp[0] == 0x7F && rsp[1] == req[0] && (rsp[2] == 0x21 || rsp[2] == 0x23);
       i++) {
    _c.delayMs(60);
    r = transact(req, n, rsp, max, timeoutMs, cb, ctx);
  }
  if (r == TR_CHECKSUM || r == TR_ECHO || r == TR_FORMAT || r == TR_OVERFLOW) {
    _c.delayMs(30);
    r = transact(req, n, rsp, max, timeoutMs, cb, ctx);
  }
  if (r == TR_TIMEOUT && !fresh && _fails + 1 >= 2) {
    // doua timeout-uri la rand: sesiunea a expirat probabil in ECU -> o refacem si repetam o data
    if (reinit()) r = transact(req, n, rsp, max, timeoutMs, cb, ctx);
  }
  noteResult(r);
  return r;
}

int KLine::request(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t timeoutMs) {
  return exec(req, n, rsp, max, timeoutMs, nullptr, nullptr);
}

int KLine::requestMulti(const uint8_t* req, int n, PayloadCb cb, void* ctx, uint32_t timeoutMs) {
  return exec(req, n, _rx, sizeof _rx, timeoutMs, cb, ctx);
}

void KLine::idle() {
  if (!_connected) return;
  uint32_t quiet = _c.ms() - lastActivity();
  if (quiet < 2000) return;
  if (!_active || quiet > 4500) {
    // Sesiunea s-a inchis sau a expirat in ECU (P3max = 5 s fara trafic, ex. dupa o captura de tensiune
    // VCAP): o refacem cu aceeasi varianta de protocol, fara cautare.
    if (reinit()) {
      _idleFails = 0;
      return;
    }
  } else {
    // Keep-alive: sesiunea expira dupa P3max = 5 s fara trafic. Trimitem cererea care a primit raspuns la
    // conectare (TesterPresent, identificare sau OBD 01 00), deci un raspuns lipsa inseamna ECU oprit.
    int r = transact(_aliveQ, _aliveN, _rx, sizeof _rx, 300, nullptr, nullptr);
    if (r > 0) {
      _fails = 0;
      _idleFails = 0;
      return;
    }
    if (r == TR_ECHO) _idleFails = IDLE_FAILS_TO_DROP;
  }
  if (++_idleFails >= IDLE_FAILS_TO_DROP) {
    _connected = false;
    _active = false;
    _l.end();
    _log->log('w', "ECU nu mai raspunde (contact oprit?): legatura inchisa");
  }
}

}  // namespace pmiu
