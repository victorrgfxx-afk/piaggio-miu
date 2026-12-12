#!/usr/bin/env bash
# Compileaza nucleul firmware Piaggio MIU (Diag + simulator) in WebAssembly pentru modul DEMO al aplicatiei.
# Cerinte: clang >= 15 si wasm-ld (pachetele clang + lld). Utilizare: tools/wasm/build.sh [iesire.wasm]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
fw="$here/../../firmware/PiaggioMIU"
out="${1:-$here/../../docs/wasm/piaggio_miu.wasm}"
mkdir -p "$(dirname "$out")"
cxx="${CXX:-clang++}"
"$cxx" --target=wasm32 -O2 -std=c++17 -ffreestanding -fno-builtin -nostdlib -nostdlibinc \
  -isystem "$here/shim" -I "$fw" -fno-exceptions -fno-rtti -fno-threadsafe-statics -fvisibility=hidden \
  -Wall -Wextra -Wno-unused-parameter \
  -Wl,--no-entry -Wl,--strip-all -Wl,--allow-undefined-file="$here/imports.txt" -Wl,-z,stack-size=131072 \
  -o "$out" "$here/rt.cpp" "$here/demo.cpp" "$fw/diag.cpp" "$fw/kline.cpp" "$fw/ecusim.cpp" "$fw/transport.cpp"
chmod 644 "$out"
echo "wasm: $out ($(wc -c <"$out") octeti)"
