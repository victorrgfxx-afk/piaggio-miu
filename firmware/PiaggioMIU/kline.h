// Linia K (ISO 9141 / ISO 14230 KWP2000) prin transceiverul L9637D, pentru ECU Magneti Marelli MIU (Piaggio).
//
// Protocolul exact al MIU nu e publicat de Piaggio. Ce e documentat public: MIU G1 ("MIU1") si MIU G3
// comunica pe linia K, iar uneltele de service (PADS, JPDiag, IAWDiag, GuzziDiag) le citesc cu un cablu
// KKL obisnuit. De aceea interfata incearca, pe rand, variantele standard ISO 14230 / ISO 9141:
//   - fast init (25 ms LOW + 25 ms HIGH) + StartCommunication la adresele 0x10, 0x11, 0x12 si 0x33 (OBD);
//   - init la 5 baud la aceleasi adrese (KWP2000 daca KB2 = 0x8F, altfel ISO 9141-2 pentru 0x33).
// Varianta gasita se memoreaza (NVS) si se incearca prima la urmatoarea conectare.
// Formatul antetului se alege dupa octetii cheie (ISO 14230-2): cu/fara adrese, lungime in format/separat.
#pragma once
#include "transport.h"

namespace pmiu {

enum KFraming : uint8_t { KF_ISO = 0, KF_ISO_FUNC = 1, KF_ISO9141 = 2 };
enum KInit : uint8_t { KI_FAST = 1, KI_5BAUD = 2 };

struct KProfile {
  const char* name;
  KInit init;
  uint8_t target;  // adresa ECU: 0x10 / 0x11 / 0x12 (fizic) sau 0x33 (OBD functional)
  uint8_t p3ms;    // pauza minima intre raspunsul ECU si cererea urmatoare
};

extern const KProfile K_PROFILES[];
extern const int K_PROFILE_COUNT;
static const uint16_t K_MASK_ALL = 0xFF;
// Conectare la un modul oarecare (CONNECT @xx): profilul 0 (fast init) si 4 (init la 5 baud), ambele cu
// adresa inlocuita de setTarget().
static const uint16_t K_MASK_MODULE = (1u << 0) | (1u << 4);

enum LineTestResult { LT_OK = 0, LT_STUCK_LOW = 1, LT_NO_LOOP = 2 };

// Rezultatul autotestului interfetei (KTEST), fara ECU: se poate face si cu interfata pe banc (12 V
// de la o sursa) sau legata la scuter cu contactul pus.
struct KSelfTest {
  uint8_t idle;   // 1 = linia K sta HIGH in repaus (12 V pe VS + rezistorul de 510 ohm)
  uint8_t loop;   // 1 = TX LOW coboara linia si se vede pe RX (TX -> L9637D -> K -> RX)
  uint8_t rel;    // 1 = linia revine HIGH dupa eliberarea TX
  uint8_t n;      // octeti trimisi la viteza liniei (UART 8N1)
  uint8_t ok;     // octeti intorsi identic (ecoul L9637D)
  int16_t first;  // indexul primului octet gresit sau lipsa (-1 = niciunul)
  uint8_t sent;   // octetul trimis la prima greseala
  int16_t got;    // ce s-a primit in locul lui (-1 = nimic)
};

class KLine : public IDiagTransport {
 public:
  KLine(IByteLink& link, IClock& clk);

  const char* name() const override { return _name; }
  bool connect(ILog& log) override;  // test cablaj + detectie automata a variantei de protocol
  bool connectProfile(int idx, ILog& log);
  void disconnect() override;
  bool connected() const override { return _connected; }
  int request(const uint8_t* req, int reqLen, uint8_t* rsp, int rspMax, uint32_t timeoutMs) override;
  int requestMulti(const uint8_t* req, int reqLen, PayloadCb cb, void* ctx, uint32_t timeoutMs) override;
  void idle() override;
  bool obdOnly() const override { return _connected && _fr != KF_ISO; }
  bool alive() override;
  int probeAddr(uint8_t addr, bool slow, ModuleInfo* out) override;

