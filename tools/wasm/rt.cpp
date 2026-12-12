// Runtime minimal pentru nucleul firmware compilat in WebAssembly (fara libc).
// Doar ce foloseste codul din firmware/PiaggioMIU: mem*/str*, strtol, toupper, snprintf (%d %u %x %X %s %c).
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>

extern "C" {

void* memcpy(void* d, const void* s, size_t n) {
  unsigned char* a = (unsigned char*)d;
  const unsigned char* b = (const unsigned char*)s;
  while (n--) *a++ = *b++;
  return d;
}

void* memmove(void* d, const void* s, size_t n) {
  unsigned char* a = (unsigned char*)d;
  const unsigned char* b = (const unsigned char*)s;
  if (a == b || n == 0) return d;
  if (a < b) {
    while (n--) *a++ = *b++;
  } else {
    a += n;
    b += n;
    while (n--) *--a = *--b;
  }
  return d;
}

void* memset(void* d, int c, size_t n) {
  unsigned char* a = (unsigned char*)d;
  while (n--) *a++ = (unsigned char)c;
  return d;
}

int memcmp(const void* x, const void* y, size_t n) {
  const unsigned char* a = (const unsigned char*)x;
  const unsigned char* b = (const unsigned char*)y;
  for (; n; n--, a++, b++)
    if (*a != *b) return *a < *b ? -1 : 1;
  return 0;
}

size_t strlen(const char* s) {
  size_t n = 0;
  while (s[n]) n++;
  return n;
}

int strcmp(const char* a, const char* b) {
  while (*a && *a == *b) a++, b++;
  return (unsigned char)*a - (unsigned char)*b;
}

int strncmp(const char* a, const char* b, size_t n) {
  for (; n; n--, a++, b++) {
    if (*a != *b) return (unsigned char)*a - (unsigned char)*b;
    if (!*a) return 0;
  }
  return 0;
}

char* strcpy(char* d, const char* s) {
  char* r = d;
  while ((*d++ = *s++)) {
  }
  return r;
}

char* strncpy(char* d, const char* s, size_t n) {
  size_t i = 0;
  for (; i < n && s[i]; i++) d[i] = s[i];
  for (; i < n; i++) d[i] = 0;
  return d;
}

char* strchr(const char* s, int c) {
  for (;; s++) {
    if (*s == (char)c) return (char*)s;
    if (!*s) return nullptr;
  }
}

static bool inSet(char c, const char* set) {
  for (; *set; set++)
    if (*set == c) return true;
  return false;
}

char* strtok_r(char* s, const char* delim, char** save) {
  if (!s) s = *save;
  if (!s) return nullptr;
  while (*s && inSet(*s, delim)) s++;
  if (!*s) {
    *save = s;
    return nullptr;
  }
  char* tok = s;
  while (*s && !inSet(*s, delim)) s++;
  if (*s) *s++ = 0;
  *save = s;
  return tok;
}

int toupper(int c) { return (c >= 'a' && c <= 'z') ? c - 32 : c; }
int tolower(int c) { return (c >= 'A' && c <= 'Z') ? c + 32 : c; }
int isspace(int c) { return c == ' ' || (c >= 9 && c <= 13); }
int isdigit(int c) { return c >= '0' && c <= '9'; }
int isxdigit(int c) { return isdigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'); }
int abs(int v) { return v < 0 ? -v : v; }

long strtol(const char* s, char** end, int base) {
  while (isspace(*s)) s++;
  bool neg = false;
  if (*s == '+' || *s == '-') neg = *s++ == '-';
  if ((base == 0 || base == 16) && s[0] == '0' && (s[1] == 'x' || s[1] == 'X')) {
    s += 2;
    base = 16;
  }
  if (base == 0) base = s[0] == '0' ? 8 : 10;
  long v = 0;
  for (;; s++) {
    int d;
    if (*s >= '0' && *s <= '9') d = *s - '0';
    else if (*s >= 'a' && *s <= 'z') d = *s - 'a' + 10;
    else if (*s >= 'A' && *s <= 'Z') d = *s - 'A' + 10;
    else break;
    if (d >= base) break;
    v = v * base + d;
  }
  if (end) *end = (char*)s;
  return neg ? -v : v;
}

struct Out {
  char* b;
  size_t cap, n;
  void put(char c) {
    if (n + 1 < cap) b[n] = c;
    n++;
  }
};

static void putNum(Out& o, unsigned long v, unsigned base, bool upper, bool neg, int width, bool zero, bool left) {
  char t[24];
  int k = 0;
  const char* dg = upper ? "0123456789ABCDEF" : "0123456789abcdef";
  do {
    t[k++] = dg[v % base];
    v /= base;
  } while (v);
  int len = k + (neg ? 1 : 0);
  if (!left && !zero)
    for (int i = len; i < width; i++) o.put(' ');
  if (neg) o.put('-');
  if (!left && zero)
    for (int i = len; i < width; i++) o.put('0');
  while (k) o.put(t[--k]);
  if (left)
    for (int i = len; i < width; i++) o.put(' ');
}

int vsnprintf(char* buf, size_t cap, const char* f, va_list ap) {
  Out o{buf, cap, 0};
  for (; *f; f++) {
    if (*f != '%') {
      o.put(*f);
      continue;
    }
    f++;
    bool zero = false, left = false;
    for (;; f++) {
      if (*f == '0') zero = true;
      else if (*f == '-') left = true;
      else break;
    }
    int width = 0;
    while (*f >= '0' && *f <= '9') width = width * 10 + (*f++ - '0');
    while (*f == 'l' || *f == 'h' || *f == 'z') f++;
    switch (*f) {
      case 'd':
      case 'i': {
        long v = va_arg(ap, long);
        bool neg = v < 0;
        putNum(o, neg ? (unsigned long)(-v) : (unsigned long)v, 10, false, neg, width, zero, left);
        break;
      }
      case 'u': putNum(o, va_arg(ap, unsigned long), 10, false, false, width, zero, left); break;
      case 'x': putNum(o, va_arg(ap, unsigned long), 16, false, false, width, zero, left); break;
      case 'X': putNum(o, va_arg(ap, unsigned long), 16, true, false, width, zero, left); break;
      case 'c': o.put((char)va_arg(ap, int)); break;
      case 's': {
        const char* s = va_arg(ap, const char*);
        if (!s) s = "(null)";
        int len = (int)strlen(s);
        if (!left)
          for (int i = len; i < width; i++) o.put(' ');
        while (*s) o.put(*s++);
        if (left)
          for (int i = len; i < width; i++) o.put(' ');
        break;
      }
      case '%': o.put('%'); break;
      case 0: f--; break;
      default: o.put('%'); o.put(*f); break;
    }
  }
  if (cap) buf[o.n < cap ? o.n : cap - 1] = 0;
  return (int)o.n;
}

int snprintf(char* buf, size_t cap, const char* fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  int r = vsnprintf(buf, cap, fmt, ap);
  va_end(ap);
  return r;
}

// Runtime C++ (fara exceptii/RTTI): obiectele sunt create cu placement new in memorie statica.
void __cxa_pure_virtual() { __builtin_trap(); }
// Destructorii obiectelor globale nu ruleaza niciodata (modulul traieste cat pagina).
int __cxa_atexit(void (*)(void*), void*, void*) { return 0; }
void* __dso_handle = nullptr;

}  // extern "C"

void operator delete(void*) noexcept {}
void operator delete(void*, unsigned long) noexcept {}
