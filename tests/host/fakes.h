// Simulatoare pentru testarea pe PC a logicii de protocol MIU (fara ESP32 si fara scuter).
// FakeKLine imita la nivel de octet: transceiverul L9637D (ecou), UART-ul (baud), temporizarile
// ISO 14230 (fast init, init 5 baud, P2/P3/P4, expirarea sesiunii) si un ECU MIU cu diverse
// "personalitati" (adresa, octeti cheie / format antet, servicii acceptate, ECU care ignora cererile
// nesuportate, OBD prezent sau nu). Logica de aplicatie a ECU-ului = simulatorul MIU din firmware.
#pragma once
#include <stdint.h>
#include <string.h>

#include <algorithm>
#include <deque>
#include <string>
#include <vector>

#include "diag.h"
#include "ecusim.h"
#include "hal.h"

namespace fake {

using namespace pmiu;

struct Clock : public IClock {
  uint64_t us = 5000000;  // pornim de la 5 s
  uint32_t ms() override { return (uint32_t)(us / 1000); }
  void delayMs(uint32_t m) override { us += (uint64_t)m * 1000; }
  void delayUs(uint32_t u) override { us += u; }
};

struct Persona {
  bool powered = true;            // contact pus (ECU alimentat)
  uint8_t addr = 0x10;            // adresa fizica a ECU-ului
  bool fastPhys = true;           // raspunde la fast init cu adresa fizica
  bool fastFunc = false;          // raspunde la fast init functional (0x33, doar OBD)
  bool slowInit = false;          // raspunde la init 5 baud la slowAddr
  uint8_t slowAddr = 0x10;
  uint8_t kb1 = 0xEF, kb2 = 0x8F; // octetii cheie (KB1 decide formatul antetului)
  uint32_t baud = 10400;
  uint32_t minGapUs = 0;          // P4 minim cerut intre octetii testerului
  uint32_t minP3Us = 0;           // ignora cererile venite prea repede dupa raspunsul sau
  bool noTesterPresent = false;   // nu raspunde la 3E
  bool ignoreUnsupported = false; // cereri nesuportate: tacere in loc de raspuns negativ
  bool obd = false;               // raspunde si la serviciile OBD (01, 03, 04, 07)
  bool requireSession = false;    // 0x21 / erori refuzate (7F xx 80) pana la 10 81
  uint8_t dtcSvc = 0x18;          // serviciul de citire erori acceptat: 0x18 / 0x17 / 0x13
  bool pendingOnClear = false;    // 7F 14 78 inainte de raspunsul la stergere
  bool refuseClearRunning = false;  // 7F 14 22 cat timp motorul merge
  uint8_t startNrc = 0;           // != 0: refuza StartCommunication (7F 81 nrc), fara sesiune
};

class FakeKLine : public IByteLink {
 public:
  FakeKLine(Clock& c, EcuSim& s) : _c(c), _s(s) {}

  Persona p;
  // Al doilea modul pe aceeasi linie K (ex. ABS la 0x28): doar fast init, octeti cheie proprii, cererile
  // merg la EcuSim::handleAbs. Pe linia K e o singura sesiune odata (cu motorul SAU cu modulul).
  bool absModule = false;
  uint8_t absAddr = 0x28;
  uint8_t absKb1 = 0xE9, absKb2 = 0x8F;
  int absStarts = 0;
  bool echo = true, stuckLow = false, noLoop = false;
  bool garbleEcho = false;  // ecou cu un bit pierdut la fiecare al 3-lea octet (zgomot / masa proasta)
  int corruptNext = 0, busyNext = 0;
  int validFrames = 0, ignoredFrames = 0, startComms = 0, stopComms = 0, slowInits = 0;
  std::vector<std::vector<uint8_t>> requests;  // cererile primite de ECU (payload)

