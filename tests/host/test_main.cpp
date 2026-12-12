// Teste automate pentru logica de protocol Piaggio MIU (ruleaza pe PC: make -C tests/host).
#include <stdio.h>
#include <string.h>

#include <string>
#include <vector>

#include "diag.h"
#include "ecusim.h"
#include "fakes.h"
#include "kline.h"
#include "util.h"

using namespace pmiu;
using namespace fake;

static int g_pass = 0, g_fail = 0;
static const char* g_cur = "";
#define CHECK(c)                                                              \
  do {                                                                        \
    if (c) {                                                                  \
      g_pass++;                                                               \
    } else {                                                                  \
      g_fail++;                                                               \
      printf("  FAIL [%s] %s:%d: %s\n", g_cur, __FILE__, __LINE__, #c);       \
    }                                                                         \
  } while (0)

struct TestReg {
  const char* name;
  void (*fn)();
};
static std::vector<TestReg>& reg() {
  static std::vector<TestReg> r;
  return r;
}
struct Adder {
  Adder(const char* n, void (*f)()) { reg().push_back({n, f}); }
};
#define TEST(name)                      \
  static void name();                   \
  static Adder add_##name(#name, name); \
  static void name()

static const size_t npos = std::string::npos;

static std::string field(const std::string& line, const char* key) {
  std::string k = std::string("\"") + key + "\":\"";
  size_t p = line.find(k);
  if (p == npos) return "";
  p += k.size();
  size_t e = line.find('"', p);
  return e == npos ? "" : line.substr(p, e - p);
}

static std::vector<uint8_t> unhex(const std::string& s) {
  std::vector<uint8_t> v;
  for (size_t i = 0; i + 1 < s.size(); i += 2) v.push_back((uint8_t)((hexNibble(s[i]) << 4) | hexNibble(s[i + 1])));
  return v;
}

static std::string hexOf(const char* s) {
  std::string r;
  char b[3];
  for (; *s; s++) {
    snprintf(b, sizeof b, "%02X", (unsigned char)*s);
    r += b;
  }
  return r;
}

static int rpmOf(const std::vector<uint8_t>& d) { return d.size() >= 2 ? (d[0] << 8) | d[1] : -1; }

// Validator JSON minimal (obiecte, tablouri, siruri, numere, true/false/null): fiecare linie trimisa
// aplicatiei trebuie sa fie JSON corect, altfel JSON.parse esueaza in browser.
struct JsonCheck {
  const char* p;
  void ws() {
    while (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r') p++;
  }
  bool str() {
    if (*p != '"') return false;
    for (p++; *p && *p != '"'; p++) {
      if ((unsigned char)*p < 0x20) return false;
      if (*p == '\\') {
        p++;
        if (*p == 'u') {
          for (int i = 0; i < 4; i++)
            if (hexNibble(*++p) < 0) return false;
        } else if (!strchr("\"\\/bfnrt", *p)) {
          return false;
        }
      }
    }
    if (*p != '"') return false;
    p++;
    return true;
  }
  bool num() {
    const char* s = p;
    if (*p == '-') p++;
    while (*p >= '0' && *p <= '9') p++;
    if (*p == '.') {
      p++;
      while (*p >= '0' && *p <= '9') p++;
    }
    return p != s && (p - s > 1 || s[0] != '-');
  }
  bool val() {
    ws();
    if (*p == '{') {
      p++;
      ws();
      if (*p == '}') return ++p, true;
      for (;;) {
        ws();
        if (!str()) return false;
        ws();
        if (*p++ != ':') return false;
        if (!val()) return false;
        ws();
        if (*p == ',') {
          p++;
          continue;
        }
        if (*p == '}') return ++p, true;
        return false;
      }
    }
    if (*p == '[') {
      p++;
      ws();
      if (*p == ']') return ++p, true;
      for (;;) {
        if (!val()) return false;
        ws();
        if (*p == ',') {
          p++;
          continue;
        }
        if (*p == ']') return ++p, true;
        return false;
      }
    }
    if (*p == '"') return str();
    if (!strncmp(p, "true", 4)) return p += 4, true;
    if (!strncmp(p, "false", 5)) return p += 5, true;
    if (!strncmp(p, "null", 4)) return p += 4, true;
    return num();
  }
};
static bool validJson(const std::string& s) {
  JsonCheck j{s.c_str()};
  if (!j.val()) return false;
  j.ws();
  return *j.p == 0;
}
static bool allJson(const CaptureOut& o) {
  for (auto& l : o.lines)
    if (!validJson(l)) {
      printf("    JSON invalid: %s\n", l.c_str());
      return false;
    }
  return true;
}

// ---------------------------------------------------------------- util

TEST(util_parse_hex) {
  uint8_t b[8];
  CHECK(parseHex("21 01", b, 8) == 2 && b[0] == 0x21 && b[1] == 0x01);
  CHECK(parseHex("1a80", b, 8) == 2 && b[0] == 0x1A && b[1] == 0x80);
  CHECK(parseHex("1A 8", b, 8) == -1);
  CHECK(parseHex("1 A80", b, 8) == -1);
  CHECK(parseHex("ZZ", b, 8) == -1);
  CHECK(parseHex("01 02 03", b, 2) == -1);
  uint16_t v;
  CHECK(parseHex16("7F", &v) && v == 0x7F);
  CHECK(!parseHex16("12345", &v));
  CHECK(!parseHex16("", &v));
}

TEST(util_json) {
  char buf[128];
  Json j(buf, sizeof buf);
  j.begin().str("t", "a\"b\\c\n").num("n", -5).boolean("x", true).arrOpen("l");
  j.elemObjOpen().str("c", "1").elemObjClose().elemObjOpen().num("s", 2).elemObjClose().arrClose().end();
  CHECK(j.ok());
  CHECK(std::string(buf) == "{\"t\":\"a\\\"b\\\\c\\u000a\",\"n\":-5,\"x\":true,\"l\":[{\"c\":\"1\"},{\"s\":2}]}");
  CHECK(validJson(buf));
  CHECK(!validJson("{\"t\":\"x\""));
  CHECK(!validJson("{\"t\":}"));
  char small[8];
  Json k(small, sizeof small);
  k.begin().str("long", "value").end();
  CHECK(!k.ok());
  CHECK(strlen(small) < sizeof small);
}

// ---------------------------------------------------------------- linia K

struct KRig {
  Clock clk;
  EcuSim sim{clk};
  FakeKLine link{clk, sim};
  KLine k{link, clk};
  PrintLog log;
};

static int kreq(KLine& k, std::vector<uint8_t> q, uint8_t* rsp, uint32_t to = 900) {
  return k.request(q.data(), (int)q.size(), rsp, 300, to);
}

TEST(kline_fast_init_0x10) {
  KRig r;
  CHECK(r.k.connect(r.log));
  CHECK(r.k.profileIndex() == 0);
  CHECK(!r.k.obdOnly());
  CHECK(r.k.keyByte1() == 0xEF && r.k.keyByte2() == 0x8F);
  CHECK(r.k.ecuAddr() == 0x10);
  CHECK(!r.k.headerNoAddr() && !r.k.headerLenByte());
  CHECK(r.link.startComms == 1);
  CHECK(strcmp(r.k.initName(), "fast") == 0);
  uint8_t rsp[300];
  int n = kreq(r.k, {0x21, 0x01}, rsp);
  CHECK(n == 20 && rsp[0] == 0x61 && rsp[1] == 0x01);
  n = kreq(r.k, {0x1A, 0x80}, rsp);
  CHECK(n > 2 && rsp[0] == 0x5A && rsp[1] == 0x80);
  n = kreq(r.k, {0x21, 0x7F}, rsp);
  CHECK(n == 3 && rsp[0] == 0x7F && rsp[1] == 0x21 && rsp[2] == 0x31);
  n = kreq(r.k, {0x18, 0x00, 0xFF, 0x00}, rsp, 2500);
  CHECK(n == 8 && rsp[0] == 0x58 && rsp[1] == 2 && rsp[2] == 0x01 && rsp[3] == 0x30 && rsp[4] == 0x20);
  CHECK(r.k.connected());
  CHECK(r.link.ignoredFrames == 0);
}

TEST(kline_fast_init_other_addresses) {
  for (uint8_t a : {0x11, 0x12}) {
    KRig r;
    r.link.p.addr = a;
    CHECK(r.k.connect(r.log));
    CHECK(r.k.profileIndex() == (a == 0x11 ? 1 : 2));
    CHECK(r.k.ecuAddr() == a);
    uint8_t rsp[300];
    CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  }
}

TEST(kline_5baud_kwp) {
  KRig r;
  r.link.p.fastPhys = false;
  r.link.p.slowInit = true;
  r.link.p.slowAddr = 0x10;
  CHECK(r.k.connect(r.log));
  CHECK(r.k.profileIndex() == 4);
  CHECK(r.link.slowInits == 1);
  CHECK(!r.k.obdOnly());
  CHECK(strcmp(r.k.initName(), "5baud") == 0);
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x02}, rsp) == 10);
}

