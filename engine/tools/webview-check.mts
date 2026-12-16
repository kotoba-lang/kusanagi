// s-webview (docs/engine-browser.md): the browser build (engine/web, an Amu wasm32-wasi module of the engine) inside
// Android System WebView on an Android VM, through `adb`. A test client, not on the engine path. It serves engine/web,
// the module and the files on a loopback port of this host (Range requests; nothing is uploaded to the device), maps
// the port into the device (`adb reverse`, removed afterwards), opens kusanagi.html?job=... in the WebView shell
// (org.chromium.webview_shell), and takes the page's result from a POST. The page is then on http://127.0.0.1, a
// secure context, so WebGPU and Workers are available as far as the WebView gives them.
//
//   probe: node engine/tools/webview-check.mts probe --serial S --wasm W.wasm [--port 18511] [--file PATH ...] [--webgpu] -- ARGS
//   gate:  node engine/tools/webview-check.mts gate --serial S --wasm kusanagi-run-wg.wasm --model model.gguf --wgsl DIR
//          --out OUT [--cases a,b] [--port 18511] [--amu-rev REV]
//   sums:  node engine/tools/webview-check.mts sums --out DIR
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, createReadStream, mkdirSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PIN = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4";
const ORACLE = "bench/results/2026-12-16-e4-serve/raw/results.json";
const [mode, ...rest] = process.argv.slice(2);
const dd = rest.indexOf("--");
const argv = dd >= 0 ? rest.slice(0, dd) : rest, tail = dd >= 0 ? rest.slice(dd + 1) : [];
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const opts = (k: string) => argv.flatMap((a, i) => (a === `--${k}` ? [argv[i + 1]] : []));
function fail(m: string): never { console.error(`webview-check: ${m}`); process.exit(2); }
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
function sums(d: string) {
  const walk = (x: string): string[] => readdirSync(x).flatMap((f) => (statSync(join(x, f)).isDirectory() ? walk(join(x, f)) : [join(x, f)]));
  const files = walk(d).map((f) => relative(d, f)).filter((f) => f !== "SHA256SUMS").sort();
  writeFileSync(join(d, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(d, f)))}  ${f}`).join("\n") + "\n");
}
if (mode === "sums") { sums(resolve(opt("out") ?? fail("--out"))); process.exit(0); }
if (mode !== "gate" && mode !== "probe") fail("usage: webview-check.mts gate|probe|sums ...");
const serial = opt("serial") ?? fail("--serial (adb)");
const port = Number(opt("port", "18511"));
if (port === 8788) fail("port 8788 is not this tool's");
const wasm = resolve(opt("wasm") ?? fail("--wasm MODULE"));
const adb = (...a: string[]) => spawnSync("adb", ["-s", serial, ...a], { encoding: "utf8", timeout: 60_000 });
const sh = (c: string) => adb("shell", c).stdout.trim();

/** one run of the module in the device's WebView: files (absolute paths) by their basenames, args after the program name */
export async function runWebView(files: string[], args: string[], webgpu: boolean, timeoutMs = 3_600_000) {
  const token = randomBytes(12).toString("hex");
  const byName = new Map(files.map((f) => [basename(f), f]));
  let done: (r: any) => void;
  const result = new Promise<any>((ok) => { done = ok; });
  const job = { wasm: `/${token}/module.wasm`, argv: [basename(wasm), ...args], webgpu, result: `/${token}/result`,
    files: [...byName].map(([name, p]) => ({ name, url: `/${token}/f/${encodeURIComponent(name)}`, size: statSync(p).size })) };
  const srv = createServer((q, s) => {
    const u = decodeURIComponent((q.url ?? "").split("?")[0]);
    const send = (code: number, body: Buffer | string, type = "application/octet-stream") => { s.writeHead(code, { "content-type": type, "cache-control": "no-store" }); s.end(body); };
    if (u === "/kusanagi.html" || u === "/host.js") return send(200, readFileSync(join(repo, "engine/web", u.slice(1))), u.endsWith(".js") ? "text/javascript" : "text/html");
    if (!u.startsWith(`/${token}/`)) return send(404, "");
    const k = u.slice(token.length + 2);
    if (k === "job.json") return send(200, JSON.stringify(job), "application/json");
    if (k === "module.wasm") return send(200, readFileSync(wasm), "application/wasm");
    if (k === "result" && q.method === "POST") {
      const parts: Buffer[] = [];
      q.on("data", (d) => parts.push(d)).on("end", () => { send(200, "ok"); done(JSON.parse(Buffer.concat(parts).toString("utf8"))); });
      return;
    }
    if (k.startsWith("f/")) {
      const p = byName.get(k.slice(2));
      if (!p) return send(404, "");
      const size = statSync(p).size;
      const m = /bytes=(\d+)-(\d+)?/.exec(String(q.headers.range ?? ""));
      const a = m ? Number(m[1]) : 0, b = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      s.writeHead(m ? 206 : 200, { "content-type": "application/octet-stream", "content-length": String(b - a + 1), "accept-ranges": "bytes",
        ...(m ? { "content-range": `bytes ${a}-${b}/${size}` } : {}), "cache-control": "no-store" });
      if (b < a) return s.end();
      return void createReadStream(p, { start: a, end: b }).pipe(s);
    }
    send(404, "");
  });
  await new Promise<void>((ok) => srv.listen(port, "127.0.0.1", ok));
  const rv = adb("reverse", `tcp:${port}`, `tcp:${port}`);
  if (rv.status !== 0) { srv.close(); throw new Error(`adb reverse: ${rv.stderr}`); }
  try {
    sh("am force-stop org.chromium.webview_shell");
    const url = `http://127.0.0.1:${port}/kusanagi.html?job=/${token}/job.json`;
    const st = adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-n", "org.chromium.webview_shell/.WebViewBrowserActivity", "-d", `'${url}'`);
    if (st.status !== 0) throw new Error(`am start: ${st.stdout}${st.stderr}`);
    const t = setTimeout(() => done({ status: -3, stdout: "", stderr: "webview-check: timed out\n", adapter: null, ms: timeoutMs }), timeoutMs);
    const r = await result;
    clearTimeout(t);
    return r as { status: number; stdout: string; stderr: string; adapter: any; ms: number; userAgent?: string };
  } finally {
    sh("am force-stop org.chromium.webview_shell");
    adb("reverse", "--remove", `tcp:${port}`);
    srv.closeAllConnections();
    srv.close();
  }
}

