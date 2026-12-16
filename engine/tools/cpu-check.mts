// s-cpu acceptance check for the CPU backend (docs/engine-cpu.md, r-hw-cpu). A test client, not on the engine path:
// it runs the Amu-built CPU binaries on this host and compares what they produce with the E4 record
// (bench/results/2026-12-16-e4-serve/raw/results.json): the engine oracle's greedy tokens (the Metal E2 gate program
// on the same prompt ids) and llama.cpp's prompt ids on the same GGUF. Writes raw data under --out/<platform>/ and
// SHA-256 sums of every file under --out.
//
//   gate:  node engine/tools/cpu-check.mts gate --bin kusanagi-cpu-gate --model M.gguf --out DIR [--jobs 7] [--cases a,b]
//          WASI (s-wasm-wasi): --bin WASMTIME --wasm kusanagi-cpu-gate.wasm; the module runs as
//          `WASMTIME run --dir ROOT::. MODULE --model model.gguf --digest model.sha256 ...` with ROOT = OUT/wasm32-wasi/root
//          holding a hard link to the model and the digest file (the module's only preopened directory); ROOT is
//          removed after the run, so the record and its sums hold only the run's output
//   serve: node engine/tools/cpu-check.mts serve --bin kusanagi-serve-cpu --model M.gguf --out DIR [--port 18434]
//          [--cases a,b] [--stream a,b]
//   sums:  node engine/tools/cpu-check.mts sums --out DIR   (rewrite DIR/SHA256SUMS, after merging hosts' records)
//
// gate runs the plain greedy decode of each case's prompt ids for as many steps as the oracle has tokens. serve starts
// the CPU server on loopback, sends each case to /v1 (not streamed; streamed too for the --stream cases) and reads
// the prompt ids and greedy ids the server logs. On a host with a network, run serve in a namespace with loopback
// only (Linux: unshare -rn, then bring lo up).
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, openSync } from "node:fs";
import { request } from "node:http";
import { cpus, totalmem, loadavg, platform, arch } from "node:os";
import { join, resolve, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const PIN = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"; // unsloth/Qwen3.5-4B-GGUF @ e87f176
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const [mode, ...argv] = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
function fail(m: string): never { console.error(`cpu-check: ${m}`); process.exit(2); }
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
// sums of every file under DIR but SHA256SUMS, sorted
function sums(d: string) {
  const walk = (x: string): string[] => readdirSync(x).flatMap((f) => (statSync(join(x, f)).isDirectory() ? walk(join(x, f)) : [join(x, f)]));
  const files = walk(d).map((f) => relative(d, f)).filter((f) => f !== "SHA256SUMS").sort();
  writeFileSync(join(d, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(d, f)))}  ${f}`).join("\n") + "\n");
}
if (mode === "sums") { sums(resolve(opt("out") ?? fail("--out"))); process.exit(0); }
if (mode !== "gate" && mode !== "serve") fail("usage: cpu-check.mts gate|serve|sums --bin BIN --model GGUF --out DIR ...");
const bin = resolve(opt("bin") ?? fail("--bin"));
const model = resolve(opt("model") ?? fail("--model"));
const out = resolve(opt("out") ?? fail("--out"));
const wasm = opt("wasm") ? resolve(opt("wasm")!) : null;
if (wasm && mode !== "gate") fail("--wasm is for gate only (WASI preview 1 has no sockets)");
const plat = wasm ? "wasm32-wasi" : `${arch() === "arm64" ? "aarch64" : arch() === "x64" ? "x86_64" : arch()}-${platform() === "darwin" ? "macos" : platform()}`;
const dir = join(out, plat);
mkdirSync(dir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const ids = (s: string, tag: string) => s.trim().slice(tag.length).trim().split(/\s+/).filter(Boolean).map(Number);

const e4 = JSON.parse(readFileSync(join(repo, "bench/results/2026-12-16-e4-serve/raw/results.json"), "utf8"));
const only = opt("cases")?.split(",");
const cases: any[] = e4.cases.filter((c: any) => !only || only.includes(c.name));
if (cases.length === 0) fail("no cases");

const digestFile = join(dir, "model.sha256");
writeFileSync(digestFile, PIN);
const have = await new Promise<string>((ok, no) => { const h = createHash("sha256"); createReadStream(model).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", no); });
if (have !== PIN) fail(`model digest ${have} is not the pinned ${PIN}`);
const host = { platform: plat, os: `${arch()}-${platform()}`, cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(), loadavgStart: loadavg(), node: process.version, date: new Date().toISOString(), binSha256: sha(readFileSync(bin)), ...(wasm ? { wasmSha256: sha(readFileSync(wasm)) } : {}) };
// the WASI module's preopened directory: the model (a hard link, never a copy) and its digest file
const root = join(dir, "root");
if (wasm) {
  mkdirSync(root, { recursive: true });
  if (!existsSync(join(root, "model.gguf"))) linkSync(model, join(root, "model.gguf"));
  writeFileSync(join(root, "model.sha256"), PIN);
}
// the gate's arguments, and the command that runs it
const gateArgs = (rest: string[]) => wasm
  ? ["run", "--dir", `${root}::.`, wasm, "--model", "model.gguf", "--digest", "model.sha256", ...rest]
  : ["--model", model, "--digest", digestFile, ...rest];

function run(args: string[], errPath: string): Promise<number> {
  return new Promise((ok) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", openSync(errPath, "w")] });
    p.on("exit", (code) => ok(code ?? -1));
  });
}

let rows: any[] = [];
if (mode === "gate") {
  const jobs = Number(opt("jobs", "1"));
  const queue = [...cases];
  const t0 = Date.now();
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const prompt: number[] = c.serverLog.stream.prompt;
      const want: number[] = c.oracle.greedy;
      const err = join(dir, `gate-${c.name}.stderr.txt`);
      const code = await run(gateArgs(["--ids", prompt.join(","), "--steps", String(want.length)]), err);
      const log = readFileSync(err, "utf8").split("\n");
      const got = ids(log.find((l) => l.startsWith("greedy ")) ?? "greedy", "greedy");
      const ns = /cpu-ns .*prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)/.exec(log.find((l) => l.startsWith("cpu-ns")) ?? "");
      rows.push({
        name: c.name, exit: code, promptTokens: prompt.length, steps: want.length, greedy: got,
        equalsEngineOracle: eq(got, want),
        promptIdsEqualLlama: eq(prompt, c.llama.prompt),
        promptNs: ns ? Number(ns[2]) : null, decodeSteps: ns ? Number(ns[3]) : null, decodeNs: ns ? Number(ns[4]) : null,
      });
      console.error(`${c.name}: ${eq(got, want) ? "equal" : "DIFFERENT"} (${got.length}/${want.length})`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
  rows.sort((a, b) => cases.findIndex((c) => c.name === a.name) - cases.findIndex((c) => c.name === b.name));
  writeFileSync(join(dir, "gate.json"), JSON.stringify({ host: { ...host, jobs, wallMs: Date.now() - t0, loadavgEnd: loadavg() }, rows }, null, 2) + "\n");
} else {
  const port = Number(opt("port", "18434"));
  if ([8788, 18230, 18236, 18237, 18497].includes(port)) fail(`port ${port} belongs to the live fleet`);
  const streamed = (opt("stream") ?? "").split(",").filter(Boolean);
  const srvLog = join(dir, "serve.stderr.txt");
  const srv: ChildProcess = spawn(bin, ["--model", model, "--digest", digestFile, "--port", String(port)], { stdio: ["ignore", "ignore", openSync(srvLog, "w")] });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (srv.exitCode !== null) fail(`server exited: ${readFileSync(srvLog, "utf8")}`);
    if (i > 2400) fail("no answer from the server");
    try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* not yet */ }
    await sleep(500);
  }
  const lastReqNo = () => { const m = [...readFileSync(srvLog, "utf8").matchAll(/^serve-req (\d+) /gm)]; return m.length ? Number(m[m.length - 1][1]) : 0; };
  async function reqLog(after: number) {
    for (;;) {
      const lines = readFileSync(srvLog, "utf8").split("\n");
      const k = lines.findIndex((l) => { const m = /^serve-req (\d+) /.exec(l); return m !== null && Number(m[1]) > after; });
      if (k >= 0 && lines.length > k + 3) {
        const want = Number(/completion-tokens (\d+)/.exec(lines[k])![1]);
        const r = { line: lines[k], prompt: ids(lines[k + 1], "prompt-ids"), greedy: ids(lines[k + 2], "greedy") };
        if (r.greedy.length === want) return r;
      }
      if (srv.exitCode !== null) fail("server exited");
      await sleep(200);
    }
  }
  const body = (c: any, stream: boolean) => c.kind === "completion"
    ? { model: "qwen3.5-4b", prompt: c.prompt, max_tokens: c.maxTokens, stream }
    : { model: "qwen3.5-4b", messages: c.messages, max_tokens: c.maxTokens, stream, chat_template_kwargs: { enable_thinking: c.think } };
  const route = (c: any) => (c.kind === "completion" ? "/v1/completions" : "/v1/chat/completions");
  const ask = async (c: any, stream: boolean) => {
    const b0 = lastReqNo();
    const t0 = performance.now();
    // node:http, not fetch: a CPU request can take longer than fetch's 300 s headers timeout
    const r = await post(`${route(c)}`, JSON.stringify(body(c, stream)));
    const ct = r.contentType;
    const text = r.text;
    const ms = performance.now() - t0;
    let content = "";
    if (stream) {
      for (const ev of text.split("\n\n")) {
        if (!ev.startsWith("data: ") || ev === "data: [DONE]") continue;
        const ch = JSON.parse(ev.slice(6)).choices?.[0];
        content += (ch?.text ?? "") + (ch?.delta?.content ?? "") + (ch?.delta?.reasoning_content ?? "");
      }
    } else {
      const ch = JSON.parse(text).choices[0];
      content = ch.text ?? ((ch.message.reasoning_content ?? "") + (ch.message.content ?? ""));
    }
    return { status: r.status, contentType: ct, ms, content, done: stream ? text.includes("data: [DONE]") : null, log: await reqLog(b0), raw: text };
  };
  const post = (path: string, data: string) => new Promise<{ status: number; contentType: string | null; text: string }>((ok, no) => {
    const q = request({ host: "127.0.0.1", port, path, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d));
      res.on("end", () => ok({ status: res.statusCode ?? 0, contentType: (res.headers["content-type"] as string) ?? null, text: Buffer.concat(parts).toString("utf8") }));
      res.on("error", no);
    });
    q.on("error", no);
    q.end(data);
  });
  const models = await (await fetch(`${base}/v1/models`)).json();
  const results: any[] = [];
  for (const c of cases) {
    const n = await ask(c, false);
    const s = streamed.includes(c.name) ? await ask(c, true) : null;
    results.push({ name: c.name, nonStream: n, stream: s });
    const st = n.log;
    rows.push({
      name: c.name, route: route(c), status: n.status,
      promptTokens: st.prompt.length, completionTokens: st.greedy.length,
      promptIdsEqualLlama: eq(st.prompt, c.llama.prompt),
      equalsEngineOracle: eq(st.greedy, c.oracle.greedy),
      contentEqualsE4: n.content === (c.kind === "completion" ? c.nonStream.json.choices[0].text
        : (c.nonStream.json.choices[0].message.reasoning_content ?? "") + (c.nonStream.json.choices[0].message.content ?? "")),
      streamEqualsNonStream: s ? eq(s.log.greedy, st.greedy) && s.content === n.content && s.done === true && s.contentType === "text/event-stream" : null,
      ms: n.ms,
    });
    console.error(`${c.name}: prompt ${rows.at(-1).promptIdsEqualLlama ? "equal" : "DIFFERENT"}, greedy ${rows.at(-1).equalsEngineOracle ? "equal" : "DIFFERENT"}`);
  }
  srv.kill("SIGTERM");
  await sleep(500);
  writeFileSync(join(dir, "serve.json"), JSON.stringify({ host: { ...host, port, loadavgEnd: loadavg() }, models, results, rows }, null, 2) + "\n");
}

if (wasm) rmSync(root, { recursive: true, force: true });
sums(out);
const ok = rows.every((r) => r.equalsEngineOracle && r.promptIdsEqualLlama && r.streamEqualsNonStream !== false && (r.exit ?? 0) === 0 && (r.status ?? 200) === 200);
console.log(JSON.stringify(rows.map(({ greedy, ...r }) => r), null, 2));
process.exit(ok ? 0 : 1);