  void begin(uint32_t baud) override {
    _on = true;
    _baud = baud;
    dropBefore(_c.us);
    detectInit();
    _tx.clear();
  }
  void end() override {
    _on = false;
    if (_txLevel != 1) mark(1);
    _txLevel = 1;
  }
  void setTx(bool h) override {
    if ((int)h != _txLevel) mark(h ? 1 : 0);
    _txLevel = h ? 1 : 0;
  }
  int rxLevel() override {
    if (stuckLow) return 0;
    if (noLoop) return 1;
    return _txLevel;
  }
  void write(const uint8_t* d, size_t n) override {
    uint64_t t = std::max(_c.us, _txBusy);
    uint64_t bt = byteUs(_baud);
    for (size_t i = 0; i < n; i++) {
      uint64_t end = t + bt;
      if (echo && !noLoop && !stuckLow) push(end, garbleEcho && (++_echoN % 3 == 0) ? (uint8_t)(d[i] ^ 0x08) : d[i]);
      ecuRx(d[i], t, end);
      t = end;
    }
    _txBusy = t;
  }
  void flush() override {
    if (_txBusy > _c.us) _c.us = _txBusy;
  }
  int read(uint32_t timeoutMs) override {
    uint64_t deadline = _c.us + (uint64_t)timeoutMs * 1000;
    if (_on && !_rxq.empty() && _rxq.front().t <= deadline) {
      if (_rxq.front().t > _c.us) _c.us = _rxq.front().t;
      int b = _rxq.front().b;
      _rxq.pop_front();
      return b;
    }
    _c.us = deadline;
    return -1;
  }
  void clearInput() override { dropBefore(_c.us); }

  bool sessionActive() const {
    return p.powered && _sess != 0 && (_c.us < _sessLast || _c.us - _sessLast < 5000000ull);
  }
  int count(uint8_t sid) const {
    int n = 0;
    for (auto& q : requests)
      if (!q.empty() && q[0] == sid) n++;
    return n;
  }

 private:
  struct RB {
    uint64_t t;
    int b;
  };
  static uint64_t byteUs(uint32_t baud) { return (uint64_t)(10 * 1000000ull / baud); }
  void push(uint64_t t, int b) {
    RB x{t, b};
    auto it = std::upper_bound(_rxq.begin(), _rxq.end(), x, [](const RB& a, const RB& b2) { return a.t < b2.t; });
    _rxq.insert(it, x);
  }
  void dropBefore(uint64_t t) {
    while (!_rxq.empty() && _rxq.front().t <= t) _rxq.pop_front();
  }
  void mark(int lv) { _tx.push_back({_c.us, lv}); }
  int levelAt(uint64_t t) const {
    int lv = 1;
    for (auto& e : _tx)
      if (e.t <= t) lv = e.b;
    return lv;
  }

  // --- detectia init-ului (tranzitiile pinului TX cat timp UART-ul a fost oprit)
  void detectInit() {
    if (_tx.size() < 2 || !p.powered) return;
    // fast init: ultimul puls LOW de ~25 ms, urmat de HIGH
    for (int i = (int)_tx.size() - 2; i >= 0; i--) {
      if (_tx[i].b == 0 && _tx[i + 1].b == 1) {
        uint64_t low = _tx[i + 1].t - _tx[i].t;
        if (i + 2 == (int)_tx.size() && low >= 23000 && low <= 27000) {
          _wakeAt = _tx[i + 1].t;
          _sess = 0;
          _absSess = false;
          _diag = false;
          return;
        }
        break;
      }
    }
    // 5 baud: primul front cazator, apoi celule de 200 ms (start + 8 biti LSB primul)
    for (size_t i = 0; i < _tx.size(); i++) {
      if (_tx[i].b != 0) continue;
      uint64_t tf = _tx[i].t;
      if (levelAt(tf + 100000ull) != 0) continue;  // puls scurt (ex. testul de cablaj): nu e bit de start
      if (_c.us < tf + 1790000ull) return;
      uint8_t a = 0;
      for (int bit = 0; bit < 8; bit++)
        if (levelAt(tf + 300000ull + 200000ull * bit)) a |= (uint8_t)(1 << bit);
      if (p.slowInit && a == p.slowAddr) {
        slowInits++;
        _sess = 0;
        _absSess = false;
        _diag = false;
        uint64_t t0 = tf + 2000000ull + 60000ull;  // W1
        uint64_t bt = byteUs(p.baud);
        push(t0 + bt, 0x55);
        push(t0 + bt * 2 + 10000, p.kb1);  // W2
        push(t0 + bt * 3 + 20000, p.kb2);  // W3
        _slowPending = true;
        _slowA = a;
        _ecuBuf.clear();
      }
      return;
    }
  }

