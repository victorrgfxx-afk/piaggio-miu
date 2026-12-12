// Nucleul firmware-ului (Diag + simulator MIU) compilat in WebAssembly: aceleasi comenzi si aceleasi
// linii JSON ca ESP32-ul real. Folosit de modul DEMO al aplicatiei si de testele automate (Node).

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function loadDemoCore(source, opts = {}) {
  let nowFn = opts.now || (() => performance.now());
  const imports = {
    env: {
      now_ms: () => nowFn(),
      expf: Math.exp,
      sinf: Math.sin,
      fmodf: (x, y) => x % y,
    },
  };
  let instance;
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    ({ instance } = await WebAssembly.instantiate(source, imports));
  } else {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`demo: ${res.status} la incarcarea ${source}`);
    if (WebAssembly.instantiateStreaming && (res.headers.get('content-type') || '').includes('wasm')) {
      ({ instance } = await WebAssembly.instantiateStreaming(res, imports));
    } else {
      ({ instance } = await WebAssembly.instantiate(await res.arrayBuffer(), imports));
    }
  }
  const x = instance.exports;
  x.pd_init();
  const inPtr = x.pd_inbuf();
  const inCap = x.pd_inbuf_size();

  function drain() {
    const n = x.pd_out_len();
    if (!n) return [];
    const bytes = new Uint8Array(x.memory.buffer, x.pd_out_ptr(), n);
    const text = dec.decode(bytes.slice());
    x.pd_out_clear();
    return text.split('\n').filter(Boolean);
  }

  return {
    command(line) {
      const b = enc.encode(String(line));
      const n = Math.min(b.length, inCap - 1);
      new Uint8Array(x.memory.buffer, inPtr, n).set(b.subarray(0, n));
      x.pd_command(n);
      return drain();
    },
    service() {
      x.pd_service();
      return drain();
    },
    ahead: () => x.pd_ahead(),
    polling: () => x.pd_polling() === 1,
    connected: () => x.pd_connected() === 1,
    dropped: () => x.pd_dropped(),
    setNow(fn) {
      nowFn = fn;
    },
  };
}
