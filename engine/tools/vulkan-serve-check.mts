// s-vulkan acceptance check of kusanagi-serve-vk, the server with the Vulkan backend (docs/engine-vulkan.md). A test
// client, not on the engine path: on an x86_64 Linux host with a Vulkan driver (gad: RADV) it builds kusanagi-serve-vk
// and kusanagi-run-vk with Amu selfhost route B2 (vulkan-build.mts), starts the server on a loopback test port and
// sends it the E4 record's seven requests (bench/results/2026-12-16-e4-serve), each streamed (SSE) and not streamed:
//   * the prompt ids the server logged must equal the E4 record's (the engine's tokenizer and chat template);
//   * its tokens must equal the Metal engine's greedy oracle, or depart only at a near-tie: kusanagi-run-vk is run on
//     the logged prompt ids up to the first differing pick with MARGINS 1, and the two picks must be the two largest
//     logits there, closer than TIE (counted apart from the equal cases);
//   * every stream must equal its non-streamed answer and end with [DONE];
//   * the error replies of the E4 record (bad JSON, unknown model, no messages, too long, unknown route);
//   * the serving process: no child processes, no libc.so.6 or ld-linux mapped, bound to 127.0.0.1 only;
// then gate-chat streamed --rounds times, for the timings. Writes raw data, a summary and SHA-256 sums into --out.
//
//   node engine/tools/vulkan-serve-check.mts --amu AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan-serve [--port 18451] [--rounds 3] [--amu-rev REV]
//
// On an Android device attached over adb (vulkan-android.mts; r-hw-vulkan on the 7735HS) add the options of
// vulkan-check.mts (--android SERIAL --inventory ... --device-id ... --device-model ...): after the inventory check the
// server runs on the device, bound to its 127.0.0.1:PORT, reached through `adb forward` from the build host's same port;
// the process facts are the device's (/proc/PID/maps: no bionic libc.so or linker64 mapped, the HAL mapped; listening
// sockets from /proc/net/tcp).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, totalmem, release, hostname } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENV, MODEL_SHA256, ORACLE, TIE, builder, device, divergence, fail, fileSha, margins, pin, repo, sha } from "./vulkan-build.mts";
import { Android, androidOptions } from "./vulkan-android.mts";

const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const amu = resolve(opt("amu") ?? fail("--amu"));
const A = androidOptions(opt);
const model = A ? A.model : resolve(opt("model") ?? fail("--model"));
const out = resolve(opt("out") ?? fail("--out"));
const port = Number(opt("port", "18451"));
const rounds = Number(opt("rounds", "3"));
const amuRev = opt("amu-rev", "unrecorded");
if (process.platform !== "linux" || process.arch !== "x64") fail("an x86_64 Linux host");
if ([8788, 18230, 18236, 18237, 18497, 18434].includes(port)) fail(`port ${port} is the fleet's or the default; the check uses its own`);
export const SOURCES = ["engine/serve-vk.kotoba", "engine/plat/linux-vk/kusanagi/engine/plat.kotoba", "engine/gpu/vulkan/kusanagi/engine/vk.kotoba",
  "engine/src/kusanagi/engine/model/q35vk.kotoba", "engine/src/kusanagi/engine/srv/serve.kotoba", "engine/src/kusanagi/engine/srv/tok.kotoba",
  "engine/src/kusanagi/engine/srv/chat.kotoba", "engine/src/kusanagi/engine/base.kotoba"];