TEST(kline_5baud_iso9141_obd) {
  KRig r;
  r.link.p.fastPhys = false;
  r.link.p.slowInit = true;
  r.link.p.slowAddr = 0x33;
  r.link.p.kb1 = 0x08;
  r.link.p.kb2 = 0x08;
  r.link.p.obd = true;
  CHECK(r.k.connect(r.log));
  CHECK(r.k.profileIndex() == 7);
  CHECK(r.k.obdOnly());
  uint8_t rsp[300];
  int n = kreq(r.k, {0x01, 0x0C}, rsp);
  CHECK(n == 4 && rsp[0] == 0x41 && rsp[1] == 0x0C);
  CHECK(r.k.ecuAddr() == 0x10);
}

TEST(kline_5baud_non_kwp_reported) {
  KRig r;
  r.link.p.fastPhys = false;
  r.link.p.slowInit = true;
  r.link.p.slowAddr = 0x10;
  r.link.p.kb1 = 0x01;  // protocol proprietar (nu KWP2000)
  r.link.p.kb2 = 0x8A;
  r.k.setMask(0x10);  // doar 5 baud 0x10
  CHECK(!r.k.connect(r.log));
  CHECK(r.log.count("non-KWP2000") == 1);
  CHECK(r.log.count("Incerc") == 1);  // octetii cheie nu depind de P4: fara a doua incercare
}

TEST(kline_fast_functional_obd_only) {
  KRig r;
  r.link.p.fastPhys = false;
  r.link.p.fastFunc = true;
  r.link.p.obd = true;
  CHECK(r.k.connect(r.log));
  CHECK(r.k.profileIndex() == 3);
  CHECK(r.k.obdOnly());
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x01, 0x05}, rsp) == 3);
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 3 && rsp[0] == 0x7F);  // KWP refuzat in sesiunea OBD
}

