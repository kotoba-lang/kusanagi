// s-wasm-browser acceptance (docs/engine-browser.md): runs an Amu wasm32-wasi build of the engine in headless Chrome
// (engine/web/kusanagi.html + engine/web/host.js: WASI in a Worker, WebGPU through the host's "gpu" file) and compares
// its greedy tokens with the E4 record's engine oracle, as cpu-check.mts does for the CPU builds. A test client, not
// on the engine path. Chrome runs headless with the DevTools protocol on a pipe (no port); the page is a local file,
// and the files reach it through DOM.setFileInputFiles (disk-backed File objects: the model is never copied).
//
//   gate:  node engine/tools/browser-check.mts gate --chrome CHROME --wasm kusanagi-gate-wg.wasm --model M.gguf
//          --wgsl DIR (eng-K.wgsl) --out OUT [--cases a,b] [--jobs N] [--amu-rev REV]
//   writes OUT/raw (gate.json, each case's stderr) and OUT/SHA256SUMS; `sums` rewrites the sums after a README is added
//   probe: node engine/tools/browser-check.mts probe --chrome CHROME --wasm W.wasm [--file PATH ...] [--webgpu] -- ARGS
//   sums:  node engine/tools/browser-check.mts sums --out DIR
// On a host with a network run it in a namespace with loopback only (Linux: unshare -n).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, mkdtempSync, rmSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { cpus, loadavg, tmpdir, totalmem } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PIN = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4";
const [mode, ...rest] = process.argv.slice(2);
const dd = rest.indexOf("--");
const argv = dd >= 0 ? rest.slice(0, dd) : rest, tail = dd >= 0 ? rest.slice(dd + 1) : [];
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const opts = (k: string) => argv.flatMap((a, i) => (a === `--${k}` ? [argv[i + 1]] : []));
function fail(m: string): never { console.error(`browser-check: ${m}`); process.exit(2); }
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
function sums(d: string) {
  const walk = (x: string): string[] => readdirSync(x).flatMap((f) => (statSync(join(x, f)).isDirectory() ? walk(join(x, f)) : [join(x, f)]));
  const files = walk(d).map((f) => relative(d, f)).filter((f) => f !== "SHA256SUMS").sort();
  writeFileSync(join(d, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(d, f)))}  ${f}`).join("\n") + "\n");
}
if (mode === "sums") { sums(resolve(opt("out") ?? fail("--out"))); process.exit(0); }
if (mode !== "gate" && mode !== "probe") fail("usage: browser-check.mts gate|probe|sums ...");
const chrome = resolve(opt("chrome") ?? fail("--chrome CHROME"));
const wasm = resolve(opt("wasm") ?? fail("--wasm MODULE"));
const FLAGS = ["--headless", "--no-sandbox", "--remote-debugging-pipe", "--enable-unsafe-webgpu", "--enable-features=Vulkan",
  "--use-angle=vulkan", "--use-vulkan=native", "--ignore-gpu-blocklist"];

/** one run of the module in a fresh browser: the files (absolute paths) under the preopened directory, argv after the program name */
export async function runPage(files: string[], args: string[], webgpu: boolean, profile: string) {
  const b = spawn(chrome, [...FLAGS, `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let buf = "", seq = 0;
  const waiting = new Map<number, (m: any) => void>();
  (b.stdio[4] as any).on("data", (d: Buffer) => {
    buf += d.toString();
    for (let i; (i = buf.indexOf("\0")) >= 0; buf = buf.slice(i + 1)) {
      const m = JSON.parse(buf.slice(0, i));
      if (m.id && waiting.has(m.id)) { waiting.get(m.id)!(m); waiting.delete(m.id); }
    }
  });
  const send = (method: string, params: any = {}, sessionId?: string) => new Promise<any>((ok) => {
    const id = ++seq; waiting.set(id, ok);
    (b.stdio[3] as any).write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  });
  try {
    const t = await send("Target.createTarget", { url: "file://" + join(repo, "engine/web/kusanagi.html") });
    const s = (await send("Target.attachToTarget", { targetId: t.result.targetId, flatten: true })).result.sessionId;
    for (let n = 0; ; n++) {
      const r = await send("Runtime.evaluate", { expression: "typeof run", returnByValue: true }, s);
      if (r.result?.result?.value === "function") break;
      if (n > 300) throw new Error("the page did not load");
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const doc = (await send("DOM.getDocument", {}, s)).result.root.nodeId;
    const node = async (sel: string) => (await send("DOM.querySelector", { nodeId: doc, selector: sel }, s)).result.nodeId;
    await send("DOM.setFileInputFiles", { nodeId: await node("#wasm"), files: [wasm] }, s);
    await send("DOM.setFileInputFiles", { nodeId: await node("#files"), files }, s);
    const host = readFileSync(join(repo, "engine/web/host.js"), "utf8");
    const r = await send("Runtime.evaluate", { expression: `run(${JSON.stringify(host)}, ${JSON.stringify([basename(wasm), ...args])}, ${webgpu})`, awaitPromise: true, returnByValue: true }, s);
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
    return r.result.result.value as { status: number; stdout: string; stderr: string; adapter: any; ms: number };
  } finally { b.kill(); }
}

