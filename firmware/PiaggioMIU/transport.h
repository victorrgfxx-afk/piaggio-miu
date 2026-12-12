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

class IDiagTransport {
 public:
  virtual ~IDiagTransport() {}
  virtual const char* name() const = 0;     // descriere legatura activa
  virtual bool connect(ILog& log) = 0;      // detectie / initializare
  virtual void disconnect() = 0;
  virtual bool connected() const = 0;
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