TEST(kline_header_without_addresses) {
  KRig r;
  r.link.p.kb1 = 0xD5;  // HB0 = 1, HB1 = 0: antet de un octet
  CHECK(r.k.connect(r.log));
  CHECK(r.k.headerNoAddr() && !r.k.headerLenByte());
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  CHECK(r.link.ignoredFrames == 0);
}

TEST(kline_header_length_byte) {
  KRig r;
  r.link.p.kb1 = 0xEA;  // AL1 = 1, AL0 = 0: octet de lungime separat
  CHECK(r.k.connect(r.log));
  CHECK(r.k.headerLenByte() && !r.k.headerNoAddr());
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  CHECK(r.link.ignoredFrames == 0);
}

TEST(kline_needs_p4) {
  KRig r;
  r.link.p.minGapUs = 5000;  // ECU care nu accepta octetii testerului lipiti
  CHECK(r.k.connect(r.log));
  CHECK(r.k.p4() == 6);
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
}

TEST(kline_keepalive_without_tester_present) {
  KRig r;
  r.link.p.noTesterPresent = true;
  CHECK(r.k.connect(r.log));
  for (int i = 0; i < 20000; i++) {  // 20 s fara cereri: keep-alive cu 1A 80
    r.k.idle();
    r.clk.delayMs(1);
  }
  CHECK(r.k.connected());
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  CHECK(r.link.startComms == 1);  // sesiunea nu a expirat
  CHECK(r.link.count(0x1A) >= 5);
}

TEST(kline_session_expired_reinit) {
  KRig r;
  CHECK(r.k.connect(r.log));
  r.clk.delayMs(6000);  // fara keep-alive: ECU inchide sesiunea (P3max = 5 s)
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  CHECK(r.link.startComms == 2);
}

TEST(kline_pending_0x78_on_clear) {
  KRig r;
  r.link.p.pendingOnClear = true;
  CHECK(r.k.connect(r.log));
  uint8_t rsp[300];
  int n = kreq(r.k, {0x14, 0xFF, 0x00}, rsp, 3000);
  CHECK(n == 3 && rsp[0] == 0x54);
}

TEST(kline_busy_and_checksum_retry) {
  KRig r;
  CHECK(r.k.connect(r.log));
  uint8_t rsp[300];
  r.link.busyNext = 1;
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  r.link.corruptNext = 1;
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
  CHECK(r.k.connected());
}

TEST(kline_no_echo_is_wiring_error) {
  KRig r;
  r.link.echo = false;
  CHECK(!r.k.connect(r.log));
  CHECK(r.k.lastError() == TR_ECHO);
  CHECK(r.log.count("Ecou") >= 1);
}

TEST(kline_line_stuck_low) {
  KRig r;
  r.link.stuckLow = true;
  CHECK(!r.k.connect(r.log));
  CHECK(r.k.lastError() == TR_BUS);
  CHECK(r.log.count("blocata LOW") == 1);
}

TEST(kline_no_loopback) {
  KRig r;
  r.link.noLoop = true;
  CHECK(!r.k.connect(r.log));
  CHECK(r.k.lastError() == TR_ECHO);
}

TEST(kline_ignition_off_full_search_fails_cleanly) {
  KRig r;
  r.link.p.powered = false;
  uint32_t t0 = r.clk.ms();
  CHECK(!r.k.connect(r.log));
  uint32_t dt = r.clk.ms() - t0;
  printf("    cautare completa fara ECU: %u.%u s\n", dt / 1000, dt % 1000 / 100);
  CHECK(dt < 25000);
  CHECK(r.log.count("Incerc") == 12);  // 8 variante + 4 fast init cu P4 = 6 ms
  CHECK(r.log.count("nu raspunde") == 1);
}

TEST(kline_interface_without_echo) {
  KRig r;
  r.link.echo = false;
  r.k.setEcho(false);
  CHECK(r.k.connect(r.log));
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
}

TEST(kline_custom_baud) {
  KRig r;
  r.link.p.baud = 9600;
  r.k.setMask(0x01);
  CHECK(!r.k.connect(r.log));
  r.k.setBaud(9600);
  CHECK(r.k.connect(r.log));
  CHECK(r.k.baud() == 9600);
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == 20);
}

TEST(kline_target_override) {
  KRig r;
  r.link.p.addr = 0x01;  // adresa neobisnuita
  r.k.setMask(0x01);
  CHECK(!r.k.connect(r.log));
  r.k.setTarget(0x01);
  CHECK(r.k.connect(r.log));
  CHECK(r.k.target() == 0x01 && r.k.ecuAddr() == 0x01);
  CHECK(r.log.count("adresa fortata 0x01") >= 1);
}

TEST(kline_idle_detects_ignition_off) {
  KRig r;
  CHECK(r.k.connect(r.log));
  r.link.p.powered = false;
  for (int i = 0; i < 15000 && r.k.connected(); i++) {
    r.k.idle();
    r.clk.delayMs(1);
  }
  CHECK(!r.k.connected());
  CHECK(r.log.count("contact oprit") == 1);
}

