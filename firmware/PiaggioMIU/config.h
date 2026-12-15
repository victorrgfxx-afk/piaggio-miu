// Piaggio MIU - punte de diagnoza ESP32 pentru ECU Magneti Marelli MIU (G1 / G2 / G3) pe linia K (L9637D).
// Configurare hardware. Modifica aici pinii daca placa ta e diferita.
#pragma once

#define FW_VERSION "1.2.0"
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

// ---------------- Tensiunea bateriei (optional, pentru testul instalatiei electrice) ----------------
// Divizor de pe +12 V al mufei de diagnoza (dupa siguranta, inainte de dioda): 100 kOhm spre +12 V,
// 10 kOhm spre masa (raport 11) si 100 nF in paralel cu cea de 10 kOhm. 12,6 V -> ~1,15 V pe pin;
// 27 V -> ~2,45 V (limita de precizie a ADC-ului la 11 dB). Se activeaza in aplicatie (Setari).
#ifndef VBAT_PIN
#define VBAT_PIN 35       // ADC1, doar intrare; max 3.3 V!
#endif

// ---------------- LED stare ----------------
#ifndef STATUS_LED_PIN
#define STATUS_LED_PIN 2  // LED-ul de pe majoritatea placilor DevKit (-1 = fara LED)
#endif
