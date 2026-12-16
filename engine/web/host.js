// The browser host of an Amu `--target wasm32-wasi` module (s-wasm-browser, docs/engine-browser.md): a dedicated
// Worker that gives the module wasi_snapshot_preview1 (the ten imports Amu's runtime uses, amu ADR 0414) over the
// files the page hands it, and WebGPU through one more file, "gpu".
//
// Files: the page posts File objects (picked or set by the test harness), or {name, url, size} records of files a
// loopback server gives with Range requests (a WebView, which has no file picker the harness can fill: webview-check);
// path_open finds them by name under the one preopened directory, fd_pread reads a byte range (FileReaderSync, or a
// synchronous Range request: no copy of the whole file), fd_filestat_get gives the size. Nothing is writable; stdout
// and stderr go back to the page as text.
//
// "gpu": a write is one command record (little-endian u32 words, word 0 the opcode); a command that has an answer
// (open, upload, run, read) leaves it for the next read of the fd. fd_read is a WebAssembly.Suspending import (JSPI),
// so the module waits for the GPU in place:
//   1 OPEN wlen(lo,hi) alen(lo,hi)            W, A and P buffers                         answer: 8 bytes, 0
//   2 PIPE k, then the WGSL text's bytes      the compute pipeline of kernel id k        answer: 8 bytes, 0
//   3 UPLOAD fd off(lo,hi) len(lo,hi) dst(lo,hi)  the file's bytes [off, off + len) into W at dst   answer: 8 bytes, 0
//   4 BEGIN                                   start a command list
//   5 DISP k gx gy P[16]                      one dispatch with its P record (a dynamic offset into P)
//   6 RUN                                     one compute pass of the list, submitted; waits   answer: 8 bytes, 0
//   7 ZERO off(lo,hi) len(lo,hi)              clear A bytes [off, off + len)
//   8 READ off(lo,hi) len(lo,hi)              A bytes [off, off + len)                   answer: those bytes
// The bindings are the engine's kernel ABI: 0 W (read-only storage), 1 A (storage), 2 P (read-only storage, 64 bytes
// at a dynamic offset of 256 i). Every dispatch of a list is in one compute pass, which orders their storage accesses.
"use strict";
const PSTRIDE = 256, PMAX = 2048, GPU_FD = 100;
let mem = null, nextFd = 4, files = {}, fds = {}, args = [], gpu = null, reply = null, out = { 1: "", 2: "" };
const u8 = () => new Uint8Array(mem.buffer), dv = () => new DataView(mem.buffer);
const post = (m) => self.postMessage(m);
const enc = new TextEncoder(), dec = new TextDecoder(), sdec = { 1: new TextDecoder(), 2: new TextDecoder() };
class Exit extends Error { constructor(code) { super("exit " + code); this.code = code; } }
function flush(fd, all) {
  const s = out[fd], i = all ? s.length : s.lastIndexOf("\n") + 1;
  if (i > 0) { post({ kind: "out", fd, text: s.slice(0, i) }); out[fd] = s.slice(i); }
}
function iovs(p, n) { const d = dv(), r = []; for (let i = 0; i < n; i++) r.push([d.getUint32(p + 8 * i, true), d.getUint32(p + 8 * i + 4, true)]); return r; }
const n64 = (w, i) => w[i] + w[i + 1] * 4294967296;
// bytes [a, b) of a file: a File, or a {url, size} record read with a Range request
function bytesSync(file, a, b) {
  if (b > file.size) b = file.size;
  if (b <= a) return new Uint8Array(0);
  if (!file.url) return new Uint8Array(new FileReaderSync().readAsArrayBuffer(file.slice(a, b)));
  const x = new XMLHttpRequest();
  x.open("GET", file.url, false);
  x.responseType = "arraybuffer";
  x.setRequestHeader("Range", `bytes=${a}-${b - 1}`);
  x.send();
  if (x.status !== 206 && x.status !== 200) throw new Error(`range ${a}-${b} of ${file.name}: ${x.status}`);
  return new Uint8Array(x.response);
}
async function bytesAsync(file, a, b) {
  if (!file.url) return bytesSync(file, a, b);
  const r = await fetch(file.url, { headers: { Range: `bytes=${a}-${b - 1}` } });
  if (r.status !== 206 && r.status !== 200) throw new Error(`range ${a}-${b} of ${file.name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// ---- WebGPU ---------------------------------------------------------------------------------------------------
async function gpuInit() {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!ad) throw new Error("no WebGPU adapter");
  const dev = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  dev.lost.then((i) => post({ kind: "out", fd: 2, text: `webgpu device lost: ${i.message}\n` }));
  dev.onuncapturederror = (e) => post({ kind: "out", fd: 2, text: `webgpu error: ${e.error.message}\n` });
  gpu = { ad, dev, pipes: {}, list: [], pstage: new Uint32Array((PSTRIDE / 4) * PMAX) };
  return { vendor: ad.info.vendor, architecture: ad.info.architecture, description: ad.info.description };
}
function gpuCommand(b) {
  const w = new Uint32Array(b.buffer, b.byteOffset, b.byteLength >> 2), op = w[0], g = gpu, dev = g.dev;
  const ok = () => { reply = Promise.resolve(new Uint8Array(8)); };
  if (op === 1) {
    const wlen = n64(w, 1), alen = n64(w, 3);
    g.W = dev.createBuffer({ size: Math.ceil(wlen / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    g.A = dev.createBuffer({ size: Math.ceil(alen / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    g.P = dev.createBuffer({ size: PSTRIDE * PMAX, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    g.layout = dev.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage", hasDynamicOffset: true } }] });
    g.pl = dev.createPipelineLayout({ bindGroupLayouts: [g.layout] });
    g.bg = dev.createBindGroup({ layout: g.layout, entries: [{ binding: 0, resource: { buffer: g.W } }, { binding: 1, resource: { buffer: g.A } }, { binding: 2, resource: { buffer: g.P, size: 64 } }] });
    return ok();
  }
  if (op === 2) {
    const k = w[1], code = dec.decode(b.subarray(8));
    reply = (async () => {
      dev.pushErrorScope("validation");
      const m = dev.createShaderModule({ code });
      const info = await m.getCompilationInfo();
      g.pipes[k] = await dev.createComputePipelineAsync({ layout: g.pl, compute: { module: m, entryPoint: "main" } });
      const e = await dev.popErrorScope();
      if (e || info.messages.some((x) => x.type === "error")) throw new Error(`kernel ${k}: ${e ? e.message : info.messages.map((x) => x.message).join("; ")}`);
      return new Uint8Array(8);
    })();
    return;
  }
  if (op === 3) {
    const f = fds[w[1]], off = n64(w, 2), len = n64(w, 4), dst = n64(w, 6), CH = 64 << 20;
    reply = (async () => {
      for (let o = 0; o < len; o += CH) {
        const n = Math.min(CH, len - o);
        const chunk = await bytesAsync(f.file, off + o, off + o + n);
        if (chunk.length !== n) throw new Error("short read of " + f.name);
        dev.queue.writeBuffer(g.W, dst + o, chunk, 0, n & ~3);
        if (n & 3) { const t = new Uint8Array(4); t.set(chunk.subarray(n & ~3)); dev.queue.writeBuffer(g.W, dst + o + (n & ~3), t); }
        if ((o / CH) % 8 === 7) await dev.queue.onSubmittedWorkDone();
      }
      await dev.queue.onSubmittedWorkDone();
      return new Uint8Array(8);
    })();
    return;
  }
  if (op === 4) { g.list = []; return; }
  if (op === 5) {
    const i = g.list.length;
    if (i >= PMAX) throw new Error("too many dispatches in one list");
    if (!g.pipes[w[1]]) throw new Error("no pipeline for kernel " + w[1]);
    g.pstage.set(w.subarray(4, 20), i * (PSTRIDE / 4));
    g.list.push([w[1], w[2], w[3]]);
    return;
  }
  if (op === 6) {
    const n = g.list.length;
    if (n > 0) dev.queue.writeBuffer(g.P, 0, g.pstage, 0, n * (PSTRIDE / 4));
    const e = dev.createCommandEncoder(), c = e.beginComputePass();
    for (let i = 0; i < n; i++) { const [k, gx, gy] = g.list[i]; c.setPipeline(g.pipes[k]); c.setBindGroup(0, g.bg, [i * PSTRIDE]); c.dispatchWorkgroups(gx, gy, 1); }
    c.end();
    dev.queue.submit([e.finish()]);
    reply = dev.queue.onSubmittedWorkDone().then(() => new Uint8Array(8));
    return;
  }
  if (op === 7) { const e = dev.createCommandEncoder(); e.clearBuffer(g.A, n64(w, 1), n64(w, 3)); dev.queue.submit([e.finish()]); return; }
  if (op === 8) {
    const off = n64(w, 1), len = n64(w, 3), n = Math.ceil(len / 4) * 4;
    const rb = dev.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = dev.createCommandEncoder(); e.copyBufferToBuffer(g.A, off, rb, 0, n); dev.queue.submit([e.finish()]);
    reply = rb.mapAsync(GPUMapMode.READ).then(() => { const r = new Uint8Array(rb.getMappedRange().slice(0, len)); rb.destroy(); return r; });
    return;
  }
  throw new Error("unknown gpu command " + op);
}

// ---- wasi_snapshot_preview1 -----------------------------------------------------------------------------------
const E = { SUCCESS: 0, BADF: 8, INVAL: 28, IO: 29, NOENT: 44, NOTCAPABLE: 76 };
const wasi = {
  fd_write(fd, iov, n, nw) {
    const parts = iovs(iov, n).map(([p, l]) => u8().slice(p, p + l));
    const total = parts.reduce((s, x) => s + x.length, 0);
    if (fd === 1 || fd === 2) { out[fd] += sdec[fd].decode(concat(parts), { stream: true }); flush(fd, false); }
    else if (fd === GPU_FD) {
      try { gpuCommand(concat(parts)); } catch (e) { post({ kind: "out", fd: 2, text: "gpu: " + e.message + "\n" }); return E.IO; }
    } else return E.BADF;
    dv().setUint32(nw, total, true);
    return E.SUCCESS;
  },
  fd_read: new WebAssembly.Suspending(async (fd, iov, n, nr) => {
    if (fd !== GPU_FD) return E.BADF;
    let data;
    try { data = await (reply ?? Promise.resolve(new Uint8Array(0))); }
    catch (e) { post({ kind: "out", fd: 2, text: "gpu: " + e.message + "\n" }); reply = null; return E.IO; }
    reply = null;
    let k = 0;
    for (const [p, l] of iovs(iov, n)) { const m = Math.min(l, data.length - k); u8().set(data.subarray(k, k + m), p); k += m; }
    dv().setUint32(nr, k, true);
    return E.SUCCESS;
  }),
  fd_pread(fd, iov, n, off, nr) {
    const f = fds[fd];
    if (!f || !f.file) return E.BADF;
    let pos = Number(off), k = 0;
    for (const [p, l] of iovs(iov, n)) {
      const b = bytesSync(f.file, pos, pos + l);
      u8().set(b, p); k += b.length; pos += b.length;
      if (b.length < l) break;
    }
    dv().setUint32(nr, k, true);
    return E.SUCCESS;
  },
  path_open(dirfd, dirflags, path, plen, oflags, rb, ri, fdflags, fdout) {
    if (dirfd !== 3) return E.BADF;
    const name = dec.decode(u8().slice(path, path + plen)).replace(/^(\.\/)+/, "");
    if (name === "gpu") { if (!gpu) return E.NOENT; dv().setUint32(fdout, GPU_FD, true); return E.SUCCESS; }
    const file = files[name];
    if (!file) return E.NOENT;
    if (nextFd === GPU_FD) nextFd++;
    const fd = nextFd++;
    fds[fd] = { name, file };
    dv().setUint32(fdout, fd, true);
    return E.SUCCESS;
  },
  fd_close(fd) { if (fd === GPU_FD) return E.SUCCESS; if (!fds[fd]) return E.BADF; delete fds[fd]; return E.SUCCESS; },
  args_sizes_get(pc, pb) { const b = args.map((a) => enc.encode(a + "\0")); dv().setUint32(pc, args.length, true); dv().setUint32(pb, b.reduce((s, x) => s + x.length, 0), true); return E.SUCCESS; },
  args_get(pv, pb) {
    let p = pb;
    args.forEach((a, i) => { const b = enc.encode(a + "\0"); dv().setUint32(pv + 4 * i, p, true); u8().set(b, p); p += b.length; });
    return E.SUCCESS;
  },
  clock_time_get(id, prec, pt) { dv().setBigUint64(pt, BigInt(Math.round(performance.now() * 1e6)), true); return E.SUCCESS; },
  proc_exit(code) { throw new Exit(code); },
  fd_filestat_get(fd, p) {
    const f = fds[fd];
    if (!f) return E.BADF;
    const d = dv();
    for (let i = 0; i < 64; i += 8) d.setBigUint64(p + i, 0n, true);
    d.setUint8(p + 16, 4);
    d.setBigUint64(p + 32, BigInt(f.file.size), true);
    return E.SUCCESS;
  },
};
function concat(parts) { if (parts.length === 1) return parts[0]; const n = parts.reduce((s, x) => s + x.length, 0), r = new Uint8Array(n); let k = 0; for (const x of parts) { r.set(x, k); k += x.length; } return r; }

self.onmessage = async (ev) => {
  const { module, fileList, argv, webgpu } = ev.data;
  for (const f of fileList) files[f.name] = f;
  args = argv;
  let adapter = null, status;
  const t0 = performance.now();
  try {
    if (webgpu) adapter = await gpuInit();
    const inst = await WebAssembly.instantiate(await WebAssembly.compile(module), { wasi_snapshot_preview1: wasi });
    mem = inst.exports.memory;
    await WebAssembly.promising(inst.exports._start)();
    status = 0;
  } catch (e) {
    if (e instanceof Exit) status = e.code;
    else { out[2] += `host: ${e && e.stack || e}\n`; status = -1; }
  }
  flush(1, true); flush(2, true);
  post({ kind: "done", status, adapter, ms: performance.now() - t0 });
};