  void ecuRx(uint8_t b, uint64_t start, uint64_t end) {
    bool ok = _on && p.powered && _baud == p.baud;
    if (_slowPending) {
      if (ok && b == (uint8_t)~p.kb2) {
        uint64_t t = end + 30000 + byteUs(p.baud);  // W4
        push(t, (uint8_t)~_slowA);
        if (_slowA == 0x33)
          _sess = p.kb2 == 0x8F ? 2 : 3;  // 2 = ISO 14230 functional, 3 = ISO 9141-2
        else
          _sess = 1;
        _sessLast = t;
        _lastEcuTx = t;
      }
      _slowPending = false;
      return;
    }
    if (!_ecuBuf.empty() && start - _lastByteEnd > 30000) _ecuBuf.clear();  // pauza > P4max: cadru nou
    if (!ok) {
      _ecuBuf.clear();
      _lastByteEnd = end;
      return;
    }
    if (!_ecuBuf.empty()) {
      if (start - _lastByteEnd < p.minGapUs) _tooFast = true;
    } else {
      _tooFast = p.minP3Us && start < _lastEcuTx + p.minP3Us;
      _frameStart = start;
    }
    _ecuBuf.push_back(b);
    _lastByteEnd = end;
    tryFrame(end);
  }

  static uint8_t sumAdd(const uint8_t* d, size_t n) {
    uint8_t s = 0;
    for (size_t i = 0; i < n; i++) s = (uint8_t)(s + d[i]);
    return s;
  }

  uint8_t curAddr() const { return _absSess ? absAddr : p.addr; }  // cine e in sesiune acum
  uint8_t curKb1() const { return _absSess ? absKb1 : p.kb1; }
  bool needNoAddr() const { return (curKb1() & 0x0C) == 0x04; }  // HB0 fara HB1
  bool needLenByte() const { return (curKb1() & 0x03) == 0x02; } // AL1 fara AL0