TEST(kline_disconnect_sends_stop) {
  KRig r;
  CHECK(r.k.connect(r.log));
  r.k.disconnect();
  CHECK(r.link.stopComms == 1);
  CHECK(!r.k.connected());
}

TEST(kline_preferred_profile_first) {
  KRig r;
  r.link.p.addr = 0x12;
  r.k.setPreferred(2);
  CHECK(r.k.connect(r.log));
  CHECK(r.log.count("Incerc") == 1);
}

TEST(kline_drops_after_failures) {
  KRig r;
  CHECK(r.k.connect(r.log));
  r.link.p.powered = false;
  uint8_t rsp[300];
  for (int i = 0; i < 10 && r.k.connected(); i++) kreq(r.k, {0x21, 0x01}, rsp);
  CHECK(!r.k.connected());
  CHECK(kreq(r.k, {0x21, 0x01}, rsp) == TR_NOLINK);
}

TEST(kline_alive_check) {
  KRig r;
  r.link.p.ignoreUnsupported = true;
  CHECK(r.k.connect(r.log));
  uint8_t rsp[300];
  CHECK(kreq(r.k, {0x21, 0x55}, rsp) == TR_TIMEOUT);  // ignorat, fara raspuns negativ
  CHECK(r.k.alive());
  CHECK(r.k.connected());
  r.link.p.powered = false;
  CHECK(!r.k.alive());
}

// ---------------------------------------------------------------- Diag + simulator (modul demo)

static void runFor(Diag& d, Clock& clk, uint32_t ms) {
  uint32_t end = clk.ms() + ms;
  int guard = 0;
  while (clk.ms() < end && guard++ < 400000) {
    if (!d.service()) clk.delayMs(1);
  }
}

struct DemoRig {
  Clock clk;
  EcuSim sim{clk};
  SimTransport st{sim, clk, 20};
  Config cfg;
  MemStore store;
  FixedAdc adc;
  CaptureOut out;
  Links L;
  Diag* d = nullptr;
  DemoRig() {
    L.sim = &st;
    L.simctl = &sim;
    d = new Diag(clk, out, L, cfg, &store, &adc);
  }
  ~DemoRig() { delete d; }
};

TEST(diag_demo_hello_connect_poll) {
  DemoRig r;
  r.d->command("HELLO");
  CHECK(r.out.count("\"t\":\"hello\"") == 1);
  CHECK(r.out.last("\"t\":\"hello\"").find("\"dev\":\"PiaggioMIU\"") != npos);
  CHECK(r.out.count("\"t\":\"cfg\"") == 1);
  r.d->command("DEMO 1");
  CHECK(r.d->connected() && r.d->demo());
  CHECK(r.out.last("\"t\":\"st\"").find("\"kwp\":true") != npos);
  CHECK(r.out.last("obdsup").find("\"ok\":false") != npos);
  r.d->command("POLL L=01,02 l=03 A=1");
  CHECK(r.out.last("\"t\":\"poll\"") == "{\"t\":\"poll\",\"n\":3,\"adc\":true}");
  runFor(*r.d, r.clk, 20000);
  int l1 = r.out.count("\"t\":\"l\",\"id\":\"01\"");
  int l3 = r.out.count("\"t\":\"l\",\"id\":\"03\"");
  CHECK(l1 > 50);
  CHECK(l3 >= 5 && l3 <= 12);
  CHECK(r.out.count("\"t\":\"unsup\"") == 0);
  CHECK(r.out.count("\"t\":\"adc\"") > 20);
  CHECK(r.out.count("\"t\":\"stat\"") >= 8);
  printf("    rata demo (2 LID rapide + 1 rar): %s\n", r.out.last("\"t\":\"stat\"").c_str());
  std::vector<uint8_t> d = unhex(field(r.out.last("\"t\":\"l\",\"id\":\"01\""), "d"));
  CHECK(d.size() == 18);
  r.d->command("STOP");
  CHECK(!r.d->polling());
  CHECK(allJson(r.out));
}

TEST(diag_demo_unsupported_items) {
  DemoRig r;
  r.d->command("DEMO 1");
  r.d->command("POLL L=01,7F O=0C");
  runFor(*r.d, r.clk, 5000);
  CHECK(r.out.count("\"t\":\"unsup\",\"k\":\"l\",\"id\":\"7F\",\"why\":\"nrc\",\"nrc\":\"31\"") == 1);
  CHECK(r.out.count("\"t\":\"unsup\",\"k\":\"o\",\"id\":\"0C\",\"why\":\"noobd\"") == 1);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 20);
}

TEST(diag_demo_dtc_read_clear) {
  DemoRig r;
  r.d->command("DEMO 1");
  r.d->command("DTC");
  std::string k = r.out.last("\"t\":\"dtc\",\"src\":\"kwp\"");
  CHECK(k.find("\"q\":\"1800FF00\"") != npos);
  CHECK(k.find("{\"c\":\"0130\",\"s\":\"20\"}") != npos);
  CHECK(k.find("{\"c\":\"0505\",\"s\":\"20\"}") != npos);
  CHECK(k.find("\"r\":\"5802013020050520\"") != npos);
  CHECK(r.out.count("\"t\":\"dtcd\"") == 1);
  CHECK(r.out.count("\"src\":\"obd\"") == 0);  // ECU fara OBD: nu se cere
  r.d->command("SIM fault=1");
  runFor(*r.d, r.clk, 500);
  r.d->command("DTC");
  CHECK(r.out.last("\"src\":\"kwp\"").find("{\"c\":\"0120\",\"s\":\"E0\"}") != npos);
  r.d->command("CLEAR");
  CHECK(r.out.last("\"t\":\"clr\"").find("\"ok\":true") != npos);
  k = r.out.last("\"src\":\"kwp\"");
  CHECK(k.find("0130") == npos && k.find("0505") == npos);
  CHECK(k.find("0120") != npos);  // defect prezent acum: ramane dupa stergere
  r.d->command("SIM fault=0");
  runFor(*r.d, r.clk, 500);
  r.d->command("CLEAR");
  CHECK(r.out.last("\"src\":\"kwp\"").find("\"n\":0") != npos);
  CHECK(allJson(r.out));
}

