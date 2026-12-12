// Implementari ESP32 (Arduino core 3.x) pentru interfetele din hal.h + BLE (Nordic UART) + NVS.
#pragma once
#ifdef ARDUINO
#include <Arduino.h>
#include <HardwareSerial.h>

#include "config.h"
#include "diag.h"
#include "hal.h"

namespace pmiu {

class EspClock : public IClock {
 public:
  uint32_t ms() override { return millis(); }
  void delayMs(uint32_t m) override {
    if (m) delay(m);
  }
  void delayUs(uint32_t u) override { delayMicroseconds(u); }
};

// Linia K pe un UART hardware. Pentru init (fast / 5 baud) pinul TX devine GPIO.
class UartLink : public IByteLink {
 public:
  UartLink(HardwareSerial& ser, int rxPin, int txPin) : _s(ser), _rx(rxPin), _tx(txPin), _on(false) {}
  void begin(uint32_t baud) override;
  void end() override;
  void setTx(bool high) override { digitalWrite(_tx, high ? HIGH : LOW); }
  int rxLevel() override { return digitalRead(_rx); }
  void write(const uint8_t* d, size_t n) override { _s.write(d, n); }
  void flush() override { _s.flush(); }
  int read(uint32_t timeoutMs) override;
  void clearInput() override {
    if (!_on) return;
    while (_s.available() > 0) _s.read();
  }

 private:
  HardwareSerial& _s;
  int _rx, _tx;
  bool _on;
};

class NvsStore : public IConfigStore {
 public:
  void load(Config& c);
  void save(const Config& c) override;
};

class EspAdc : public IAdc {
 public:
  explicit EspAdc(int pin) : _pin(pin) {}
  int readMv() override;

 private:
  int _pin;
};

// Bluetooth LE: serviciu Nordic UART (NUS). Aplicatia web scrie comenzi pe RX si primeste linii JSON pe TX.
namespace ble {
static const size_t kLineMax = 640;
struct Line {
  char s[kLineMax];
};
void begin(const char* name, QueueHandle_t q);
bool connected();
void send(const char* line);  // adauga '\n' si imparte in bucati de MTU-3
}  // namespace ble

}  // namespace pmiu
#endif  // ARDUINO
