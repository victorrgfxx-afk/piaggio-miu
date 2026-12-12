// Simulator MIU: model de scuter (monocilindru 4T cu injectie, strategie alpha-N) + raspunsuri KWP2000.
// Folosit in modul DEMO (fara scuter) si in testele automate.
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
  bool running, closedLoop, cutoff, coldStart, fullLoad;
};

class EcuSim : public ISimControl {
 public:
  explicit EcuSim(IClock& clk);
  void reset();
  // Un singur raspuns (payload: SID+0x40... sau 7F SID NRC). Returneaza lungimea (0 = fara raspuns).
  int handle(const uint8_t* q, int n, uint8_t* r, int max);
  const ScooterState& state() {
    update();
    return _e;
  }
  bool control(const char* key, long value) override;
  void describe(Json& j) override;

  bool manual;    // false = ciclu automat de mers prin oras (60 s)
  bool engineOn;  // comanda manuala
  float thrSet;   // comanda manuala, %
  bool tpsFault;  // defect simulat: senzor clapeta in scurt la +5 V (P0120)

 private:
  void update();
  void step(float dt);
  int lid(uint8_t id, uint8_t* d);
  int ident(uint8_t opt, uint8_t* d, int max);
  void setDtc(uint16_t code, uint8_t st);
  IClock& _c;
  ScooterState _e;
  uint32_t _last;
  bool _init;
  float _cycT;
  uint16_t _dtc[8];
  uint8_t _dst[8];
  int _nd;
  uint16_t _starts;
};

class SimTransport : public IDiagTransport {
 public:
  SimTransport(EcuSim& sim, IClock& clk, uint32_t latencyMs = 30) : _s(sim), _c(clk), _lat(latencyMs), _on(false) {}
  const char* name() const override { return "DEMO (simulator MIU)"; }
  bool connect(ILog& log) override;
  void disconnect() override { _on = false; }
  bool connected() const override { return _on; }
  int request(const uint8_t* req, int reqLen, uint8_t* rsp, int rspMax, uint32_t timeoutMs) override;
  int requestMulti(const uint8_t* req, int reqLen, PayloadCb cb, void* ctx, uint32_t timeoutMs) override;
  void idle() override {}

 private:
  EcuSim& _s;
  IClock& _c;
  uint32_t _lat;
  bool _on;
};

}  // namespace pmiu