TEST(diag_demo_info) {
  DemoRig r;
  r.d->command("DEMO 1");
  r.d->command("INFO");
  CHECK(r.out.last("\"t\":\"st\"").find("\"s\":\"info\"") != npos);
  runFor(*r.d, r.clk, 5000);
  CHECK(r.out.count("\"t\":\"infod\"") == 1);
  CHECK(r.out.last("\"k\":\"1a\",\"o\":\"80\"").find(hexOf("MIU-SIM DEMO 0000")) != npos);
  CHECK(r.out.count("\"k\":\"1a\"") == 5);
  CHECK(r.out.count("\"k\":\"kb\"") == 0);  // demo: fara octeti cheie
  CHECK(r.out.last("\"t\":\"st\"").find("\"s\":\"connected\"") != npos);
}

TEST(diag_demo_scan_lids_and_ident) {
  DemoRig r;
  r.d->command("DEMO 1");
  r.d->command("SCAN L 00 1F");
  runFor(*r.d, r.clk, 10000);
  CHECK(r.out.last("\"t\":\"scand\"").find("\"n\":3") != npos);
  CHECK(r.out.last("\"t\":\"scand\"").find("\"abort\":false") != npos);
  CHECK(r.out.count("\"t\":\"scanp\",\"s\":\"21\",\"id\":\"01\",\"n\":18") == 1);
  CHECK(r.out.count("\"t\":\"scanp\",\"s\":\"21\",\"id\":\"03\",\"n\":6") == 1);
  CHECK(r.out.count("\"t\":\"scan\",") == 2);  // progres la 0F si la 1F
  r.d->command("SCAN I");
  runFor(*r.d, r.clk, 10000);
  CHECK(r.out.last("\"t\":\"scand\"").find("\"s\":\"1A\",\"n\":5") != npos);
  r.d->command("SCAN X 1");
  CHECK(r.out.last("\"t\":\"err\"").find("interval invalid") != npos);
}

TEST(diag_scan_pauses_and_resumes_poll) {
  DemoRig r;
  r.d->command("DEMO 1");
  r.d->command("POLL L=01");
  runFor(*r.d, r.clk, 2000);
  r.d->command("SCAN L 01 05");
  runFor(*r.d, r.clk, 3000);
  CHECK(r.out.count("\"t\":\"scand\"") == 1);
  CHECK(r.d->polling());
  size_t n = r.out.lines.size();
  runFor(*r.d, r.clk, 2000);
  CHECK(r.out.countFrom(n, "\"t\":\"l\",\"id\":\"01\"") > 10);
  r.d->command("SCAN L");
  runFor(*r.d, r.clk, 300);
  r.d->command("STOP");
  CHECK(r.out.last("\"t\":\"scand\"").find("\"abort\":true") != npos);
  CHECK(!r.d->busy());
}

TEST(diag_raw_safety) {
  DemoRig r;
  r.d->command("DEMO 1");
  for (const char* q : {"RAW 31 01 00", "RAW 10 85", "RAW 11 01", "RAW 2E 01 00", "RAW 30 01 01", "RAW 27 01",
                        "RAW 3B 90 00", "RAW 82", "RAW 34 00"}) {
    size_t n = r.out.lines.size();
    r.d->command(q);
    CHECK(r.out.countFrom(n, "blocat") == 1);
  }
  r.d->command("RAW 10 81");
  CHECK(r.out.last("\"t\":\"raw\"").find("\"r\":\"5081\"") != npos);
  r.d->command("RAW 21 01");
  CHECK(r.out.last("\"t\":\"raw\"").find("\"r\":\"6101") != npos);
  r.d->command("RAW! 11 01");
  CHECK(r.out.last("\"t\":\"raw\"").find("\"r\":\"7F1111\"") != npos);
  r.d->command("RAW zz");
  CHECK(r.out.last("\"t\":\"err\"").find("hex invalid") != npos);
  r.d->command("bogus");
  CHECK(r.out.last("\"t\":\"err\"").find("necunoscuta") != npos);
  r.d->command("PING");
  CHECK(r.out.lines.back() == "{\"t\":\"pong\"}");
}