if (existsSync(out)) fail(`${out} exists`);
const art = join(out, "artifacts");
mkdirSync(join(out, "raw"), { recursive: true });
mkdirSync(art);
const droid = A ? new Android(A.serial, A.dir, { MESA_SHADER_CACHE_DISABLE: "true" }) : null;
const identity = droid ? droid.checkInventory(A!.inventory, A!.deviceId) : null;
const modelSha = droid ? MODEL_SHA256 : fileSha(model);
if (modelSha !== MODEL_SHA256) fail(`the model's sha256 is ${modelSha}, not the pin`);
const digest = join(art, "model.sha256");
writeFileSync(digest, MODEL_SHA256 + "\n");
const B = builder(amu, art);
const srvB = B.image("engine/serve-vk.kotoba", ["engine/src", "engine/gpu/vulkan", "engine/plat/linux-vk", "engine"], "kusanagi-serve-vk");
const runB = B.image("engine/run-vk.kotoba", ["engine/src", "engine/gpu/vulkan", "engine"], "kusanagi-run-vk");
writeFileSync(join(out, "raw/flatten.stdout"), srvB.flatten);
const spv = B.modules();
const devLog = `${A?.dir}/serve.stderr.txt`;
if (droid) {
  droid.clean();
  droid.sh(`mkdir -p ${A!.dir}`);
  droid.push(srvB.img, "755"); droid.push(runB.img, "755"); droid.push(digest); droid.push(spv.dir);
  droid.existing(model, model, MODEL_SHA256);
  if (droid.sh(`cat /proc/net/tcp /proc/net/tcp6`).includes(`:${port.toString(16).toUpperCase().padStart(4, "0")} `)) fail(`port ${port} is in use on the device`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const srvLog = join(out, "raw", "serve.stderr.txt");
const srvArgs = ["--model", model, "--digest", digest, "--spv", spv.dir, "--port", String(port)];
const srv = droid ? null : spawn(srvB.img, srvArgs, { env: ENV, stdio: ["ignore", "ignore", openSync(srvLog, "w")] });
const devPid = droid ? droid.start(srvB.img, srvArgs, devLog) : 0;
if (droid) droid.forward(port, port);
const pid = droid ? devPid : srv!.pid!;
const readSrvLog = () => droid ? droid.sh(`cat ${devLog}`, true) : readFileSync(srvLog, "utf8");
const alive = () => droid ? droid.sh(`kill -0 ${devPid} && echo up`, true).includes("up") : srv!.exitCode === null;
const base = `http://127.0.0.1:${port}`;
for (let i = 0; ; i++) {
  if (!alive()) fail(`server exited: ${readSrvLog().slice(-600)}`);
  try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* not yet */ }
  if (i > 1200) fail("no answer from the server");
  await sleep(500);
}
// the serving process: its children, its mapped objects, its listening sockets
const maps = droid ? droid.sh(`cat /proc/${pid}/maps`) : readFileSync(`/proc/${pid}/maps`, "utf8");
const mapped = (needle: string) => maps.split("\n").filter((l) => l.includes(needle)).length;
const children = droid ? droid.sh("ps -A -o PID=,PPID=").split("\n").map((l) => l.trim().split(/\s+/)).filter((c) => c[1] === String(pid)).map((c) => c[0]).join("\n")
  : spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.trim();
// the device's listening TCP sockets owned by the server's uid that use the port (from /proc/net/tcp: st 0A is LISTEN)
const hexAddr = (h: string) => { const [a, p] = h.split(":"); return `${[6, 4, 2, 0].map((i) => parseInt(a.slice(i, i + 2), 16)).join(".")}:${parseInt(p, 16)}`; };
const listen = droid ? droid.sh("cat /proc/net/tcp").split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c[3] === "0A" && parseInt(c[1]?.split(":")[1] ?? "0", 16) === port).map((c) => `LISTEN ${hexAddr(c[1])}`)
  : spawnSync("ss", ["-ltnpH"], { encoding: "utf8" }).stdout.split("\n").filter((l) => l.includes(`pid=${pid},`));
const processInfo = droid
  ? { children: children === "" ? [] : children.split("\n"), maps: { "libc.so.6": mapped("libc.so.6"), "ld-linux": mapped("ld-linux"), "bionic libc.so": mapped("/libc.so"), linker64: mapped("linker64"),
      libvulkan: mapped("vulkan."), radeon: mapped("vulkan.radeon.so") }, listen }
  : { children: children === "" ? [] : children.split("\n"), maps: { "libc.so.6": mapped("libc.so.6"), "ld-linux": mapped("ld-linux"), libvulkan: mapped("libvulkan"), radeon: mapped("vulkan_radeon") }, listen };

