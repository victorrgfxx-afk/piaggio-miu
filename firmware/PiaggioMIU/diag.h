// Motorul de diagnoza: comenzi text de la aplicatie -> cereri catre ECU -> linii JSON inapoi.
//   - citire ciclica: KWP2000 0x21 (readDataByLocalIdentifier) + OBD mod 01 (daca ECU-ul il are)
//   - erori: citire (KWP2000 0x18 / 0x17 / 0x13, OBD 03 / 07) si stergere (0x14, OBD 04)
//   - identificare (0x1A), scanare identificatori, cereri RAW (doar citire, fara RAW!)
// Firmware-ul trimite octetii exact cum vin de la ECU; scalarea / unitatile se fac in aplicatie
// (profil MIU invatat sau importat), pentru ca Piaggio nu publica harta identificatorilor MIU.
#pragma once
#include "kline.h"
#include "transport.h"
#include "util.h"

namespace pmiu {

class IOut {
 public:
  virtual ~IOut() {}
  virtual void line(const char* s) = 0;
};

struct Config {
  int8_t kForce;   // -1 = automat, altfel indexul profilului K-line
  int8_t kPref;    // ultimul profil reusit (invatat automat)
  uint8_t p4;      // ms intre octetii trimisi (0 = cadru continuu)
  uint8_t p3;      // ms intre raspuns si cererea urmatoare (0 = implicit 55 ms + auto-optimizare)
  uint8_t echo;    // 1 = interfata cu ecou (L9637D)
  uint8_t sess;    // 1 = StartDiagnosticSession (10 81) dupa conectare
  uint8_t adc;     // 1 = trimite permanent tensiunea de pe intrarea analogica (senzor extern)
  uint8_t addr;    // 0 = adresele din profile; altfel adresa ECU fortata (ex. 0x10)
  uint16_t baud;   // 0 = 10400 (standard)
  Config() : kForce(-1), kPref(-1), p4(0), p3(0), echo(1), sess(1), adc(0), addr(0), baud(0) {}
};

class IConfigStore {
 public:
  virtual ~IConfigStore() {}
  virtual void save(const Config& c) = 0;
};

class IAdc {
 public:
  virtual ~IAdc() {}
  virtual int readMv() = 0;
};

// Comenzi pentru simulator (doar in modul demo): SIM eng=1 thr=40 auto=0 fault=1 cold=1
class ISimControl {
 public:
  virtual ~ISimControl() {}
  virtual bool control(const char* key, long value) = 0;
  virtual void describe(Json& j) = 0;  // adauga campurile starii curente
};

struct Links {
  KLine* k;
  IDiagTransport* sim;
  ISimControl* simctl;
  Links() : k(nullptr), sim(nullptr), simctl(nullptr) {}
};

class Diag : public ILog {
 public:
  Diag(IClock& clk, IOut& out, const Links& links, Config& cfg, IConfigStore* store, IAdc* adc);
  void command(const char* line);
  bool service();  // true = a trimis cel putin o cerere catre ECU
  void log(char level, const char* msg) override;
  bool connected() const { return _main && _main->connected(); }
  bool polling() const { return _mode == MD_POLL; }
  bool busy() const { return _mode != MD_IDLE; }
  bool demo() const { return _demo; }
  uint32_t cycles() const { return _cycles; }

  static const int MAX_ITEMS = 48;

 private:
  enum Mode { MD_IDLE, MD_POLL, MD_SCAN, MD_INFO };
  struct Item {
    uint8_t kind;   // 'L' = KWP2000 0x21 (local ID), 'O' = OBD mod 01 (PID)
    uint8_t id;
    uint8_t fast;   // 1 = la fiecare ciclu, 0 = rar (cel mult o data la SLOW_PERIOD)
    uint8_t st;     // 0 netestat, 1 suportat, 2 nesuportat
    uint8_t fails;
    uint32_t last;
  };

  // comenzi
  void cmdHello();
  void cmdConnect(char* a);
  void cmdPoll(char* a);
  void cmdDtc();
  void cmdClear();
  void cmdInfo();
  void cmdRaw(char* a, bool expert);
  void cmdScan(char* a);
  void cmdDemo(char* a);
  void cmdCfg(char* a);
  void cmdSim(char* a);

  // legatura
  bool doConnect(char which, bool quick);
  void disconnectAll();
  bool ensureConn();
  char autoWhich() const { return _demo ? 'S' : 'K'; }
  bool isK() const { return _l.k && _main == _l.k; }
  bool kwp() const { return _main && _main->connected() && !_main->obdOnly(); }
  void startSession();
  void tuneP3();
  void probeObd();
  bool readObdSupport();
  bool obdSupported(uint8_t pid) const;
  int rq(const uint8_t* q, int n, uint32_t to);
  int rqMulti(const uint8_t* q, int n, PayloadCb cb, void* ctx, uint32_t to);
  void enterTask(Mode m, const char* st);
  void leaveTask();

  // citire ciclica
  void pollStep();
  bool itemReady(Item& it);
  void readItem(Item& it);
  void slowStep();
  void adcStep();
  void scanStep();
  void infoStep();
  void finishInfo();

  // erori / identificare
  void readKwpDtc();
  void readObdDtc(uint8_t mode);
  void clearKwp();
  void clearObd();
  void readVin();

  // iesire
  void emitSt(const char* s);
  void emitCfg();
  void emitObdSup();
  void emitStat();
  void emitUnsup(char kind, uint8_t id, const char* why, int nrc);
  void emitErr(const char* ctx, const char* msg);
  void emitSimple(const char* t);
  void emitSim();

  IClock& _c;
  IOut& _o;
  Links _l;
  Config& _cfg;
  IConfigStore* _store;
  IAdc* _adc;

  IDiagTransport* _main;
  bool _demo;
  const char* _stName;
  Mode _mode, _prevMode;

  Item _it[MAX_ITEMS];
  int _n;
  int _fidx, _sidx, _phase;
  bool _adcPoll;

  uint8_t _obdSup[32];
  bool _obdKnown, _obdOk;
  int8_t _dtcM, _clrM;  // metoda KWP2000 care a mers la citire / stergere erori (-1 = necunoscuta)
  int8_t _sessOk;       // -1 netestat, 0 refuzat, 1 acceptat

  uint8_t _scanSvc;     // 0x21 (valori) sau 0x1A (identificare)
  uint16_t _scanCur, _scanTo, _scanFound;
  uint8_t _infoIdx;

  uint32_t _reconT, _statT, _adcT;
  uint32_t _rqT;  // momentul trimiterii ultimei cereri (marcaj de timp pentru esantioane)
  uint32_t _cycles, _cyclesAtStat, _reqs, _errs;

  uint8_t _rsp[300];
  char _jb[2048];
};

}  // namespace pmiu
