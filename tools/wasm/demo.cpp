// Modul DEMO al aplicatiei Piaggio MIU: exact nucleul firmware-ului (Diag + simulatorul MIU), compilat
// in WebAssembly. Aplicatia vorbeste cu el prin aceleasi comenzi text si primeste aceleasi linii JSON
// ca de la ESP32. Timpul: ceas virtual (asteptarile din simulator il avanseaza; JS ritmeaza apelurile).
#include "diag.h"
#include "ecusim.h"

#include <math.h>

using namespace pmiu;

#define WASM_EXPORT(n) extern "C" __attribute__((export_name(#n)))

extern "C" __attribute__((import_module("env"), import_name("now_ms"))) double js_now_ms();
extern "C" void __wasm_call_ctors();

inline void* operator new(unsigned long, void* p) noexcept { return p; }

namespace {

class WClock : public IClock {
 public:
  double virt = 0;
  uint32_t ms() override {
    double r = js_now_ms();
    if (r > virt) virt = r;
    return (uint32_t)(uint64_t)virt;
  }
  void delayMs(uint32_t d) override {
    ms();
    virt += d;
  }
  void delayUs(uint32_t d) override {
    ms();
    virt += d / 1000.0;
  }
};

class BufOut : public IOut {
 public:
  void line(const char* s) override {
    size_t n = strlen(s);
    if (len + n + 1 >= sizeof buf) {
      dropped++;
      return;
    }
    memcpy(buf + len, s, n);
    len += n;
    buf[len++] = '\n';
  }
  char buf[65536];
  size_t len = 0;
  unsigned dropped = 0;
};

// Senzor extern de temperatura ulei simulat, cablat ca in documentatie: termistor NTC 10 kOhm (B 3950)
// spre masa, rezistenta 2,2 kOhm spre 3,3 V, punctul median pe GPIO34. Uleiul e cu ~3 grade sub motor.
class SimAdc : public IAdc {
 public:
  explicit SimAdc(EcuSim& s) : _s(s) {}
  int readMv() override {
    const ScooterState& e = _s.state();
    float oil = e.eng - 3.0f;
    if (oil < e.amb) oil = e.amb;
    float tk = oil + 273.15f;
    float r = 10000.0f * expf(3950.0f * (1.0f / tk - 1.0f / 298.15f));
    float mv = 3300.0f * r / (r + 2200.0f);
    if (mv < 50.0f) mv = 50.0f;
    if (mv > 3250.0f) mv = 3250.0f;
    return (int)(mv + 0.5f);
  }

 private:
  EcuSim& _s;
};

// Tensiunea bateriei simulata, cablata ca in documentatie: divizor 100 kOhm / 10 kOhm (raport 11) pe GPIO35.
class SimVbat : public IAdc {
 public:
  explicit SimVbat(EcuSim& s) : _s(s) {}
  int readMv() override { return (int)(_s.state().batt * 1000.0f / 11.0f + 0.5f); }

 private:
  EcuSim& _s;
};

alignas(16) unsigned char s_clk[sizeof(WClock)];
alignas(16) unsigned char s_out[sizeof(BufOut)];
alignas(16) unsigned char s_sim[sizeof(EcuSim)];
alignas(16) unsigned char s_simT[sizeof(SimTransport)];
alignas(16) unsigned char s_adc[sizeof(SimAdc)];
alignas(16) unsigned char s_vbat[sizeof(SimVbat)];
alignas(16) unsigned char s_cfg[sizeof(Config)];
alignas(16) unsigned char s_diag[sizeof(Diag)];

WClock* g_clk = nullptr;
BufOut* g_out = nullptr;
EcuSim* g_sim = nullptr;
Diag* g_diag = nullptr;
char g_in[1024];

}  // namespace

WASM_EXPORT(pd_init) int pd_init() {
  if (g_diag) return 1;
  __wasm_call_ctors();
  g_clk = new (s_clk) WClock();
  g_out = new (s_out) BufOut();
  g_sim = new (s_sim) EcuSim(*g_clk);
  SimTransport* t = new (s_simT) SimTransport(*g_sim, *g_clk, 30);
  SimAdc* adc = new (s_adc) SimAdc(*g_sim);
  SimVbat* vb = new (s_vbat) SimVbat(*g_sim);
  Config* cfg = new (s_cfg) Config();
  cfg->adc = 1;    // in demo "senzorul extern de ulei" e mereu montat
  cfg->vbat = 1;   // si divizorul pentru tensiunea bateriei (GPIO35)
  Links l;
  l.sim = t;
  l.simctl = g_sim;
  g_diag = new (s_diag) Diag(*g_clk, *g_out, l, *cfg, nullptr, adc);
  g_diag->setVbat(vb);
  return 1;
}

WASM_EXPORT(pd_inbuf) char* pd_inbuf() { return g_in; }
WASM_EXPORT(pd_inbuf_size) int pd_inbuf_size() { return (int)sizeof g_in; }

WASM_EXPORT(pd_command) void pd_command(int len) {
  if (len < 0) len = 0;
  if (len >= (int)sizeof g_in) len = (int)sizeof g_in - 1;
  g_in[len] = 0;
  g_diag->command(g_in);
}

WASM_EXPORT(pd_service) int pd_service() { return g_diag->service() ? 1 : 0; }
WASM_EXPORT(pd_out_ptr) const char* pd_out_ptr() { return g_out->buf; }
WASM_EXPORT(pd_out_len) int pd_out_len() { return (int)g_out->len; }
WASM_EXPORT(pd_out_clear) void pd_out_clear() { g_out->len = 0; }
WASM_EXPORT(pd_dropped) int pd_dropped() { return (int)g_out->dropped; }
WASM_EXPORT(pd_polling) int pd_polling() { return g_diag->polling() ? 1 : 0; }
WASM_EXPORT(pd_busy) int pd_busy() { return g_diag->busy() ? 1 : 0; }
WASM_EXPORT(pd_connected) int pd_connected() { return g_diag->connected() ? 1 : 0; }
// Cu cat a luat-o inainte ceasul virtual fata de timpul real (ms): JS asteapta atat.
WASM_EXPORT(pd_ahead) double pd_ahead() { return g_clk->virt - js_now_ms(); }
