// s-cli acceptance check for the kusanagi command line (docs/engine-cli.md, r-mm-cli).
// A test client, not on the engine path: it builds kusanagi and kusanagi-serve with bin/amu, then drives every
// command of the Amu-built kusanagi in a fresh KUSANAGI_HOME on a loopback test port and records what each printed,
// its exit code and the checks it passed. The model path is the acceptance: pull -> run -> rm on the pinned
// Qwen3.5-4B Q4_K_M (the only model the engine runs today). Writes raw data, a summary and SHA-256 sums into --out.
//
//   node engine/tools/cli-check.mts --amu ../amu --out bench/results/DATE-s-cli [--seed-blob Qwen3.5-4B-Q4_K_M.gguf] [--port 18444]
//
// --seed-blob places a copy-on-write clone of an already downloaded model file in the fresh store before `pull`, so
// pull takes its verify-only path (the digest is still checked) instead of downloading 2.7 GB again. Without it,
// pull downloads from the pinned HTTPS URL.
import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { cpus, tmpdir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PIN = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"; // unsloth/Qwen3.5-4B-GGUF @ e87f176
const MODEL = "qwen3.5:4b";
const FLEET_PORTS = [8788, 18230, 18236, 18237, 18497];
// a small public HTTPS file pinned by digest, for the library plug-in (KUSANAGI_LIBRARY) and the tamper refusal
const TINY_URL = "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/README.md";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
function fail(m: string): never { console.error(`cli-check: ${m}`); process.exit(2); }
const amu = resolve(opt("amu") ?? fail("--amu"));
const out = resolve(opt("out") ?? fail("--out"));
const seed = opt("seed-blob");
const port = Number(opt("port", "18444"));
if (FLEET_PORTS.includes(port) || port === 18434) fail(`port ${port} is the fleet's or the default; the check uses its own`);

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
mkdirSync(join(out, "raw"), { recursive: true });
const wk = realpathSync(mkdtempSync(join(tmpdir(), "kusanagi-cli-")));
const bin = join(wk, "bin");
mkdirSync(bin);

function compile(entry: string, outBin: string) {
  const r = spawnSync(join(amu, "bin/amu"), ["compile", entry, "--source-path", join(repo, "engine/src"), "--runtime-profile", "amu-program-metal", "-o", outBin], { cwd: repo, encoding: "utf8" });
  if (r.status !== 0) fail(`amu compile ${entry}: ${r.stderr}${r.stdout}`);
}
compile("engine/serve.kotoba", join(bin, "kusanagi-serve"));
compile("engine/cli.kotoba", join(bin, "kusanagi"));
const kusanagi = join(bin, "kusanagi");

const home = join(wk, "home");
const tinyBody = await (await fetch(TINY_URL)).arrayBuffer();
const tinyHex = sha(Buffer.from(tinyBody));
const lib = join(wk, "library.kotoba");
// $KUSANAGI_LIBRARY: more entries in the S-form of engine/library.kotoba (s-model-store)
const LIC = ' :license "apache-2.0" :license-url "https://huggingface.co/Qwen/Qwen3.5-4B/resolve/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE"';
writeFileSync(lib, [
  '(library "test"',
  `  (model "tiny:ok" :url "${TINY_URL}" :sha256 "${tinyHex}" :size ${tinyBody.byteLength}${LIC})`,
  `  (model "tiny:tampered" :url "${TINY_URL}" :sha256 "${"0".repeat(64)}" :size ${tinyBody.byteLength}${LIC})`,
  `  (model "tiny:plain" :url "http://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/README.md" :sha256 "${tinyHex}" :size ${tinyBody.byteLength}${LIC})`,
  `  (model "${MODEL}" :url "https://example.invalid/not-the-pinned-file" :sha256 "${"1".repeat(64)}" :size 1${LIC}))`, // a built-in name cannot be redefined
  "",
].join("\n"));
const env = { ...process.env, KUSANAGI_HOME: home, KUSANAGI_LIBRARY: lib, KUSANAGI_PORT: String(port) };
delete (env as Record<string, string | undefined>).KUSANAGI_MODELS;
delete (env as Record<string, string | undefined>).KUSANAGI_SERVE;

type Rec = { command: string; args: string[]; exit: number | null; stdout: string; stderr: string; ms: number; checks: Record<string, boolean> };
const records: Rec[] = [];
function k(args: string[], input?: string): SpawnSyncReturns<string> & { ms: number } {
  const t0 = Date.now();
  const r = spawnSync(kusanagi, args, { env, encoding: "utf8", input: input ?? "", timeout: 30 * 60_000 });
  return Object.assign(r, { ms: Date.now() - t0 });
}
function rec(command: string, args: string[], r: ReturnType<typeof k>, checks: Record<string, boolean>) {
  records.push({ command, args, exit: r.status, stdout: r.stdout, stderr: r.stderr, ms: r.ms, checks });
  const ok = Object.values(checks).every(Boolean);
  console.log(`${ok ? "ok  " : "FAIL"} ${command} ${args.join(" ")} (${r.ms} ms)${ok ? "" : " " + JSON.stringify(checks)}`);
}
const blobs = () => (existsSync(join(home, "models/blobs")) ? readdirSync(join(home, "models/blobs")) : []);
const listed = (stdout: string) => stdout.split("\n").slice(1).filter(Boolean).map((l) => l.split(/\s+/)[0]);
async function v1(content: string) {
  const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
    method: "POST",
    body: JSON.stringify({ model: MODEL, messages: [{ role: "user", content }], chat_template_kwargs: { enable_thinking: false } }),
  });
  return (await r.json()) as { choices: { message: { content: string } }[] };
}