  void tryFrame(uint64_t end) {
    std::vector<uint8_t>& f = _ecuBuf;
    if (_wakeAt && _frameStart > _wakeAt + 100000ull) _wakeAt = 0;
    bool waking = _wakeAt != 0;
    if (!sessionActive() && !waking) {
      f.clear();
      return;
    }
    if (!waking && _sess == 3) {  // ISO 9141-2: fara lungime, cadrul se incheie cu checksum
      if (f.size() < 5) return;
      if (f[0] != 0x68 || f[1] != 0x6A || f[2] != 0xF1) {
        f.clear();
        ignoredFrames++;
        return;
      }
      if (sumAdd(f.data(), f.size() - 1) != f.back()) return;  // poate mai vin octeti
      std::vector<uint8_t> pl(f.begin() + 3, f.end() - 1);
      f.clear();
      if (_tooFast) {
        ignoredFrames++;
        return;
      }
      handle(pl, end);
      return;
    }
    uint8_t fmt = f[0];
    size_t L = fmt & 0x3F;
    bool hasAddr = (fmt & 0xC0) != 0;
    bool func = (fmt & 0xC0) == 0xC0;
    size_t hdr = 1 + (hasAddr ? 2 : 0) + (L == 0 ? 1 : 0);
    if (f.size() < hdr) return;
    size_t len = L ? L : f[hdr - 1];
    size_t total = hdr + len + 1;
    if (f.size() < total) return;
    bool good = sumAdd(f.data(), total - 1) == f[total - 1] && (!hasAddr || f[2] == 0xF1);
    uint8_t tgt = hasAddr ? f[1] : p.addr;
    std::vector<uint8_t> pl(f.begin() + hdr, f.begin() + hdr + len);
    f.clear();
    if (!good || _tooFast) {
      ignoredFrames++;
      return;
    }
    if (waking) {
      uint64_t wake = _wakeAt;
      _wakeAt = 0;
      bool timing = _frameStart >= wake + 15000 && _frameStart <= wake + 60000;
      bool absT = hasAddr && !func && absModule && tgt == absAddr;
      bool target =
          absT || (hasAddr && ((!func && tgt == p.addr && p.fastPhys) || (func && tgt == 0x33 && p.fastFunc)));
      if (!timing || !target || pl.size() != 1 || pl[0] != 0x81) {
        ignoredFrames++;
        return;
      }
      if (!absT && !func && p.startNrc) {  // modul prezent, dar refuza sesiunea
        std::vector<uint8_t> nr = {0x7F, 0x81, p.startNrc};
        send(nr, end + 30000, true);
        return;
      }
      if (absT)
        absStarts++;
      else
        startComms++;
      _absSess = absT;
      _sess = func ? 2 : 1;
      _sessLast = end;
      std::vector<uint8_t> r = {0xC1, absT ? absKb1 : p.kb1, absT ? absKb2 : p.kb2};
      send(r, end + 30000, true);
      return;
    }
    if (_sess == 1) {  // KWP2000 fizic: formatul antetului e cel anuntat prin KB1
      if (needNoAddr() == hasAddr || needLenByte() != (L == 0) || func || tgt != curAddr()) {
        ignoredFrames++;
        return;
      }
    } else if (_sess == 2) {
      if (!func || tgt != 0x33) {
        ignoredFrames++;
        return;
      }
    }
    handle(pl, end);
  }

  void send(const std::vector<uint8_t>& pl, uint64_t at, bool forceAddr = false) {
    std::vector<uint8_t> f;
    if (_sess == 3) {
      f = {0x48, 0x6B, p.addr};
    } else {
      bool noAddr = !forceAddr && _sess == 1 && needNoAddr();
      bool lenByte = pl.size() > 63 || (!forceAddr && _sess == 1 && needLenByte());
      uint8_t fmt = (uint8_t)((noAddr ? 0x00 : 0x80) | (lenByte ? 0 : pl.size()));
      f.push_back(fmt);
      if (!noAddr) {
        f.push_back(0xF1);
        f.push_back(_sess == 1 ? curAddr() : p.addr);
      }
      if (lenByte) f.push_back((uint8_t)pl.size());
    }
    f.insert(f.end(), pl.begin(), pl.end());
    f.push_back(sumAdd(f.data(), f.size()));
    if (corruptNext > 0) {
      corruptNext--;
      f.back() ^= 0x5A;
    }
    uint64_t bt = byteUs(p.baud);
    uint64_t t = at;
    for (uint8_t b : f) {
      t += bt;
      push(t, b);
      t += 1000;  // P1 ~1 ms intre octetii ECU-ului
    }
    _lastEcuTx = t;
    if (_sess) _sessLast = t;
  }

