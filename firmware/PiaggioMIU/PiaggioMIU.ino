// Piaggio MIU - punte de diagnoza ESP32 pentru ECU Magneti Marelli MIU (G1 / G2 / G3) de pe scutere
// si motociclete Piaggio / Vespa / Gilera / Aprilia / Moto Guzzi (generatiile cu linie K, nu MIU G4 pe CAN).
//
// Hardware: ESP32 DevKit (WROOM-32) + L9637D pe linia K. Vezi PIAGGIO-MIU.md si aplicatia (Ajutor).
//   L9637D pin 1 RX  -> GPIO16      pin 5 GND -> GND (masa scuterului)
//   L9637D pin 3 VCC <- 3.3V        pin 6 K   -> linia K din mufa de diagnoza (+ 510R catre pin 7 VS)
//   L9637D pin 4 TX  <- GPIO17      pin 7 VS  <- +12V prin dioda 1N4007 (+100nF la masa)
//   Optional: tensiunea bateriei pe GPIO35 (100k spre +12V, 10k + 100nF spre masa), NTC ulei pe GPIO34.
//
// Biblioteci: placa "esp32" de la Espressif (3.x) si NimBLE-Arduino (2.x).
// Placa in Arduino IDE: "ESP32 Dev Module". Comunicare: Bluetooth LE (aplicatia web) sau USB serial 115200.

#include "config.h"
#include "diag.h"
#include "ecusim.h"
#include "kline.h"
#include "platform_esp32.h"

using namespace pmiu;

static EspClock g_clk;
static UartLink g_uart(Serial1, KLINE_RX_PIN, KLINE_TX_PIN);
static KLine g_kline(g_uart, g_clk);
static EcuSim g_sim(g_clk);
static SimTransport g_simT(g_sim, g_clk, 30);
static NvsStore g_nvs;
static EspAdc g_adc(ADC_PIN);
static EspAdc g_vbat(VBAT_PIN);
static Config g_cfg;
static QueueHandle_t g_cmdq = nullptr;

class Out : public IOut {
 public:
  void line(const char* s) override {
    Serial.println(s);
    ble::send(s);
  }
};
static Out g_out;
static Diag* g_diag = nullptr;

static char g_serLine[ble::kLineMax];
static size_t g_serLen = 0;

static void pollSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (g_serLen) {
        g_serLine[g_serLen] = 0;
        g_diag->command(g_serLine);
      }
      g_serLen = 0;
    } else if (g_serLen < sizeof(g_serLine) - 1) {
      g_serLine[g_serLen++] = c;
    }
  }
}

static void updateLed() {
#if STATUS_LED_PIN >= 0
  static uint32_t lastCycles = 0, t = 0;
  uint32_t now = millis();
  bool on;
  if (g_diag->connected()) {
    on = true;
    if (g_diag->cycles() != lastCycles) {  // clipeste la fiecare ciclu de citire
      lastCycles = g_diag->cycles();
      t = now;
    }
    if (now - t < 40) on = false;
  } else {
    on = (now % 2000) < 60;  // semn de viata
  }
  digitalWrite(STATUS_LED_PIN, on ? HIGH : LOW);
#endif
}

void setup() {
  Serial.setTxBufferSize(4096);
  Serial.begin(115200);
#if STATUS_LED_PIN >= 0
  pinMode(STATUS_LED_PIN, OUTPUT);
#endif
  analogSetPinAttenuation(ADC_PIN, ADC_11db);   // domeniu ~0..3.1 V
  analogSetPinAttenuation(VBAT_PIN, ADC_11db);  // divizor 1:11 -> 12 V ~ 1,1 V pe pin
  g_uart.end();  // TX in repaus (HIGH) cat timp nu comunicam
  g_nvs.load(g_cfg);

  Links links;
  links.k = &g_kline;
  links.sim = &g_simT;
  links.simctl = &g_sim;
  g_diag = new Diag(g_clk, g_out, links, g_cfg, &g_nvs, &g_adc);
  g_diag->setVbat(&g_vbat);

  g_cmdq = xQueueCreate(6, sizeof(ble::Line));
  ble::begin(DEVICE_NAME, g_cmdq);
  Serial.println("{\"t\":\"log\",\"l\":\"i\",\"m\":\"PiaggioMIU " FW_VERSION
                 " pornit. Comenzi: HELLO, KTEST, CONNECT [@xx], POLL ..., DTC, CLEAR, INFO, SCAN, MODSCAN, VCAP\"}");
}

void loop() {
  ble::Line l;
  while (g_cmdq && xQueueReceive(g_cmdq, &l, 0) == pdTRUE) g_diag->command(l.s);
  pollSerial();
  bool worked = g_diag->service();
  updateLed();
  if (!worked) delay(2);  // nimic de facut: lasam procesorul liber (BLE, watchdog)
}