if (mode === "probe") {
  const r = await runPage(opts("file").map((f) => resolve(f)), tail, argv.includes("--webgpu"), opt("profile", "/tmp/kusanagi-browser-probe")!);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.status === 0 ? 0 : 1);
}

// ---- gate ----------------------------------------------------------------------------------------------------------
const model = resolve(opt("model") ?? fail("--model"));
const wgsl = resolve(opt("wgsl") ?? fail("--wgsl DIR"));
const out = resolve(opt("out") ?? fail("--out"));
const dir = join(out, "raw");
const work = mkdtempSync(join(tmpdir(), "kusanagi-browser-"));
mkdirSync(dir, { recursive: true });
const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const e4 = JSON.parse(readFileSync(join(repo, "bench/results/2026-12-16-e4-serve/raw/results.json"), "utf8"));
const only = opt("cases")?.split(",");
const cases: any[] = e4.cases.filter((c: any) => !only || only.includes(c.name));
if (cases.length === 0) fail("no cases");
const have = await new Promise<string>((ok, no) => { const h = createHash("sha256"); createReadStream(model).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", no); });
if (have !== PIN) fail(`model digest ${have} is not the pinned ${PIN}`);
// the preopened directory's files: the model (its own path; the page names files by their basename), the digest, the kernels
const files = join(work, "files");
mkdirSync(files, { recursive: true });
writeFileSync(join(files, "model.sha256"), PIN);
if (basename(model) !== "model.gguf") fail("--model must be named model.gguf (the page names a file by its basename): link it");
const kernels = readdirSync(wgsl).filter((f) => /^eng-\d+\.wgsl$/.test(f)).sort();
const list = [model, join(files, "model.sha256"), ...kernels.map((f) => join(wgsl, f))];
const host = { platform: "wasm32-browser", os: `${process.arch}-${process.platform}`, cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(),
  loadavgStart: loadavg(), node: process.version, date: new Date().toISOString(), chrome: spawnSync(chrome, ["--version"], { encoding: "utf8" }).stdout.trim(),
  chromeSha256: sha(readFileSync(chrome)), wasmSha256: sha(readFileSync(wasm)), wasmBytes: statSync(wasm).size, amuRev: opt("amu-rev", "unrecorded"),
  oracleSha256: sha(readFileSync(join(repo, "bench/results/2026-12-16-e4-serve/raw/results.json"))), modelSha256: have,
  sources: Object.fromEntries(["engine/run-wg.kotoba", "engine/gpu/webgpu/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba",
    "engine/plat/wasi/kusanagi/engine/plat.kotoba", "engine/web/host.js", "engine/web/kusanagi.html", "engine/tools/browser-check.mts"].map((f) => [f, sha(readFileSync(join(repo, f)))])), wgsl: Object.fromEntries(kernels.map((f) => [f, sha(readFileSync(join(wgsl, f)))])) };
const jobs = Number(opt("jobs", "1"));
const TIE = 0.01;
const f32 = (k: number) => { const x = Buffer.alloc(4); x.writeUInt32LE(k >= 0 ? k : (0x80000000 | -k) >>> 0); return x.readFloatLE(0); };
let adapter: any = null;
const t0 = Date.now();
async function runCase(c: any, slot: number) {
  const prompt: number[] = c.serverLog.stream.prompt, want: number[] = c.oracle.greedy;
  const argsOf = (mg: number) => ["--model", "model.gguf", "--digest", "model.sha256", "--wgsl", ".", "--ids", prompt.join(","), "--steps", String(want.length), "--margins", String(mg)];
  const r = await runPage(list, argsOf(0), true, join(work, `profile-${slot}`));
  adapter = r.adapter ?? adapter;
  writeFileSync(join(dir, `gate-${c.name}.stderr.txt`), r.stderr);
  const got = (r.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const ns = /^q35vk-ns prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)$/m.exec(r.stderr);
  const k = got.findIndex((t, i) => t !== want[i]);
  const row: any = { name: c.name, exit: r.status, promptTokens: prompt.length, steps: want.length, greedy: got, equalsEngineOracle: r.status === 0 && eq(got, want),
    oraclePrefix: k < 0 ? got.length : k, promptIdsEqualLlama: eq(prompt, c.llama.prompt), promptNs: ns ? Number(ns[2]) : null,
    decodeSteps: ns ? Number(ns[3]) : null, decodeNs: ns ? Number(ns[4]) : null, pageMs: r.ms };
  if (!row.equalsEngineOracle && r.status === 0 && k >= 0) {
    // the pick that departs: the two largest logits of a run that stops there (MARGINS 1)
    const m = await runPage(list, [...argsOf(1).slice(0, 9), String(k + 1), "--margins", "1"], true, join(work, `profile-${slot}`));
    writeFileSync(join(dir, `margins-${c.name}.stderr.txt`), m.stderr);
    const t = [...m.stderr.matchAll(/^top2 (\d+) (\d+) (-?\d+) (\d+) (-?\d+)$/gm)].at(-1);
    if (t) {
      const first = Number(t[2]), second = Number(t[4]), fl = f32(Number(t[3])), sl = f32(Number(t[5]));
      row.divergence = { step: k, pos: Number(t[1]), engine: first, engineLogit: fl, oracle: want[k], secondId: second, secondLogit: sl, margin: fl - sl,
        nearTie: first === got[k] && second === want[k] && fl - sl < TIE };
    }
  }
  console.error(`${c.name}: ${row.equalsEngineOracle ? "equal" : "DIFFERENT"} (${got.length}/${want.length}) exit ${r.status}${row.divergence ? ` near-tie ${row.divergence.nearTie} margin ${row.divergence.margin}` : ""}`);
  return row;
}
const rows: any[] = new Array(cases.length);
let next = 0;
await Promise.all(Array.from({ length: Math.min(jobs, cases.length) }, async (_, slot) => {
  for (let i; (i = next++) < cases.length; ) rows[i] = await runCase(cases[i], slot);
}));
writeFileSync(join(dir, "gate.json"), JSON.stringify({ host: { ...host, adapter, wallMs: Date.now() - t0, loadavgEnd: loadavg() }, rows }, null, 2) + "\n");
rmSync(work, { recursive: true, force: true });
sums(out);
// equal, or a near-tie at the departing pick (the Vulkan route's rule: vulkan-check.mts)
const ok = rows.every((r) => r.exit === 0 && r.promptIdsEqualLlama && (r.equalsEngineOracle || r.divergence?.nearTie === true));
console.log(JSON.stringify(rows.map(({ greedy, ...r }) => r), null, 2));
process.exit(ok ? 0 : 1);
