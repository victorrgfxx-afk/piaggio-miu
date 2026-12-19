// Piaggio MIU - punte de diagnoza ESP32 pentru ECU Magneti Marelli MIU (G1 / G2 / G3) pe linia K (L9637D).
// Configurare hardware. Placa se alege singura dupa ce selectezi in Arduino IDE (Tools > Board > esp32):
//   - "Arduino Nano ESP32" (ESP32-S3): pinii de mai jos sunt numele de pe placa (D2, D3, A0, A1). Alege
//     Tools > Pin Numbering > "By GPIO number (legacy)": cu esp32 3.2.0, varianta "By Arduino pin" nu se
//     compileaza (nici exemplul Blink), o eroare a acestei versiuni a pachetului esp32.
//   - "ESP32 Dev Module" (ESP32 clasic, DevKit WROOM-32): pinii sunt numere GPIO.
// Modifica aici pinii doar daca ai legat altfel.
#pragma once

#define FW_VERSION "1.2.1"
#define DEVICE_NAME "PiaggioMIU"

#if defined(ARDUINO_NANO_ESP32)
// ================= Arduino Nano ESP32 (ESP32-S3, modul u-blox NORA-W106) =================
#define BOARD_NAME "Arduino Nano ESP32"

// Linia K (L9637D) pe UART1, remapat pe D2 / D3 (GPIO5 / GPIO6, fara rol la pornire).
#ifndef KLINE_RX_PIN
#define KLINE_RX_PIN D2   // <- L9637D pin 1 (RX)
#endif
#ifndef KLINE_TX_PIN
#define KLINE_TX_PIN D3   // -> L9637D pin 4 (TX)
#endif

// Senzor analogic optional (NTC ulei) si tensiunea bateriei: A0 / A1 sunt pe ADC1 (GPIO1 / GPIO2),
// care merge si cu radioul pornit. Max 3,3 V pe pin!
#ifndef ADC_PIN
#define ADC_PIN A0
#endif
#ifndef VBAT_PIN
#define VBAT_PIN A1
#endif

// LED-ul portocaliu de langa mufa USB (D13).
#ifndef STATUS_LED_PIN
#define STATUS_LED_PIN LED_BUILTIN
#endif

#else
// ================= ESP32 clasic (DevKit WROOM-32), "ESP32 Dev Module" =================
#if defined(ARDUINO)
#define BOARD_NAME "ESP32 DevKit"
#else
#define BOARD_NAME "simulator"  // testele pe calculator si demo-ul din browser
#endif

// ---------------- Linia K (L9637D) ----------------
// UART1 remapat pe GPIO16/17.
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
#endif
