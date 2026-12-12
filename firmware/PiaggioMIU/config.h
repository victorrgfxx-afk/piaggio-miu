// Piaggio MIU - punte de diagnoza ESP32 pentru ECU Magneti Marelli MIU (G1 / G2 / G3) pe linia K (L9637D).
// Configurare hardware. Modifica aici pinii daca placa ta e diferita.
#pragma once

#define FW_VERSION "1.0.0"
#define DEVICE_NAME "PiaggioMIU"

// ---------------- Linia K (L9637D) ----------------
// ESP32 (WROOM-32 DevKit): UART1 remapat pe GPIO16/17.
// Pe module WROVER (PSRAM) GPIO16/17 sunt ocupate -> foloseste de ex. RX=26, TX=25.
#ifndef KLINE_RX_PIN
#define KLINE_RX_PIN 16   // <- L9637D pin 1 (RX)
#endif
#ifndef KLINE_TX_PIN
#define KLINE_TX_PIN 17   // -> L9637D pin 4 (TX)
#endif

// ---------------- Senzor analogic optional (ex. temperatura reala a uleiului, NTC extern) ----------------
// MIU nu masoara uleiul (are senzor de temperatura motor / lichid). Un NTC in buson / baie de ulei,
// intr-un divizor cu 3.3 V, se citeste aici si se calibreaza in aplicatie (Setari > Senzor extern).
#ifndef ADC_PIN
#define ADC_PIN 34        // ADC1, doar intrare; max 3.3 V!
#endif

// ---------------- LED stare ----------------
#ifndef STATUS_LED_PIN
#define STATUS_LED_PIN 2  // LED-ul de pe majoritatea placilor DevKit (-1 = fara LED)
#endif
