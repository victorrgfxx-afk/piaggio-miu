// Abstractii hardware: aceeasi logica de protocol ruleaza pe ESP32, pe PC (teste) si in WebAssembly (demo).
#pragma once
#include <stdint.h>
#include <stddef.h>

namespace pmiu {

class IClock {
 public:
  virtual ~IClock() {}
  virtual uint32_t ms() = 0;
  virtual void delayMs(uint32_t ms) = 0;
  virtual void delayUs(uint32_t us) = 0;
};

// Acces la nivel de octet la linia K (UART + control direct al pinului TX pentru init).
class IByteLink {
 public:
  virtual ~IByteLink() {}
  virtual void begin(uint32_t baud) = 0;     // porneste UART-ul (8N1)
  virtual void end() = 0;                    // opreste UART-ul; TX devine GPIO iesire (HIGH)
  virtual void setTx(bool high) = 0;         // valid doar dupa end()
  virtual int rxLevel() = 0;                 // nivelul GPIO al pinului RX (valid dupa end())
  virtual void write(const uint8_t* d, size_t n) = 0;
  virtual void flush() = 0;                  // asteapta golirea bufferului TX
  virtual int read(uint32_t timeoutMs) = 0;  // -1 la timeout
  virtual void clearInput() = 0;
};

class ILog {
 public:
  virtual ~ILog() {}
  // level: 'i' info, 'w' avertisment, 'e' eroare, 'd' depanare
  virtual void log(char level, const char* msg) = 0;
};

}  // namespace pmiu