  int lineTest();
  // Autotestul complet al interfetei (KTEST): nivelul liniei, bucla TX -> RX si ecoul unor octeti la
  // viteza liniei. Inchide sesiunea cu ECU-ul (linia trebuie sa fie libera).
  void selfTest(KSelfTest& t);
  static const uint8_t SELFTEST_N = 16;
  bool checkLine(ILog& log);  // lineTest() + mesaj de depanare; false = cablaj / alimentare L9637D
  int profileIndex() const { return _connected ? _pi : -1; }
  int lastError() const { return _lastErr; }
  void setPreferred(int idx) { _pref = idx; }
  void setForced(int idx) { _forced = idx; }
  void setMask(uint16_t m) { _mask = m; }
  void setP4(uint8_t ms) { _p4cfg = ms; }
  void setP3(uint8_t ms) { _p3cfg = ms; }
  void applyP3(uint8_t ms) { _p3 = ms ? ms : _p->p3ms; }  // aplicat imediat (auto-optimizare)
  uint8_t p3() const { return _p3; }
  uint8_t p4() const { return _p4; }
  void setEcho(bool on) { _echoOn = on; }
  void setBaud(uint32_t b) { _baud = b ? b : 10400; }  // 10400 = standard ISO 9141 / 14230
  void setTarget(uint8_t a) { _tgtOv = a; }            // 0 = adresele din profil
  uint32_t baud() const { return _baud; }
  uint8_t keyByte1() const { return _kb1; }
  uint8_t keyByte2() const { return _kb2; }
  uint8_t ecuAddr() const { return _ecu; }      // adresa sursa din raspunsurile ECU (0 = necunoscuta)
  uint8_t target() const override { return _target; }
  bool headerNoAddr() const { return _noAddr; }  // antet fara adrese (cerut de octetii cheie)
  bool headerLenByte() const { return _lenByte; }
  const char* initName() const;

  static const uint32_t P1_MAX = 40;         // pauza maxima intre octetii unui cadru ECU
  static const uint32_t GAP_9141 = 23;       // sfarsit de cadru ISO 9141 (P1max = 20 ms)
  static const uint32_t ECHO_TIMEOUT = 50;
  static const uint32_t PROBE_TIMEOUT = 500;
  static const uint32_t SCAN_WAIT = 200;     // raspuns la StartCommunication in scanare (P2max = 50 ms, x4)
  static const uint32_t MULTI_GAP = 150;     // asteptare cadre suplimentare (P2max 50 ms + marja)
  static const uint32_t PENDING_TIMEOUT = 5100;  // dupa 7F xx 78 (P2* max 5 s)
  static const uint32_t W5_IDLE = 300;       // linie libera inainte de init
  static const uint8_t FAILS_TO_DROP = 6;
  static const uint8_t IDLE_FAILS_TO_DROP = 3;
  static const uint8_t TESTER = 0xF1;

 private:
  int exec(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t timeoutMs, PayloadCb cb, void* ctx);
  int transact(const uint8_t* req, int n, uint8_t* rsp, int max, uint32_t timeoutMs, PayloadCb cb, void* ctx);
  int sendFrame(const uint8_t* d, int n);
  int recvFrame(uint8_t* payload, int max, uint32_t firstTimeoutMs);
  void drain();
  bool fastInit(uint32_t waitMs = 300);
  bool slowInit();
  void applyKeyBytes();
  bool probe();
  bool reinit();
  void waitP3();
  void idleWait(uint32_t ms);
  uint32_t lastActivity() const;
  void noteResult(int r);

  IByteLink& _l;
  IClock& _c;
  const KProfile* _p;
  int _pi, _pref, _forced;
  uint16_t _mask;
  bool _connected, _active, _echoOn, _noAddr, _lenByte;
  bool _initDone;  // init-ul ultimei variante incercate a reusit (ECU a raspuns), indiferent de cereri
  bool _answered;  // la ultimul init a raspuns ceva (si un refuz 7F 81 / octeti cheie neasteptati)
  uint8_t _initNrc;  // NRC-ul unui refuz al StartCommunication (0 = fara)
  KFraming _fr;
  uint8_t _target, _ecu, _tgtOv;
  uint32_t _baud;
  const uint8_t* _aliveQ;  // cererea care a primit raspuns la conectare (folosita si ca keep-alive)
  int _aliveN;
  uint8_t _idleFails;
  uint8_t _p3, _p3cfg, _p4, _p4cfg;
  uint32_t _lastRx, _lastTx;
  uint8_t _fails;
  uint8_t _kb1, _kb2;
  int _lastErr;
  ILog* _log;
  char _name[64];
  uint8_t _tf[272];  // cadru trimis
  uint8_t _rf[272];  // cadru primit (brut)
  uint8_t _rx[264];  // payload intern
};

}  // namespace pmiu
