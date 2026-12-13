#ifdef ARDUINO
#include "platform_esp32.h"

#include <NimBLEDevice.h>
#include <Preferences.h>

namespace pmiu {

// ------------------------------------------------------------------ UART / linia K

void UartLink::begin(uint32_t baud) {
  if (_on) _s.end();
  _s.setRxBufferSize(1024);  // trebuie apelat inainte de begin()
  _s.begin(baud, SERIAL_8N1, _rx, _tx);
  _on = true;
}

void UartLink::end() {
  if (_on) {
    _s.end();
    _on = false;
  }
  pinMode(_tx, OUTPUT);
  digitalWrite(_tx, HIGH);  // linie in repaus (recesiv)
  pinMode(_rx, INPUT_PULLUP);
}

int UartLink::read(uint32_t timeoutMs) {
  if (!_on) {
    if (timeoutMs) delay(timeoutMs);
    return -1;
  }
  uint32_t t0 = millis();
  for (;;) {
    if (_s.available() > 0) return _s.read();
    if (millis() - t0 >= timeoutMs) return -1;
    delay(1);
  }
}

// ------------------------------------------------------------------ NVS

void NvsStore::load(Config& c) {
  Preferences p;
  if (!p.begin("pmiu", true)) return;  // prima pornire: valori implicite
  c.kForce = p.getChar("kf", -1);
  c.kPref = p.getChar("kp", -1);
  c.p4 = p.getUChar("p4", 0);
  c.p3 = p.getUChar("p3", 0);
  c.echo = p.getUChar("echo", 1);
  c.sess = p.getUChar("sess", 1);
  c.adc = p.getUChar("adc", 0);
  c.addr = p.getUChar("ta", 0);
  c.vbat = p.getUChar("vb", 0);
  c.baud = p.getUShort("bd", 0);
  p.end();
}

void NvsStore::save(const Config& c) {
  Preferences p;
  if (!p.begin("pmiu", false)) return;
  p.putChar("kf", c.kForce);
  p.putChar("kp", c.kPref);
  p.putUChar("p4", c.p4);
  p.putUChar("p3", c.p3);
  p.putUChar("echo", c.echo);
  p.putUChar("sess", c.sess);
  p.putUChar("adc", c.adc);
  p.putUChar("ta", c.addr);
  p.putUChar("vb", c.vbat);
  p.putUShort("bd", c.baud);
  p.end();
}

int EspAdc::readMv() {
  // media a 8 citiri (ADC-ul ESP32 e zgomotos); analogReadMilliVolts aplica calibrarea din eFuse
  uint32_t s = 0;
  for (int i = 0; i < 8; i++) s += analogReadMilliVolts(_pin);
  return (int)(s / 8);
}

// ------------------------------------------------------------------ BLE (Nordic UART Service)

namespace ble {

static const char* NUS_SVC = "6E400001-B5A3-F393-E0A9-E50E24DCCA9E";
static const char* NUS_RX = "6E400002-B5A3-F393-E0A9-E50E24DCCA9E";  // aplicatie -> ESP32 (write)
static const char* NUS_TX = "6E400003-B5A3-F393-E0A9-E50E24DCCA9E";  // ESP32 -> aplicatie (notify)

static NimBLECharacteristic* g_tx = nullptr;
static QueueHandle_t g_q = nullptr;
static volatile bool g_conn = false;
static volatile uint16_t g_mtu = 23;
static char g_rxLine[kLineMax];
static size_t g_rxLen = 0;

static void feed(const uint8_t* d, size_t n) {
  for (size_t i = 0; i < n; i++) {
    char c = (char)d[i];
    if (c == '\n' || c == '\r') {
      if (g_rxLen && g_q) {
        Line l;
        memcpy(l.s, g_rxLine, g_rxLen);
        l.s[g_rxLen] = 0;
        xQueueSend(g_q, &l, 0);
      }
      g_rxLen = 0;
    } else if (g_rxLen < kLineMax - 1) {
      g_rxLine[g_rxLen++] = c;
    }
  }
}

class ServerCb : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* s, NimBLEConnInfo& info) override {
    g_conn = true;
    g_mtu = 23;
    g_rxLen = 0;
  }
  void onDisconnect(NimBLEServer* s, NimBLEConnInfo& info, int reason) override {
    g_conn = false;
    if (g_q) {  // aplicatia a plecat: oprim citirea ciclica (sesiunea cu ECU ramane, cu keep-alive)
      Line l;
      strcpy(l.s, "STOP");
      xQueueSend(g_q, &l, 0);
    }
    NimBLEDevice::startAdvertising();
  }
  void onMTUChange(uint16_t mtu, NimBLEConnInfo& info) override { g_mtu = mtu; }
};

// Compatibil cu NimBLE-Arduino 2.x (onWrite fara valoare) si cu API-ul nou (onWrite cu valoare).
class RxCb : public NimBLECharacteristicCallbacks {
 public:
  void onWrite(NimBLECharacteristic* c, NimBLEConnInfo& info) {
    NimBLEAttValue v = c->getValue();
    feed(v.data(), v.size());
  }
  uint8_t onWrite(NimBLECharacteristic* c, NimBLEAttValue& v, NimBLEConnInfo& info) {
    feed(v.data(), v.size());
    return 0;
  }
};

static ServerCb g_serverCb;
static RxCb g_rxCb;

void begin(const char* name, QueueHandle_t q) {
  g_q = q;
  NimBLEDevice::init(name);
  NimBLEDevice::setMTU(247);
  NimBLEServer* srv = NimBLEDevice::createServer();
  srv->setCallbacks(&g_serverCb, false);
  srv->advertiseOnDisconnect(true);
  NimBLEService* svc = srv->createService(NUS_SVC);
  NimBLECharacteristic* rx = svc->createCharacteristic(NUS_RX, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  rx->setCallbacks(&g_rxCb);
  g_tx = svc->createCharacteristic(NUS_TX, NIMBLE_PROPERTY::NOTIFY);
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  NimBLEAdvertisementData advData;
  advData.setFlags(0x06);  // LE General Discoverable + BR/EDR nesuportat
  advData.addServiceUUID(NUS_SVC);  // 128 biti: incape alaturi de flag-uri (21 din 31 octeti)
  NimBLEAdvertisementData scanData;
  scanData.setName(name);  // numele merge in raspunsul la scanare
  adv->setAdvertisementData(advData);
  adv->setScanResponseData(scanData);
  adv->enableScanResponse(true);
  adv->start();
}

bool connected() { return g_conn; }

void send(const char* line) {
  if (!g_conn || !g_tx) return;
  size_t n = strlen(line);
  size_t total = n + 1;
  size_t chunk = g_mtu > 23 ? (size_t)g_mtu - 3 : 20;
  if (chunk > 244) chunk = 244;
  uint8_t buf[244];
  size_t pos = 0;
  while (pos < total && g_conn) {
    size_t k = total - pos < chunk ? total - pos : chunk;
    for (size_t i = 0; i < k; i++) buf[i] = (pos + i < n) ? (uint8_t)line[pos + i] : (uint8_t)'\n';
    int tries = 0;
    while (!g_tx->notify(buf, k) && g_conn && tries++ < 25) delay(4);  // buffer BLE plin: asteptam
    pos += k;
  }
}

}  // namespace ble
}  // namespace pmiu
#endif  // ARDUINO