async function sse(url: string, body: unknown) {
  const t0 = performance.now();
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ct = r.headers.get("content-type");
  const dec = new TextDecoder();
  let buf = "", content = "", reasoning = "", id: string | null = null, first = -1, finish: string | null = null, usage: unknown = null, done = false, chunks = 0;
  for await (const part of r.body as AsyncIterable<Uint8Array>) {
    buf += dec.decode(part, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!ev.startsWith("data: ")) continue;
      const d = ev.slice(6);
      if (d === "[DONE]") { done = true; continue; }
      const j = JSON.parse(d); chunks++;
      if (id === null && typeof j.id === "string") id = j.id;
      if (j.usage) usage = j.usage;
      const ch = j.choices?.[0];
      if (!ch) continue;
      const delta = ch.delta ?? {};
      if (typeof ch.text === "string") delta.content = ch.text;
      const txt = (delta.content ?? "") + (delta.reasoning_content ?? "");
      if (txt.length > 0 && first < 0) first = performance.now() - t0;
      content += delta.content ?? ""; reasoning += delta.reasoning_content ?? "";
      if (ch.finish_reason) finish = ch.finish_reason;
    }
  }
  return { status: r.status, contentType: ct, id, content, reasoning, finish, usage, done, chunks, clientTtftMs: first, clientTotalMs: performance.now() - t0 };
}
async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
}
// the server's log record of the first request numbered above after (written after the reply; wait until complete)
async function reqLog(after: number) {
  const ids = (s: string, tag: string) => s.trim().slice(tag.length).trim().split(/\s+/).filter(Boolean).map(Number);
  for (let t = 0; t < 400; t++) {
    const lines = readSrvLog().split("\n");
    const k = lines.findIndex((l) => { const m = /^serve-req (\d+) /.exec(l); return m !== null && Number(m[1]) > after; });
    if (k >= 0 && lines.length > k + 3) {
      const want = Number(/completion-tokens (\d+)/.exec(lines[k])![1]);
      const r = { line: lines[k], prompt: ids(lines[k + 1], "prompt-ids"), greedy: ids(lines[k + 2], "greedy"),
        ttftNs: Number(/ttft-ns (\d+)/.exec(lines[k])?.[1]), decodeNs: Number(/decode-ns (\d+)/.exec(lines[k])?.[1]) };
      if (r.greedy.length === want) return r;
    }
    await sleep(50);
  }
  fail(`no complete log record after request ${after}`);
}
const lastReqNo = () => { const m = [...readSrvLog().matchAll(/^serve-req (\d+) /gm)]; return m.length ? Number(m[m.length - 1][1]) : 0; };

const e4 = JSON.parse(readFileSync(join(repo, ORACLE), "utf8"));
type P = { name: string; kind: string; prompt?: string; think: boolean; maxTokens: number; messages: unknown[]; ids: number[]; oracle: number[] };
const prompts: P[] = e4.cases.map((c: any) => ({ name: c.name, kind: c.kind, prompt: c.prompt, think: c.think, maxTokens: c.maxTokens, messages: c.messages, ids: c.llama.prompt, oracle: c.oracle.greedy }));
const reqBody = (p: P, stream: boolean) => p.kind === "completion"
  ? { model: "qwen3.5-4b", prompt: p.prompt, max_tokens: p.maxTokens, stream, stream_options: stream ? { include_usage: true } : undefined }
  : { model: "qwen3.5-4b", messages: p.messages, max_tokens: p.maxTokens, stream, stream_options: stream ? { include_usage: true } : undefined, chat_template_kwargs: { enable_thinking: p.think } };
const route = (p: P) => (p.kind === "completion" ? "/v1/completions" : "/v1/chat/completions");

