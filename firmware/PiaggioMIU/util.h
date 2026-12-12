// Utilitare: hex, JSON minimal (fara dependinte externe).
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>

namespace pmiu {

inline int hexNibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

// "2C 10 00 91" / "2C1000910" -> octeti. Separatorii (spatiu , : -) sunt permisi doar intre octeti.
// Returneaza numarul de octeti sau -1 la eroare.
inline int parseHex(const char* s, uint8_t* out, int max) {
  int n = 0, hi = -1;
  for (; *s; ++s) {
    char c = *s;
    if (c == ' ' || c == ',' || c == ':' || c == '-' || c == '\t' || c == '\r' || c == '\n') {
      if (hi >= 0) return -1;
      continue;
    }
    int v = hexNibble(c);
    if (v < 0) return -1;
    if (hi < 0) {
      hi = v;
    } else {
      if (n >= max) return -1;
      out[n++] = (uint8_t)((hi << 4) | v);
      hi = -1;
    }
  }
  return hi >= 0 ? -1 : n;
}

inline void toHex(const uint8_t* d, int n, char* out) {
  static const char H[] = "0123456789ABCDEF";
  for (int i = 0; i < n; i++) {
    out[2 * i] = H[d[i] >> 4];
    out[2 * i + 1] = H[d[i] & 15];
  }
  out[2 * (n > 0 ? n : 0)] = 0;
}

inline bool parseHex16(const char* s, uint16_t* v) {
  uint32_t acc = 0;
  int digits = 0;
  for (; *s; ++s) {
    int x = hexNibble(*s);
    if (x < 0) return false;
    acc = (acc << 4) | (uint32_t)x;
    if (++digits > 4) return false;
  }
  if (!digits) return false;
  *v = (uint16_t)acc;
  return true;
}

// Scriitor JSON simplu intr-un buffer fix.
class Json {
 public:
  Json(char* buf, size_t cap) : _b(buf), _cap(cap), _len(0), _first(true), _over(false) { _b[0] = 0; }
  Json& begin() { put('{'); _first = true; return *this; }
  Json& end() { put('}'); _first = false; return *this; }
  Json& key(const char* k) {
    if (!_first) put(',');
    _first = false;
    put('"');
    puts(k);
    put('"');
    put(':');
    return *this;
  }
  Json& str(const char* k, const char* v) {
    key(k);
    put('"');
    esc(v);
    put('"');
    return *this;
  }
  Json& num(const char* k, long v) {
    key(k);
    char t[24];
    snprintf(t, sizeof t, "%ld", v);
    puts(t);
    return *this;
  }
  Json& unum(const char* k, unsigned long v) {
    key(k);
    char t[24];
    snprintf(t, sizeof t, "%lu", v);
    puts(t);
    return *this;
  }
  Json& boolean(const char* k, bool v) {
    key(k);
    puts(v ? "true" : "false");
    return *this;
  }
  Json& hex(const char* k, const uint8_t* d, int n) {
    key(k);
    put('"');
    static const char H[] = "0123456789ABCDEF";
    for (int i = 0; i < n; i++) {
      put(H[d[i] >> 4]);
      put(H[d[i] & 15]);
    }
    put('"');
    return *this;
  }
  Json& hex16key(uint16_t id) {  // cheie de forma "0091"
    char t[5];
    static const char H[] = "0123456789ABCDEF";
    t[0] = H[(id >> 12) & 15];
    t[1] = H[(id >> 8) & 15];
    t[2] = H[(id >> 4) & 15];
    t[3] = H[id & 15];
    t[4] = 0;
    return key(t);
  }
  Json& raw(const char* v) {  // valoare JSON deja formatata (dupa key)
    puts(v);
    return *this;
  }
  Json& objOpen(const char* k) {
    key(k);
    put('{');
    _first = true;
    return *this;
  }
  Json& objClose() {
    put('}');
    _first = false;
    return *this;
  }
  Json& arrOpen(const char* k) {
    key(k);
    put('[');
    _first = true;
    return *this;
  }
  Json& arrClose() {
    put(']');
    _first = false;
    return *this;
  }
  Json& elemObjOpen() {
    if (!_first) put(',');
    _first = true;
    put('{');
    return *this;
  }
  Json& elemObjClose() {
    put('}');
    _first = false;
    return *this;
  }
  const char* c_str() const { return _b; }
  size_t length() const { return _len; }
  bool ok() const { return !_over; }

 private:
  void put(char c) {
    if (_len + 1 < _cap) {
      _b[_len++] = c;
      _b[_len] = 0;
    } else {
      _over = true;
    }
  }
  void puts(const char* s) {
    while (*s) put(*s++);
  }
  void esc(const char* s) {
    for (; *s; ++s) {
      unsigned char c = (unsigned char)*s;
      if (c == '"' || c == '\\') {
        put('\\');
        put((char)c);
      } else if (c < 0x20) {
        char t[8];
        snprintf(t, sizeof t, "\\u%04x", c);
        puts(t);
      } else {
        put((char)c);
      }
    }
  }
  char* _b;
  size_t _cap, _len;
  bool _first, _over;
};

}  // namespace pmiu
