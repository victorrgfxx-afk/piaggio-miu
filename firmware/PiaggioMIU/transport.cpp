#include "transport.h"

namespace pmiu {

const char* trText(int code) {
  switch (code) {
    case TR_TIMEOUT: return "timeout";
    case TR_CHECKSUM: return "checksum";
    case TR_ECHO: return "echo";
    case TR_OVERFLOW: return "overflow";
    case TR_NOLINK: return "nolink";
    case TR_FORMAT: return "format";
    case TR_BUS: return "bus";
    default: return code >= 0 ? "ok" : "error";
  }
}

}  // namespace pmiu