TEST(diag_cfg_persist) {
  Clock clk;
  Links L;
  Config cfg;
  MemStore store;
  CaptureOut out;
  Diag d(clk, out, L, cfg, &store, nullptr);
  d.command("CFG kf=2 p4=5 p3=70 echo=0 sess=0 adc=1 ta=0x11 bd=9600");
  CHECK(store.saves == 1);
  CHECK(cfg.kForce == 2 && cfg.p4 == 5 && cfg.p3 == 70 && cfg.echo == 0 && cfg.sess == 0 && cfg.adc == 1);
  CHECK(cfg.addr == 0x11 && cfg.baud == 9600);
  std::string c = out.last("\"t\":\"cfg\"");
  CHECK(c.find("\"kf\":2") != npos && c.find("\"ta\":17") != npos && c.find("\"bd\":9600") != npos);
  CHECK(c.find("\"profiles\":[\"KWP2000 fast-init 0x10\"") != npos);
  d.command("CFG kf=99 ta=0xF1 bd=10400 p4=99");
  CHECK(cfg.kForce == -1 && cfg.addr == 0 && cfg.baud == 0 && cfg.p4 == 20);
  d.command("CFG nothing=1");
  CHECK(store.saves == 2);
  CHECK(allJson(out));
}

TEST(diag_sim_controls) {
  DemoRig r;
  r.d->command("SIM eng=1");
  CHECK(r.out.last("\"t\":\"err\"").find("demo") != npos);
  r.d->command("DEMO 1");
  r.d->command("SIM eng=0");
  r.d->command("POLL L=01");
  runFor(*r.d, r.clk, 4000);
  std::vector<uint8_t> d = unhex(field(r.out.last("\"id\":\"01\""), "d"));
  CHECK(d.size() == 18 && rpmOf(d) == 0 && (d[17] & 1) == 0);
  r.d->command("SIM eng=1 thr=0");
  runFor(*r.d, r.clk, 6000);
  d = unhex(field(r.out.last("\"id\":\"01\""), "d"));
  int rpm = rpmOf(d);
  CHECK(rpm > 1500 && rpm < 2100);
  CHECK(d.size() == 18 && (d[17] & 0x03) == 0x03);  // motor pornit + clapeta inchisa
  r.d->command("SIM thr=100");
  runFor(*r.d, r.clk, 4000);
  d = unhex(field(r.out.last("\"id\":\"01\""), "d"));
  CHECK(rpmOf(d) > 7000);
  CHECK(d.size() == 18 && d[7] > 150);  // 82 grade * 2
  CHECK(r.out.last("\"t\":\"sim\"").find("\"thr\":100") != npos);
}

TEST(diag_adc_without_ecu) {
  Clock clk;
  Links L;
  Config cfg;
  cfg.adc = 1;
  CaptureOut out;
  FixedAdc adc;
  Diag d(clk, out, L, cfg, nullptr, &adc);
  runFor(d, clk, 5000);
  CHECK(out.count("\"t\":\"adc\",\"mv\":1234") >= 9);  // senzorul extern merge si fara ECU
}

// ---------------------------------------------------------------- Diag + linia K (nivel de octet)

struct KDiagRig {
  Clock clk;
  EcuSim sim{clk};
  FakeKLine link{clk, sim};
  KLine k{link, clk};
  Config cfg;
  MemStore store;
  CaptureOut out;
  Links L;
  Diag* d = nullptr;
  KDiagRig() {
    L.k = &k;
    d = new Diag(clk, out, L, cfg, &store, nullptr);
  }
  ~KDiagRig() { delete d; }
};

TEST(diag_kline_full_flow) {
  KDiagRig r;
  r.d->command("CONNECT");
  CHECK(r.d->connected());
  CHECK(r.store.last.kPref == 0);
  CHECK(r.out.count("acceptata") == 1);  // 10 81
  CHECK(r.k.p3() == 8);
  CHECK(r.out.last("obdsup").find("\"ok\":false") != npos);
  std::string st = r.out.last("\"t\":\"st\"");
  CHECK(st.find("\"s\":\"connected\"") != npos && st.find("\"kwp\":true") != npos && st.find("\"kp\":0") != npos);
  r.d->command("POLL L=01,02 l=03");
  runFor(*r.d, r.clk, 20000);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 60);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"03\"") >= 5);
  CHECK(r.link.ignoredFrames == 0);
  printf("    rata linie K (21 01 + 21 02 rapide, 21 03 rar): %s\n", r.out.last("\"t\":\"stat\"").c_str());
  r.d->command("DTC");
  CHECK(r.out.last("\"src\":\"kwp\"").find("{\"c\":\"0130\",\"s\":\"20\"}") != npos);
  r.d->command("CLEAR");
  CHECK(r.out.last("\"t\":\"clr\"").find("\"ok\":true") != npos);
  CHECK(r.out.last("\"src\":\"kwp\"").find("\"n\":0") != npos);
  r.d->command("INFO");
  runFor(*r.d, r.clk, 6000);
  CHECK(r.out.count("\"t\":\"infod\"") == 1);
  std::string kb = r.out.last("\"k\":\"kb\"");
  CHECK(kb.find("\"d\":\"EF8F\"") != npos && kb.find("\"ecu\":\"10\"") != npos);
  CHECK(kb.find("\"init\":\"fast\"") != npos && kb.find("\"sess\":1") != npos);
  CHECK(r.out.count("\"k\":\"1a\"") == 5);
  CHECK(r.d->polling());  // INFO in timpul citirii: citirea continua dupa
  CHECK(r.d->connected());
  CHECK(r.link.ignoredFrames == 0);
  CHECK(allJson(r.out));
}

TEST(diag_kline_header_variants) {
  for (uint8_t kb1 : {0xD5, 0xEA}) {
    KDiagRig r;
    r.link.p.kb1 = kb1;
    r.d->command("CONNECT");
    r.d->command("POLL L=01");
    runFor(*r.d, r.clk, 3000);
    CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 15);
    CHECK(r.link.ignoredFrames == 0);
  }
}