  // Serviciile OBD (SAE J1979) pentru un ECU care le are; valorile vin din simulator.
  void obdHandle(const std::vector<uint8_t>& q, uint64_t at) {
    uint8_t sid = q[0];
    const ScooterState& e = _s.state();
    if (sid == 0x01 && q.size() == 2) {
      uint8_t pid = q[1];
      std::vector<uint8_t> r = {0x41, pid};
      uint32_t v;
      switch (pid) {
        case 0x00: r.insert(r.end(), {0x08, 0x1A, 0x80, 0x00}); break;  // PID 05 0C 0D 0F 11
        case 0x05: r.push_back((uint8_t)(e.eng + 40.5f)); break;
        case 0x0C:
          v = (uint32_t)(e.rpm * 4.0f + 0.5f);
          r.push_back((uint8_t)(v >> 8));
          r.push_back((uint8_t)v);
          break;
        case 0x0D: r.push_back((uint8_t)(e.speed + 0.5f)); break;
        case 0x0F: r.push_back((uint8_t)(e.air + 40.5f)); break;
        case 0x11: r.push_back((uint8_t)(e.thr * 2.55f + 0.5f)); break;
        default: send({0x7F, 0x01, 0x12}, at); return;
      }
      send(r, at);
      return;
    }
    if (sid == 0x03 || sid == 0x07) {
      uint8_t r[300];
      uint8_t q18[4] = {0x18, 0x00, 0xFF, 0x00};
      int n = _s.handle(q18, 4, r, sizeof r);
      std::vector<uint16_t> codes;
      if (sid == 0x03 && n >= 2 && r[0] == 0x58)
        for (int i = 0; i < r[1]; i++) codes.push_back((uint16_t)((r[2 + 3 * i] << 8) | r[3 + 3 * i]));
      size_t k = 0;
      do {  // stil K-line: 3 coduri pe cadru, completate cu 00 00
        std::vector<uint8_t> fr = {(uint8_t)(sid + 0x40)};
        for (int j = 0; j < 3; j++, k++) {
          uint16_t c = k < codes.size() ? codes[k] : 0;
          fr.push_back((uint8_t)(c >> 8));
          fr.push_back((uint8_t)c);
        }
        send(fr, at);
        at = _lastEcuTx + 30000;
      } while (k < codes.size());
      return;
    }
    if (sid == 0x04) {
      uint8_t r[64];
      uint8_t q14[3] = {0x14, 0xFF, 0x00};
      _s.handle(q14, 3, r, (int)sizeof r);
      send({0x44}, at);
      return;
    }
    send({0x7F, sid, 0x12}, at);
  }

  void handle(const std::vector<uint8_t>& q, uint64_t end) {
    validFrames++;
    requests.push_back(q);
    if (_sess) _sessLast = end;
    uint64_t at = end + 25000;  // P2
    if (q.empty()) return;
    uint8_t sid = q[0];
    bool obdSvc = sid >= 0x01 && sid <= 0x0A;
    if (sid == 0x82 && _sess) {
      stopComms++;
      send({0xC2}, at);
      _sess = 0;
      _diag = false;
      return;
    }
    if (busyNext > 0) {
      busyNext--;
      send({0x7F, sid, 0x21}, at);
      return;
    }
    if (_absSess) {  // modulul ABS: raspunsurile vin din simulatorul lui
      uint8_t r[300];
      int n = _s.handleAbs(q.data(), (int)q.size(), r, sizeof r);
      if (n > 0) send(std::vector<uint8_t>(r, r + n), at);
      return;
    }
    if (sid == 0x3E && p.noTesterPresent) return;
    if (_sess != 1 && !obdSvc && sid != 0x3E) {  // sesiune OBD: doar serviciile OBD
      if (!p.ignoreUnsupported) send({0x7F, sid, 0x11}, at);
      return;
    }
    if (obdSvc) {
      if (p.obd)
        obdHandle(q, at);
      else if (!p.ignoreUnsupported)
        send({0x7F, sid, 0x11}, at);
      return;
    }
    if (sid == 0x10 && q.size() == 2 && q[1] == 0x81) _diag = true;
    bool needs = sid == 0x21 || sid == 0x18 || sid == 0x17 || sid == 0x13 || sid == 0x14;
    if (p.requireSession && !_diag && needs) {
      send({0x7F, sid, 0x80}, at);
      return;
    }
    uint8_t r[300];
    int n;
    if (sid == 0x18 || sid == 0x17 || sid == 0x13) {
      if (sid != p.dtcSvc) {
        if (!p.ignoreUnsupported) send({0x7F, sid, 0x11}, at);
        return;
      }
      uint8_t q18[4] = {0x18, 0x00, 0xFF, 0x00};
      n = _s.handle(q18, 4, r, sizeof r);
      if (sid == 0x17) {
        r[0] = 0x57;
      } else if (sid == 0x13) {  // fara octetii de stare
        int cnt = r[1];
        for (int i = 0; i < cnt; i++) {
          r[2 + 2 * i] = r[2 + 3 * i];
          r[3 + 2 * i] = r[3 + 3 * i];
        }
        r[0] = 0x53;
        n = 2 + 2 * cnt;
      }
    } else {
      if (sid == 0x14) {
        if (p.refuseClearRunning && _s.state().running) {
          send({0x7F, 0x14, 0x22}, at);
          return;
        }
        if (p.pendingOnClear) {
          send({0x7F, 0x14, 0x78}, at);
          at = _lastEcuTx + 400000;
        }
      }
      n = _s.handle(q.data(), (int)q.size(), r, sizeof r);
    }
    if (n <= 0) return;
    if (p.ignoreUnsupported && r[0] == 0x7F && (r[2] == 0x11 || r[2] == 0x12 || r[2] == 0x31)) return;
    send(std::vector<uint8_t>(r, r + n), at);
  }