// ---- help, version, errors ----
{ const r = k([]); rec("help", [], r, { exit0: r.status === 0, listsAll: ["serve", "show", "run", "stop", "pull", "list", "ps", "rm"].every((c) => r.stdout.includes(`  ${c} `)) }); }
{ const r = k(["--version"]); rec("version", ["--version"], r, { exit0: r.status === 0, text: /^kusanagi version is \d+\.\d+\.\d+\n$/.test(r.stdout) }); }
{ const r = k(["frobnicate"]); rec("unknown", ["frobnicate"], r, { exit1: r.status === 1, msg: r.stderr.includes('Error: unknown command "frobnicate"') }); }
{ const r = k(["show", "nothing:here"]); rec("show", ["nothing:here"], r, { exit1: r.status === 1, msg: r.stderr.includes("Error: model 'nothing:here' not found") }); }
{ const r = k(["pull", "Bad Name"]); rec("pull", ["Bad Name"], r, { exit1: r.status === 1, msg: r.stderr.includes("invalid model name") }); }

// ---- list / ps on an empty store ----
{ const r = k(["list"]); rec("list", [], r, { exit0: r.status === 0, header: r.stdout.startsWith("NAME") && r.stdout.includes("MODIFIED"), empty: listed(r.stdout).length === 0 }); }
{ const r = k(["ps"]); rec("ps", [], r, { exit0: r.status === 0, header: r.stdout.startsWith("NAME") && r.stdout.includes("PROCESSOR") && r.stdout.includes("UNTIL"), empty: listed(r.stdout).length === 0 }); }

// ---- pull refusals and the library plug-in ----
{ const r = k(["pull", "tiny:tampered"]); rec("pull", ["tiny:tampered"], r, { exit1: r.status === 1, digestMismatch: r.stderr.includes("digest mismatch"), noBlobLeft: blobs().length === 0 }); }
{ const r = k(["pull", "tiny:plain"]); rec("pull", ["tiny:plain"], r, { exit1: r.status === 1, refused: r.stderr.includes("not in the kusanagi library"), noBlobLeft: blobs().length === 0 }); }
{ const r = k(["pull", "tiny:ok"]); rec("pull", ["tiny:ok"], r, { exit0: r.status === 0, steps: ["pulling manifest", "verifying sha256 digest", "writing manifest", "success"].every((s) => r.stderr.includes(s)), blob: blobs().includes(`sha256-${tinyHex}`) }); }
{ const r = k(["ls"]); rec("list", ["(ls)"], r, { exit0: r.status === 0, listsTiny: listed(r.stdout).includes("tiny:ok"), id: r.stdout.includes(tinyHex.slice(0, 12)) }); }
{ const r = k(["show", "tiny:ok"]); rec("show", ["tiny:ok"], r, { exit0: r.status === 0, notGguf: r.stdout.includes("not GGUF") }); }
{ const r = k(["rm", "tiny:ok"]); rec("rm", ["tiny:ok"], r, { exit0: r.status === 0, msg: r.stdout === "deleted 'tiny:ok'\n", blobGone: blobs().length === 0 }); }