TEST(diag_kline_dtc_17_discovered_and_remembered) {
  KDiagRig r;
  r.link.p.dtcSvc = 0x17;
  r.d->command("CONNECT");
  r.d->command("DTC");
  std::string k = r.out.last("\"src\":\"kwp\"");
  CHECK(k.find("\"q\":\"17FF00\"") != npos);
  CHECK(k.find("{\"c\":\"0130\",\"s\":\"20\"}") != npos);
  int n18 = r.link.count(0x18);
  CHECK(n18 == 4);
  r.d->command("DTC");
  CHECK(r.link.count(0x18) == n18);  // a doua oara direct 17
  CHECK(r.link.count(0x17) == 2);
}

TEST(diag_kline_dtc_13_without_status) {
  KDiagRig r;
  r.link.p.dtcSvc = 0x13;
  r.d->command("CONNECT");
  r.d->command("DTC");
  std::string k = r.out.last("\"src\":\"kwp\"");
  CHECK(k.find("\"q\":\"13FF00\"") != npos);
  CHECK(k.find("\"st\":false") != npos);
  CHECK(k.find("{\"c\":\"0130\"}") != npos && k.find("{\"c\":\"0505\"}") != npos);
}

TEST(diag_kline_dtc_unsupported) {
  KDiagRig r;
  r.link.p.dtcSvc = 0x00;  // niciun serviciu de erori
  r.d->command("CONNECT");
  r.d->command("DTC");
  CHECK(r.out.last("\"src\":\"kwp\"").find("\"nrc\":\"11\"") != npos);
  CHECK(r.out.count("\"t\":\"dtcd\"") == 1);
}

TEST(diag_kline_ecu_ignores_unsupported) {
  KDiagRig r;
  r.link.p.ignoreUnsupported = true;
  r.d->command("CONNECT");
  CHECK(r.d->connected());
  r.d->command("POLL L=01,7F");
  runFor(*r.d, r.clk, 15000);
  CHECK(r.out.count("\"t\":\"unsup\",\"k\":\"l\",\"id\":\"7F\",\"why\":\"timeout\"") == 1);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 50);
  CHECK(r.d->connected());
  r.d->command("SCAN L 00 1F");
  runFor(*r.d, r.clk, 60000);
  CHECK(r.out.last("\"t\":\"scand\"").find("\"n\":3") != npos);
  CHECK(r.d->connected());
  r.d->command("DTC");
  CHECK(r.out.last("\"src\":\"kwp\"").find("0130") != npos);
}

TEST(diag_kline_ecu_requires_session) {
  KDiagRig r;
  r.link.p.requireSession = true;
  r.d->command("CONNECT");
  r.d->command("POLL L=01");
  runFor(*r.d, r.clk, 3000);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 10);
  r.d->command("CFG sess=0");
  r.d->command("CONNECT");
  r.d->command("POLL L=01");
  runFor(*r.d, r.clk, 3000);
  CHECK(r.out.count("\"why\":\"nrc\",\"nrc\":\"80\"") == 1);
}

TEST(diag_kline_ecu_with_obd) {
  KDiagRig r;
  r.link.p.obd = true;
  r.d->command("CONNECT");
  CHECK(r.out.last("obdsup").find("\"ok\":true") != npos);
  CHECK(r.out.last("obdsup").find("\"d\":\"081A8000") != npos);
  r.d->command("POLL L=01 O=0C,05 o=0F,11 O=1F");
  runFor(*r.d, r.clk, 10000);
  CHECK(r.out.count("\"t\":\"o\",\"id\":\"0C\"") > 20);
  CHECK(r.out.count("\"t\":\"o\",\"id\":\"0F\"") >= 3);
  CHECK(r.out.count("\"t\":\"unsup\",\"k\":\"o\",\"id\":\"1F\",\"why\":\"nosup\"") == 1);
  r.d->command("DTC");
  CHECK(r.out.last("\"mode\":3").find("[{\"c\":\"0130\"},{\"c\":\"0505\"}]") != npos);
  CHECK(r.out.last("\"mode\":7").find("\"list\":[]") != npos);
  r.d->command("CLEAR");
  CHECK(r.out.last("\"t\":\"clr\",\"src\":\"obd\"").find("\"ok\":true") != npos);
  CHECK(allJson(r.out));
}

TEST(diag_kline_reconnect_after_ignition_cycle) {
  KDiagRig r;
  r.d->command("POLL L=01");  // pornit fara conexiune: se conecteaza singur
  runFor(*r.d, r.clk, 6000);
  CHECK(r.d->connected());
  CHECK(r.store.last.kPref == 0);
  r.link.p.powered = false;  // contact luat
  runFor(*r.d, r.clk, 12000);
  CHECK(!r.d->connected());
  CHECK(r.out.count("\"s\":\"lost\"") >= 1);
  r.link.p.powered = true;  // contact pus din nou
  runFor(*r.d, r.clk, 10000);
  CHECK(r.d->connected());
  size_t n = r.out.lines.size();
  runFor(*r.d, r.clk, 3000);
  CHECK(r.out.countFrom(n, "\"t\":\"l\",\"id\":\"01\"") > 10);
  CHECK(r.out.count("fast-init 0x11") == 0);  // reconectarea rapida incearca doar varianta memorata
}