  Clock& _c;
  EcuSim& _s;
  bool _on = false;
  uint32_t _baud = 10400;
  int _txLevel = 1;
  uint64_t _txBusy = 0;
  std::deque<RB> _rxq;
  std::vector<RB> _tx;
  std::vector<uint8_t> _ecuBuf;
  uint64_t _lastByteEnd = 0, _frameStart = 0, _lastEcuTx = 0;
  uint32_t _echoN = 0;
  bool _tooFast = false;
  uint64_t _wakeAt = 0;
  bool _slowPending = false;
  bool _absSess = false;
  uint8_t _slowA = 0;
  int _sess = 0;  // 0 nimic, 1 KWP2000 fizic, 2 ISO 14230 functional (OBD), 3 ISO 9141-2
  bool _diag = false;
  uint64_t _sessLast = 0;
};

struct CaptureOut : public IOut {
  std::vector<std::string> lines;
  bool echo = false;
  void line(const char* s) override {
    lines.push_back(s);
    if (echo) printf("    > %s\n", s);
  }
  int count(const char* needle) const {
    int n = 0;
    for (auto& l : lines)
      if (l.find(needle) != std::string::npos) n++;
    return n;
  }
  int countFrom(size_t from, const char* needle) const {
    int n = 0;
    for (size_t i = from; i < lines.size(); i++)
      if (lines[i].find(needle) != std::string::npos) n++;
    return n;
  }
  std::string last(const char* needle) const {
    for (auto it = lines.rbegin(); it != lines.rend(); ++it)
      if (it->find(needle) != std::string::npos) return *it;
    return "";
  }
  void clear() { lines.clear(); }
};

struct PrintLog : public ILog {
  bool quiet = true;
  std::vector<std::string> msgs;
  void log(char l, const char* m) override {
    msgs.push_back(std::string(1, l) + ":" + m);
    if (!quiet) printf("    [%c] %s\n", l, m);
  }
  int count(const char* needle) const {
    int n = 0;
    for (auto& s : msgs)
      if (s.find(needle) != std::string::npos) n++;
    return n;
  }
};

struct MemStore : public IConfigStore {
  int saves = 0;
  Config last;
  void save(const Config& c) override {
    saves++;
    last = c;
  }
};

struct FixedAdc : public IAdc {
  int mv = 1234;
  int readMv() override { return mv; }
};

}  // namespace fake