function device() {
  const p = (k: string) => sh(`getprop ${k}`);
  const wv = /\(com\.android\.webview, ([^)]+)\)/.exec(sh("dumpsys webviewupdate"))?.[1] ?? "unknown";
  return { serial, release: p("ro.build.version.release"), model: p("ro.product.model"), product: p("ro.build.product"), fingerprint: p("ro.build.fingerprint"),
    abi: p("ro.product.cpu.abi"), egl: p("ro.hardware.egl"), vulkan: p("ro.hardware.vulkan"), webview: wv,
    memTotalKb: Number(/MemTotal:\s+(\d+)/.exec(sh("cat /proc/meminfo"))?.[1] ?? 0) };
}

if (mode === "probe") {
  const r = await runWebView(opts("file").map((f) => resolve(f)), tail, argv.includes("--webgpu"));
  console.log(JSON.stringify({ device: device(), ...r }, null, 2));
  process.exit(r.status === 0 ? 0 : 1);
}

// ---- gate: the E4 cases, as browser-check.mts gate does in headless Chrome -------------------------------------
const model = resolve(opt("model") ?? fail("--model"));
if (basename(model) !== "model.gguf") fail("--model must be named model.gguf: link it");
const wgsl = resolve(opt("wgsl") ?? fail("--wgsl DIR"));
const out = resolve(opt("out") ?? fail("--out"));
const raw = join(out, "raw");
mkdirSync(raw, { recursive: true });
const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const e4 = JSON.parse(readFileSync(join(repo, ORACLE), "utf8"));
const only = opt("cases")?.split(",");
const cases: any[] = e4.cases.filter((c: any) => !only || only.includes(c.name));
const h = createHash("sha256"), fd = openSync(model, "r"), buf = Buffer.allocUnsafe(1 << 24);
for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) h.update(buf.subarray(0, n));
closeSync(fd);
if (h.digest("hex") !== PIN) fail("the model is not the pinned file");
const digest = join(raw, "model.sha256");
writeFileSync(digest, PIN);
const kernels = readdirSync(wgsl).filter((f) => /^eng-\d+\.wgsl$/.test(f)).sort();
const list = [model, digest, ...kernels.map((f) => join(wgsl, f))];
const host = { platform: "android-webview", device: device(), date: new Date().toISOString(), amuRev: opt("amu-rev", "unrecorded"),
  wasmSha256: sha(readFileSync(wasm)), wasmBytes: statSync(wasm).size, oracleSha256: sha(readFileSync(join(repo, ORACLE))), modelSha256: PIN,
  wgsl: Object.fromEntries(kernels.map((f) => [f, sha(readFileSync(join(wgsl, f)))])),
  sources: Object.fromEntries(["engine/run-wg.kotoba", "engine/gpu/webgpu/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba",
    "engine/plat/wasi/kusanagi/engine/plat.kotoba", "engine/web/host.js", "engine/web/kusanagi.html", "engine/tools/webview-check.mts"].map((f) => [f, sha(readFileSync(join(repo, f)))])) };
const rows: any[] = [];
let adapter: any = null, userAgent = "";
for (const c of cases) {
  const prompt: number[] = c.serverLog.stream.prompt, want: number[] = c.oracle.greedy;
  const r = await runWebView(list, ["--model", "model.gguf", "--digest", "model.sha256", "--wgsl", ".", "--ids", prompt.join(","), "--steps", String(want.length)], true);
  adapter = r.adapter ?? adapter; userAgent = r.userAgent ?? userAgent;
  writeFileSync(join(raw, `gate-${c.name}.stderr.txt`), r.stderr);
  const got = (r.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const ns = /^q35vk-ns prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)$/m.exec(r.stderr);
  const k = got.findIndex((t, i) => t !== want[i]);
  rows.push({ name: c.name, exit: r.status, promptTokens: prompt.length, steps: want.length, greedy: got, equalsEngineOracle: r.status === 0 && eq(got, want),
    oraclePrefix: k < 0 ? got.length : k, promptIdsEqualLlama: eq(prompt, c.llama.prompt), promptNs: ns ? Number(ns[2]) : null,
    decodeSteps: ns ? Number(ns[3]) : null, decodeNs: ns ? Number(ns[4]) : null, pageMs: r.ms });
  console.error(`${c.name}: ${rows.at(-1).equalsEngineOracle ? "equal" : "DIFFERENT"} (${got.length}/${want.length}) exit ${r.status}`);
}
writeFileSync(join(raw, "gate.json"), JSON.stringify({ host: { ...host, adapter, userAgent }, rows }, null, 2) + "\n");
sums(out);
console.log(JSON.stringify(rows.map(({ greedy, ...r }) => r), null, 2));
process.exit(rows.every((r) => r.equalsEngineOracle && r.promptIdsEqualLlama) ? 0 : 1);