TEST(diag_kline_clear_refused_while_running) {
  KDiagRig r;
  r.link.p.refuseClearRunning = true;  // simulatorul porneste cu motorul pornit
  r.d->command("CONNECT");
  r.d->command("CLEAR");
  std::string c = r.out.last("\"t\":\"clr\"");
  CHECK(c.find("\"ok\":false") != npos && c.find("\"nrc\":\"22\"") != npos);
  CHECK(r.link.count(0x14) == 1);  // refuz explicit: nu mai incearca alte variante
}

TEST(diag_kline_clear_with_response_pending) {
  KDiagRig r;
  r.link.p.pendingOnClear = true;
  r.d->command("CONNECT");
  r.d->command("CLEAR");
  CHECK(r.out.last("\"t\":\"clr\"").find("\"ok\":true") != npos);
}

TEST(diag_p3_autotune) {
  for (uint32_t minP3 : {0u, 15000u, 40000u}) {
    KDiagRig r;
    r.link.p.minP3Us = minP3;
    r.d->command("CONNECT");
    CHECK(r.d->connected());
    unsigned expect = minP3 == 0 ? 8 : (minP3 <= 25000 ? 25 : 55);
    CHECK(r.k.p3() == expect);
    r.d->command("POLL L=01");
    runFor(*r.d, r.clk, 8000);
    CHECK(r.d->connected());
    CHECK(r.out.count("\"t\":\"l\"") > 20);
  }
}

TEST(diag_kline_5baud_ecu) {
  KDiagRig r;
  r.link.p.fastPhys = false;
  r.link.p.slowInit = true;
  r.d->command("CONNECT");
  CHECK(r.d->connected());
  CHECK(r.store.last.kPref == 4);
  r.d->command("POLL L=01");
  runFor(*r.d, r.clk, 10000);
  CHECK(r.out.count("\"t\":\"l\",\"id\":\"01\"") > 30);
  CHECK(r.link.slowInits == 1);
}

TEST(diag_kline_obd_only_session) {
  KDiagRig r;
  r.link.p.fastPhys = false;
  r.link.p.fastFunc = true;
  r.link.p.obd = true;
  r.d->command("CONNECT");
  CHECK(r.d->connected());
  std::string st = r.out.last("\"t\":\"st\"");
  CHECK(st.find("\"kwp\":false") != npos && st.find("\"obd\":true") != npos);
  r.d->command("POLL L=01 O=0C");
  runFor(*r.d, r.clk, 5000);
  CHECK(r.out.count("\"t\":\"unsup\",\"k\":\"l\",\"id\":\"01\",\"why\":\"nokwp\"") == 1);
  CHECK(r.out.count("\"t\":\"o\",\"id\":\"0C\"") > 10);
  r.d->command("DTC");
  CHECK(r.out.count("\"src\":\"kwp\"") == 0);
  CHECK(r.out.last("\"mode\":3").find("0130") != npos);
  r.d->command("SCAN L");
  CHECK(r.out.last("\"t\":\"err\"").find("doar OBD") != npos);
}

TEST(diag_kline_idle_keepalive_and_ignition_off) {
  KDiagRig r;
  r.link.p.noTesterPresent = true;
  r.d->command("CONNECT");
  runFor(*r.d, r.clk, 30000);
  CHECK(r.d->connected());
  CHECK(r.link.startComms == 1);
  r.link.p.powered = false;
  runFor(*r.d, r.clk, 15000);
  CHECK(!r.d->connected());
  CHECK(r.out.last("\"t\":\"st\"").find("\"s\":\"lost\"") != npos);
}

TEST(diag_kline_poll_nothing_supported_keeps_session) {
  KDiagRig r;
  r.d->command("CONNECT");
  CHECK(r.d->connected());
  int tp0 = r.link.count(0x3E);
  r.d->command("POLL L=7A O=0C");  // 21 7A nu exista, OBD nu exista
  runFor(*r.d, r.clk, 20000);
  CHECK(r.out.count("\"t\":\"unsup\"") == 2);
  CHECK(r.d->polling());
  CHECK(r.d->connected());
  CHECK(r.link.startComms == 1);         // fara reinitializari: sesiunea a ramas deschisa
  CHECK(r.link.count(0x3E) - tp0 >= 8);  // TesterPresent cam la 2 s
  int tp1 = r.link.count(0x3E);
  r.d->command("POLL");  // lista goala
  runFor(*r.d, r.clk, 12000);
  CHECK(r.d->connected());
  CHECK(r.link.count(0x3E) - tp1 >= 5);
  r.d->command("RAW 21 01");  // sesiunea e inca deschisa: raspunde fara reinitializare
  CHECK(r.out.last("\"t\":\"raw\"").find("\"r\":\"6101") != npos);
  CHECK(r.link.startComms == 1);
  CHECK(allJson(r.out));
}

int main(int argc, char** argv) {
  const char* only = argc > 1 ? argv[1] : nullptr;
  for (auto& t : reg()) {
    if (only && !strstr(t.name, only)) continue;
    g_cur = t.name;
    int f0 = g_fail;
    t.fn();
    printf("%s %s\n", g_fail == f0 ? "ok  " : "FAIL", t.name);
  }
  printf("\n%d verificari trecute, %d esuate\n", g_pass, g_fail);
  return g_fail ? 1 : 0;
}