const api = {
  models: await (await fetch(`${base}/v1/models`)).json(),
  errors: {
    badJson: (await post(`${base}/v1/chat/completions`, "{")).status,
    wrongModel: (await post(`${base}/v1/chat/completions`, { model: "nope", messages: [{ role: "user", content: "x" }] })).status,
    noMessages: (await post(`${base}/v1/chat/completions`, { messages: [] })).status,
    tooLong: (await post(`${base}/v1/chat/completions`, { messages: [{ role: "user", content: "word ".repeat(700) }] })).status,
    notFound: (await fetch(`${base}/v1/nothing`)).status,
  },
};
const expectErr = { badJson: 400, wrongModel: 404, noMessages: 400, tooLong: 400, notFound: 404 };
const e4Errors = Object.fromEntries(Object.entries(e4.api?.errors ?? {}).map(([k, v]: [string, any]) => [k, v.status]));
const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const cases: any[] = [];
for (const p of prompts) {
  const b0 = lastReqNo();
  const s = await sse(`${base}${route(p)}`, reqBody(p, true));
  const ls = await reqLog(b0);
  const b1 = Number(/^serve-req (\d+)/.exec(ls.line)![1]);
  const n = await post(`${base}${route(p)}`, reqBody(p, false));
  const ln = await reqLog(b1);
  const msg = p.kind === "completion" ? { content: n.json.choices[0].text, reasoning_content: "" } : n.json.choices[0].message;
  const k = ls.greedy.findIndex((t, i) => t !== p.oracle[i]);
  const equalsOracle = eq(ls.greedy, p.oracle);
  cases.push({ name: p.name, kind: p.kind, stream: s, nonStream: n, serverLog: { stream: ls, nonStream: ln }, equalsOracle,
    oraclePrefix: k < 0 ? ls.greedy.length : k, promptIdsEqualE4: eq(ls.prompt, p.ids),
    streamEqualsNonStream: eq(ls.greedy, ln.greedy) && s.content === (msg.content ?? "") && s.reasoning === (msg.reasoning_content ?? ""),
    streamDone: s.done && s.contentType === "text/event-stream" });
  console.log(`${p.name}: ${equalsOracle ? "equal" : `departs at ${k}`}`);
}
// timings: gate-chat streamed, rounds times
const gate = prompts.find((p) => p.name === "gate-chat") ?? fail("no gate-chat case");
const timing: any[] = [];
for (let r = 0; r < rounds; r++) {
  const b0 = lastReqNo();
  const s = await sse(`${base}${route(gate)}`, reqBody(gate, true));
  const l = await reqLog(b0);
  timing.push({ round: r + 1, clientTtftMs: s.clientTtftMs, clientTotalMs: s.clientTotalMs, ttftNs: l.ttftNs, decodeNs: l.decodeNs, decodeSteps: l.greedy.length - 1, equalsOracle: eq(l.greedy, gate.oracle) });
}
if (droid) { writeFileSync(srvLog, readSrvLog()); droid.sh(`kill ${devPid}`, true); droid.unforward(port); } else srv!.kill("SIGTERM");
await sleep(500);
// near-ties: the margins of the first differing pick, on the prompt ids the server logged
for (const c of cases) {
  if (c.equalsOracle) continue;
  const p = prompts.find((x) => x.name === c.name)!;
  const m = margins(runB.img, model, digest, spv.dir, c.serverLog.stream.prompt, c.oraclePrefix + 1, 16, droid ?? undefined);
  writeFileSync(join(out, `raw/${c.name}-margins.stderr`), m.stderr);
  c.divergence = divergence(m, p.oracle, c.serverLog.stream.greedy, c.oraclePrefix);
  console.log(`${c.name}: ${c.divergence.nearTie ? "near-tie divergence" : "DIFFERS"} margin ${c.divergence.margin}`);
}
const dv = droid ? { device: `/vendor/lib64/hw/vulkan.${identity!.vulkanHal}.so (${identity!.cpu})`, driver: "the Android Vulkan HAL through amu route B2" } : device();
if (droid) droid.clean();
const checks = {
  oracle: cases.every((c) => c.equalsOracle || (c.divergence?.nearTie && c.divergence.prefixEqual)),
  promptIds: cases.every((c) => c.promptIdsEqualE4),
  stream: cases.every((c) => c.streamEqualsNonStream && c.streamDone),
  errors: Object.entries(expectErr).every(([k, v]) => (api.errors as any)[k] === v),
  errorsEqualE4: Object.entries(api.errors).every(([k, v]) => e4Errors[k] === undefined || e4Errors[k] === v),
  process: processInfo.children.length === 0 && processInfo.maps["libc.so.6"] === 0 && processInfo.maps["ld-linux"] === 0 && processInfo.maps.libvulkan > 0
    && (!droid || ((processInfo.maps as any)["bionic libc.so"] === 0 && (processInfo.maps as any).linker64 === 0))
    && processInfo.listen.length === 1 && processInfo.listen[0].includes(`127.0.0.1:${port}`),
  timing: timing.every((t) => t.equalsOracle),
};
const ok = Object.values(checks).every(Boolean);
const raw = {
  host: droid ? { buildHost: { hostname: hostname(), kernel: release() }, device: { deviceId: A!.deviceId, ...identity, ...dv } }
    : { hostname: hostname(), kernel: release(), cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(), ...dv },
  environment: droid ? { MESA_SHADER_CACHE_DISABLE: "true" } : ENV, port, model: { path: model, sha256: modelSha }, oracle: { path: ORACLE, sha256: sha(readFileSync(join(repo, ORACLE))) },
  amu: { rev: amuRev, compiler: B.compiler(), sources: B.sources() },
  sources: Object.fromEntries(SOURCES.map((f) => [f, pin(join(repo, f))])),
  harness: { "engine/tools/vulkan-serve-check.mts": pin(fileURLToPath(import.meta.url)), "engine/tools/vulkan-build.mts": pin(join(repo, "engine/tools/vulkan-build.mts")),
    "engine/tools/vulkan-android.mts": pin(join(repo, "engine/tools/vulkan-android.mts")) },
  image: srvB.image, unit: srvB.unit, runImage: runB.image, modules: spv.pins, process: processInfo, api, cases, timing,
};
writeFileSync(join(out, "raw/results.json"), JSON.stringify(raw, null, 1) + "\n");
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const dec = timing.map((t) => t.decodeNs / t.decodeSteps), ttft = timing.map((t) => t.ttftNs);
const summary = {
  status: ok ? "PASS_S_VULKAN_SERVE" : "FAIL_S_VULKAN_SERVE", device: dv.device, tie: TIE, checks,
  equal: cases.filter((c) => c.equalsOracle).length, nearTie: cases.filter((c) => c.divergence?.nearTie).length,
  cases: cases.map((c) => ({ name: c.name, kind: c.kind, promptTokens: c.serverLog.stream.prompt.length, completionTokens: c.serverLog.stream.greedy.length, finish: c.stream.finish,
    equalsOracle: c.equalsOracle, oraclePrefix: c.oraclePrefix, divergence: c.divergence ?? null, promptIdsEqualE4: c.promptIdsEqualE4, streamEqualsNonStream: c.streamEqualsNonStream, streamDone: c.streamDone })),
  gateChat: { rounds, decodeNsPerToken: { median: med(dec), min: Math.min(...dec), max: Math.max(...dec) }, ttftNs: { median: med(ttft), min: Math.min(...ttft), max: Math.max(...ttft) } },
};
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 1) + "\n");
rmSync(art, { recursive: true });
const files = ["summary.json", ...readdirSync(join(out, "raw")).sort().map((f) => `raw/${f}`)];
writeFileSync(join(out, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(out, f)))}  ${f}`).join("\n") + "\n");
console.log(summary.status, JSON.stringify(checks), JSON.stringify(summary.gateChat));
process.exit(ok ? 0 : 1);