// ---- the acceptance: pull -> run -> rm on the pinned model ----
if (seed) {
  mkdirSync(join(home, "models/blobs"), { recursive: true });
  copyFileSync(resolve(seed), join(home, `models/blobs/sha256-${PIN}`), constants.COPYFILE_FICLONE);
}
let downloaded = !seed;
{
  const r = k(["pull", MODEL]);
  rec("pull", [MODEL], r, { exit0: r.status === 0, success: r.stderr.endsWith("success\n"), blob: blobs().includes(`sha256-${PIN}`), notRedefined: !r.stderr.includes("example.invalid") });
}
{
  const r = k(["show", MODEL]);
  rec("show", [MODEL], r, { exit0: r.status === 0, arch: /architecture\s+qwen35\n/.test(r.stdout), quant: /quantization\s+Q4_K_M\n/.test(r.stdout), thinking: r.stdout.includes("    thinking\n"), digest: r.stdout.includes(`sha256:${PIN}`) });
}
const prompt = "What is the capital of France? Answer in one word.";
let first = "";
{
  const r = k(["run", MODEL, prompt, "--think=false"]);
  first = r.stdout;
  rec("run", [MODEL, prompt, "--think=false"], r, { exit0: r.status === 0, answered: r.stdout.trim().length > 0, paris: /paris/i.test(r.stdout), startedServer: r.ms > 2000 });
}
{
  const direct = await v1(prompt);
  const content = direct.choices[0].message.content;
  records.push({ command: "v1-compare", args: [prompt], exit: 0, stdout: content, stderr: "", ms: 0, checks: { sameAsV1: first.trimEnd() === content.trimEnd() } });
  console.log(`${first.trimEnd() === content.trimEnd() ? "ok  " : "FAIL"} run output equals the non-streamed /v1 reply`);
}
{ const r = k(["ps"]); rec("ps", [], r, { exit0: r.status === 0, running: listed(r.stdout).includes(MODEL), port: r.stdout.includes(String(port)), gpu: r.stdout.includes("100% GPU") }); }
const tree = spawnSync("ps", ["-axo", "pid,ppid,comm"], { encoding: "utf8" }).stdout.split("\n").filter((l) => /kusanagi/.test(l));
{ const r = k(["run", MODEL, prompt, "--think=false"]); rec("run", [MODEL, prompt, "--think=false", "(server up)"], r, { exit0: r.status === 0, same: r.stdout === first }); }
{ const r = k(["run", MODEL, "--think=false", "--verbose"], prompt); rec("run", [MODEL, "--think=false", "--verbose", "(prompt on stdin)"], r, { exit0: r.status === 0, same: r.stdout === first, verbose: r.stderr.includes("eval count:") && r.stderr.includes("eval rate:") }); }
{ const r = k(["run", MODEL, "Say hello."]); rec("run", [MODEL, "Say hello.", "(thinking on)"], r, { exit0: r.status === 0, thinkingShown: r.stdout.startsWith("Thinking...\n") }); }
{ const r = k(["stop", MODEL]); rec("stop", [MODEL], r, { exit0: r.status === 0 }); }
{ const r = k(["ps"]); rec("ps", ["(after stop)"], r, { exit0: r.status === 0, empty: listed(r.stdout).length === 0 }); }
{ const r = k(["stop", MODEL]); rec("stop", [MODEL, "(not running)"], r, { exit1: r.status === 1, msg: r.stderr.includes(`couldn't find model "${MODEL}" to stop`) }); }

