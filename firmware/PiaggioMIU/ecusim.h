// Simulator MIU: model de scuter (monocilindru 4T cu injectie, strategie alpha-N) + raspunsuri KWP2000.
// Folosit in modul DEMO (fara scuter) si in testele automate. Pe langa calculatorul de motor (adresa 0x10)
// simuleaza un modul ABS minimal (0x28: identificare, erori cu coduri C, stergere) si tensiunea bateriei,
// inclusiv caderea de tensiune cat merge demarorul.
// ATENTIE: harta identificatorilor (21 01 / 21 02 / 21 03) si codarea valorilor sunt INVENTATE pentru
// demo. Un MIU real are alta harta (nepublicata de Piaggio): aplicatia o invata cu asistentul
// (Invatare) sau o importa dintr-un profil. Simulatorul nu raspunde la OBD, ca un MIU real.
#pragma once
#include "diag.h"
#include "transport.h"

namespace pmiu {

struct ScooterState {
  float t;              // s de la pornirea simulatorului
  float thr;            // deschidere clapeta, %
  float rpm, rpmIdle;   // turatie si turatia tinta la ralanti
  float eng, air, amb;  // temperatura motor, aer admisie, mediu (grade C)
  float batt;           // V
  float inj;            // timp de injectie, ms
  float adv;            // avans aprindere, grade inainte de PMS
  float lam;            // tensiune sonda lambda, V
  float lamCorr;        // corectie lambda in bucla inchisa, %
  float stepper;        // pozitie motoras pas-cu-pas ralanti
  float speed;          // km/h
  float baro;           // presiune atmosferica, mbar
  float runTime;        // s de functionare (contor ore motor)
  float startT;         // momentul ultimei porniri
  float crankT;         // s de cand merge demarorul
  bool running, cranking, closedLoop, cutoff, coldStart, fullLoad;
};

class EcuSim : public ISimControl {
 public:
  static constexpr uint8_t ENGINE_ADDR = 0x10;
  static constexpr uint8_t ABS_ADDR = 0x28;
  static constexpr float CRANK_S = 0.8f;  // cat invarte demarorul pana porneste motorul

  explicit EcuSim(IClock& clk);
  void reset();
  // Un singur raspuns (payload: SID+0x40... sau 7F SID NRC). Returneaza lungimea (0 = fara raspuns).
  int handle(const uint8_t* q, int n, uint8_t* r, int max);
  int handleAbs(const uint8_t* q, int n, uint8_t* r, int max);  // modulul ABS simulat (0x28)
  const ScooterState& state() {
    update();
    return _e;
  }
  bool control(const char* key, long value) override;
  int lineFault() const override { return ktFault; }
  void describe(Json& j) override;

  bool manual;    // false = ciclu automat de mers prin oras (60 s)
  bool engineOn;  // comanda manuala
  float thrSet;   // comanda manuala, %
  bool tpsFault;  // defect simulat: senzor clapeta in scurt la +5 V (P0120)
  bool absFault;  // defect simulat ABS: senzor de turatie al rotii fata (C1021, prezent)
  int ktFault;    // defect simulat al interfetei pentru KTEST (0 = niciunul, 1..3, vezi ISimControl)

 private:
  void update();
  void step(float dt);
  int lid(uint8_t id, uint8_t* d);
  int ident(uint8_t opt, uint8_t* d, int max);
  void setDtc(uint16_t code, uint8_t st);
  void setAbsDtc(uint16_t code, uint8_t st);
  IClock& _c;
  ScooterState _e;
  uint32_t _last;
  bool _init;
  float _cycT;
  uint16_t _dtc[8];
  uint8_t _dst[8];
  int _nd;
  uint16_t _adtc[4];
  uint8_t _adst[4];
  int _nad;
  uint16_t _starts;
};

class SimTransport : public IDiagTransport {
 public:
  SimTransport(EcuSim& sim, IClock& clk, uint32_t latencyMs = 30)
      : _s(sim), _c(clk), _lat(latencyMs), _on(false), _tgt(EcuSim::ENGINE_ADDR) {}
  const char* name() const override {
    return _tgt == EcuSim::ABS_ADDR ? "DEMO (simulator ABS 0x28)" : "DEMO (simulator MIU)";
  }
  bool connect(ILog& log) override;
  void disconnect() override { _on = false; }
  bool connected() const override { return _on; }
  int request(const uint8_t* req, int reqLen, uint8_t* rsp, int rspMax, uint32_t timeoutMs) override;
  int requestMulti(const uint8_t* req, int reqLen, PayloadCb cb, void* ctx, uint32_t timeoutMs) override;
  void idle() override {}
  int probeAddr(uint8_t addr, bool slow, ModuleInfo* out) override;
  void setModule(uint8_t addr) override { _tgt = addr ? addr : EcuSim::ENGINE_ADDR; }
  uint8_t target() const override { return _on ? _tgt : 0; }

  static constexpr uint32_t PROBE_MS = 120;       // pe adresa (accelerat; pe linia K ~550 ms)
  static constexpr uint32_t PROBE_SLOW_MS = 600;  // idem la 5 baud (pe linia K ~2,8 s)

 private:
  EcuSim& _s;
  IClock& _c;
  uint32_t _lat;
  bool _on;
  uint8_t _tgt;
};

}  // namespace pmiu
