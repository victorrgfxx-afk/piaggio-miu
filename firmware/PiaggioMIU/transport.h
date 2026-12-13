// Interfata comuna pentru transporturile de diagnoza (linia K, simulator).
#pragma once
#include <stdint.h>
#include "hal.h"

namespace pmiu {

enum TxResult : int {
  TR_TIMEOUT = -1,   // ECU nu a raspuns
  TR_CHECKSUM = -2,  // checksum gresit
  TR_ECHO = -3,      // ecou K-line gresit / lipsa (problema de cablaj)
  TR_OVERFLOW = -4,  // raspuns prea lung
  TR_NOLINK = -5,    // legatura neinitializata
  TR_FORMAT = -6,    // cadru invalid
  TR_BUS = -7,       // linia blocata
};

const char* trText(int code);

typedef void (*PayloadCb)(void* ctx, const uint8_t* payload, int len);

// Raspunsul unui modul la sondarea unei adrese (scanarea modulelor de pe linia K).
struct ModuleInfo {
  uint8_t addr;  // adresa sondata
  uint8_t src;   // adresa sursa din raspuns (0 = raspuns fara adrese / init la 5 baud)
  uint8_t kb1, kb2;
  bool kwp;      // KB2 = 0x8F: ISO 14230 (KWP2000); altfel protocol necunoscut (doar prezenta e sigura)
  bool slow;     // gasit cu init la 5 baud (altfel fast init)
  uint8_t nrc;   // StartCommunication refuzat (7F 81 nrc): modul prezent, sesiune refuzata; 0 = fara
};

class IDiagTransport {
 public:
  virtual ~IDiagTransport() {}
  virtual const char* name() const = 0;     // descriere legatura activa
  virtual bool connect(ILog& log) = 0;      // detectie / initializare
  virtual void disconnect() = 0;
  virtual bool connected() const = 0;
  // Sondeaza o adresa fara sa ramana in sesiune: init (fast sau 5 baud), apoi StopCommunication.
  // 1 = a raspuns un modul (out completat), 0 = niciun raspuns, < 0 = TxResult (ex. TR_ECHO = cablaj).
  virtual int probeAddr(uint8_t addr, bool slow, ModuleInfo* out) {
    (void)addr;
    (void)slow;
    (void)out;
    return 0;
  }
  // Modulul la care se conecteaza connect() (doar simulatorul; linia K primeste adresa direct).
  // 0 = calculatorul de motor.
  virtual void setModule(uint8_t addr) { (void)addr; }
  // Adresa ECU-ului din sesiunea curenta (0 = necunoscuta / neconectat).
  virtual uint8_t target() const { return 0; }
  // Trimite cererea (octetii serviciului, fara antet) si intoarce payload-ul raspunsului (SID..).
  // Gestioneaza intern 7F xx 78 (response pending). Rezultat: lungime > 0 sau TxResult < 0.
  virtual int request(const uint8_t* req, int reqLen, uint8_t* rsp, int rspMax, uint32_t timeoutMs) = 0;
  // Ca request(), dar colecteaza toate cadrele de raspuns (ex. OBD mod 03 pe K-line).
  // Intoarce numarul de cadre (>=1) sau TxResult < 0.
  virtual int requestMulti(const uint8_t* req, int reqLen, PayloadCb cb, void* ctx, uint32_t timeoutMs) = 0;
  virtual void idle() = 0;  // keep-alive (TesterPresent) cand nu se cere nimic
  // true = sesiune OBD functionala (adresa 0x33): doar serviciile OBD 01..0A au sens.
  virtual bool obdOnly() const { return false; }
  // Verifica daca ECU-ul mai raspunde (o cerere care a primit deja raspuns). Folosit cand o cerere
  // anume ramane fara raspuns: unele ECU-uri ignora identificatorii nesuportati in loc sa-i refuze.
  virtual bool alive() { return connected(); }
  // Momentul (ms) in care ultima cerere a fost trimisa complet: marcajul de timp al esantionului.
  uint32_t txDoneMs() const { return _txDone; }

 protected:
  uint32_t _txDone = 0;
};

}  // namespace pmiu