// ---- serve in the foreground, then stop it from another kusanagi ----
{
  const t0 = Date.now();
  const child = spawn(kusanagi, ["serve", MODEL], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  let up = false;
  for (let i = 0; i < 1200 && !up && child.exitCode === null; i++) {
    try { up = (await fetch(`http://127.0.0.1:${port}/health`)).ok; } catch { await sleep(500); }
  }
  const ps = k(["ps"]);
  const dup = k(["serve", MODEL]);
  const st = k(["stop", MODEL]);
  for (let i = 0; i < 100 && child.exitCode === null && child.signalCode === null; i++) await sleep(100);
  records.push({ command: "serve", args: [MODEL], exit: child.exitCode, stdout: log, stderr: "", ms: Date.now() - t0, checks: {
    healthy: up, listening: log.includes(`listening on http://127.0.0.1:${port}`), samePid: listed(ps.stdout).includes(MODEL),
    secondRefused: dup.status === 1 && dup.stderr.includes("address already in use"), stoppedByStop: st.status === 0 && child.signalCode === "SIGTERM",
  } });
  const ok = Object.values(records.at(-1)!.checks).every(Boolean);
  console.log(`${ok ? "ok  " : "FAIL"} serve ${MODEL} (foreground, stopped by kusanagi stop)${ok ? "" : " " + JSON.stringify(records.at(-1)!.checks)}`);
}
{ const r = k(["rm", MODEL]); rec("rm", [MODEL], r, { exit0: r.status === 0, msg: r.stdout === `deleted '${MODEL}'\n`, blobGone: !blobs().includes(`sha256-${PIN}`) }); }
{ const r = k(["list"]); rec("list", ["(after rm)"], r, { exit0: r.status === 0, empty: listed(r.stdout).length === 0 }); }

// ---- the binary ----
const otool = spawnSync("otool", ["-L", kusanagi], { encoding: "utf8" }).stdout;
const cliSha = sha(readFileSync(kusanagi));
const sources = ["engine/cli.kotoba", "engine/library.kotoba", ...readdirSync(join(repo, "engine/src/kusanagi/cli")).map((f) => `engine/src/kusanagi/cli/${f}`)];
const amuHead = spawnSync("git", ["-C", amu, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
const passed = records.every((r) => Object.values(r.checks).every(Boolean));
const commands = [...new Set(records.map((r) => r.command))];
const summary = {
  schema: "kusanagi-cli-check.v1",
  observedAt: new Date().toISOString(),
  passed,
  commandsCovered: ["serve", "run", "pull", "list", "ps", "rm", "show", "stop"].filter((c) => commands.includes(c)),
  acceptance: { pullRunRm: ["pull", "run", "rm"].every((c) => records.some((r) => r.command === c && r.args[0] === MODEL && Object.values(r.checks).every(Boolean))), model: MODEL, digest: PIN, downloaded },
  host: { cpu: cpus()[0]?.model, cores: cpus().length, memGiB: Math.round(totalmem() / 2 ** 30) },
  amu: amuHead,
  kusanagiSha256: cliSha,
  kusanagiDylibs: otool.split("\n").slice(1).map((l) => l.trim().split(" ")[0]).filter(Boolean),
  processTree: tree,
  sources: Object.fromEntries(sources.map((p) => [p, sha(readFileSync(join(repo, p)))])),
  checks: records.map((r) => ({ command: r.command, args: r.args, exit: r.exit, ms: r.ms, checks: r.checks })),
};
const rawJson = JSON.stringify({ records }, null, 2);
writeFileSync(join(out, "raw/records.json"), rawJson);
const sumJson = JSON.stringify(summary, null, 2) + "\n";
writeFileSync(join(out, "summary.json"), sumJson);
writeFileSync(join(out, "SHA256SUMS"), `${sha(rawJson)}  raw/records.json\n${sha(sumJson)}  summary.json\n`);
console.log(`${passed ? "PASS" : "FAIL"}: ${records.length} checks; ${join(out, "summary.json")}`);
process.exit(passed ? 0 : 1);
