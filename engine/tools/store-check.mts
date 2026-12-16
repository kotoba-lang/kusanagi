// s-model-store acceptance check (docs/engine-model-store.md; requirements r-mm-library and r-mm-config).
// A test client, not on the engine path: it builds kusanagi and kusanagi-serve with bin/amu and drives the Amu-built
// kusanagi in a fresh KUSANAGI_HOME on a loopback test port:
//   1. the library manifest against Hugging Face (library-check.mts);
//   2. r-mm-library: kusanagi pull qwen2.5:0.5b downloads from the embedded manifest and verifies the digest; a
//      tampered blob in the store is refused and deleted; a $KUSANAGI_LIBRARY entry cannot redefine a built-in
//      name, and entries with a wrong digest, an http:// URL or no license are refused;
//   3. r-mm-config: kusanagi create -f with a Kotoba model file whose from is a GGUF path; show prints the
//      parameters, the system message and the license, and every show flag; show --modelfile builds the same
//      model again; run applies the system message and :num_predict (equal to the /v1 reply for the same
//      request); a model file whose from is a library name inherits its license; refusals; rm.
// Writes raw data, a summary and SHA-256 sums into --out.
//
//   node engine/tools/store-check.mts --amu ../amu --out bench/results/DATE-s-model-store --gguf Qwen3.5-4B-Q4_K_M.gguf [--work DIR] [--port 18445]
//
// --gguf is a local copy of the pinned Qwen3.5-4B Q4_K_M (checked against the pin before use): it is the from of
// the test model file and seeds qwen3.5:4b, so the 2.7 GB file is not downloaded again. --work puts the store on
// another disk (the default is the system temporary directory).
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { cpus, tmpdir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLibrary } from "./library-check.mts";
import { libraryText, parseLibrary } from "./library.mts";

const FLEET_PORTS = [8788, 18230, 18236, 18237, 18497];
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
function fail(m: string): never { console.error(`store-check: ${m}`); process.exit(2); }
const amu = resolve(opt("amu") ?? fail("--amu"));
const out = resolve(opt("out") ?? fail("--out"));
const gguf = resolve(opt("gguf") ?? fail("--gguf"));
const port = Number(opt("port", "18445"));
if (FLEET_PORTS.includes(port) || port === 18434) fail(`port ${port} is the fleet's or the default; the check uses its own`);

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
function fileSha(p: string): string {
  const h = createHash("sha256");
  const fd = openSync(p, "r");
  const buf = Buffer.allocUnsafe(1 << 24);
  for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) h.update(buf.subarray(0, n));
  closeSync(fd);
  return h.digest("hex");
}
const lib = parseLibrary(libraryText()).entries;
const entry = (n: string) => lib.find((e) => e.name === n) ?? fail(`${n} not in the manifest`);
const Q35 = entry("qwen3.5:4b");
const Q25 = entry("qwen2.5:0.5b");
if (fileSha(gguf) !== Q35.sha256) fail(`${gguf} is not the pinned ${Q35.name}`);

mkdirSync(join(out, "raw"), { recursive: true });
const wk = realpathSync(mkdtempSync(join(opt("work") ?? tmpdir(), "kusanagi-store-")));
const bin = join(wk, "bin");
mkdirSync(bin);
function compile(entryFile: string, outBin: string) {
  const r = spawnSync(join(amu, "bin/amu"), ["compile", entryFile, "--source-path", join(repo, "engine/src"), "--runtime-profile", "amu-program-metal", "-o", outBin], { cwd: repo, encoding: "utf8" });
  if (r.status !== 0) fail(`amu compile ${entryFile}: ${r.stderr}${r.stdout}`);
}
compile("engine/serve.kotoba", join(bin, "kusanagi-serve"));
compile("engine/cli.kotoba", join(bin, "kusanagi"));
const kusanagi = join(bin, "kusanagi");
const home = join(wk, "home");
const env: Record<string, string | undefined> = { ...process.env, KUSANAGI_HOME: home, KUSANAGI_PORT: String(port) };
for (const k of ["KUSANAGI_MODELS", "KUSANAGI_SERVE", "KUSANAGI_LIBRARY"]) delete env[k];

type Rec = { command: string; args: string[]; exit: number | null; stdout: string; stderr: string; ms: number; checks: Record<string, boolean> };
const records: Rec[] = [];
function k(args: string[], extraEnv: Record<string, string> = {}, input = ""): SpawnSyncReturns<string> & { ms: number } {
  const t0 = Date.now();
  const r = spawnSync(kusanagi, args, { env: { ...env, ...extraEnv }, encoding: "utf8", input, timeout: 30 * 60_000 });
  return Object.assign(r, { ms: Date.now() - t0 });
}
function rec(command: string, args: string[], r: { status: number | null; stdout: string; stderr: string; ms: number }, checks: Record<string, boolean>) {
  records.push({ command, args, exit: r.status, stdout: r.stdout, stderr: r.stderr, ms: r.ms, checks });
  const ok = Object.values(checks).every(Boolean);
  console.log(`${ok ? "ok  " : "FAIL"} ${command} ${args.join(" ")} (${r.ms} ms)${ok ? "" : " " + JSON.stringify(checks)}`);
}
const blobDir = join(home, "models/blobs");
const blobs = () => (existsSync(blobDir) ? readdirSync(blobDir) : []);
const manifestOf = (name: string) => { const [m, t] = name.split(":"); const p = join(home, "models/manifests", m, t); return existsSync(p) ? readFileSync(p, "utf8") : ""; };
const field = (m: string, key: string) => m.split("\n").find((l) => l.startsWith(`${key} `))?.slice(key.length + 1) ?? "";
const listed = (stdout: string) => stdout.split("\n").slice(1).filter(Boolean).map((l) => l.split(/\s+/)[0]);
const ok = (r: { status: number | null }) => r.status === 0;

// ---- 1. the manifest against its public sources ----
const libCheck = await checkLibrary();
writeFileSync(join(out, "raw/library-check.json"), JSON.stringify(libCheck, null, 2) + "\n");
records.push({ command: "library-check", args: [], exit: libCheck.passed ? 0 : 1, stdout: "", stderr: "", ms: 0, checks: Object.fromEntries(libCheck.entries.flatMap((e) => Object.entries(e.checks).map(([c, v]) => [`${e.name} ${c}`, v]))) });
console.log(`${libCheck.passed ? "ok  " : "FAIL"} library manifest ${libCheck.manifestSha256} against Hugging Face (${libCheck.entries.length} entries)`);

// ---- 2. r-mm-library ----
{
  const r = k(["pull", Q25.name]);
  const m = manifestOf(Q25.name);
  rec("pull", [Q25.name], r, {
    exit0: ok(r), steps: ["pulling manifest", `pulling ${Q25.sha256.slice(0, 12)}`, "verifying sha256 digest", "writing manifest", "success"].every((s) => r.stderr.includes(s)),
    blob: blobs().includes(`sha256-${Q25.sha256}`), blobDigest: fileSha(join(blobDir, `sha256-${Q25.sha256}`)) === Q25.sha256,
    manifestPinned: m.startsWith(Q25.sha256 + "\n") && field(m, "url") === Q25.url, license: field(m, "license") === Q25.license && field(m, "license-url") === Q25.licenseUrl,
  });
}
{
  const r = k(["show", Q25.name]);
  rec("show", [Q25.name], r, { exit0: ok(r), arch: /architecture\s+qwen2\n/.test(r.stdout), quant: /quantization\s+Q4_K_M\n/.test(r.stdout), license: r.stdout.includes(`  License\n    ${Q25.license}\n    ${Q25.licenseUrl}\n`), digest: r.stdout.includes(`sha256:${Q25.sha256}`) });
}
{ const r = k(["show", Q25.name, "--license"]); rec("show", [Q25.name, "--license"], r, { exit0: ok(r), text: r.stdout === `${Q25.license}\n${Q25.licenseUrl}\n` }); }
{ const r = k(["show", Q25.name, "--template"]); rec("show", [Q25.name, "--template"], r, { exit0: ok(r), chatml: r.stdout.includes("<|im_start|>") }); }
{
  // tamper with the stored blob (a copy-on-write clone is kept to restore it), drop the manifest, pull again:
  // pull takes its verify-only path, finds another digest, deletes the blob and fails
  const good = join(wk, "good.gguf");
  const path = join(blobDir, `sha256-${Q25.sha256}`);
  copyFileSync(path, good, constants.COPYFILE_FICLONE);
  rmSync(path);
  copyFileSync(good, path, constants.COPYFILE_FICLONE);
  const fd = openSync(path, "r+");
  writeSync(fd, Buffer.from([0x42]), 0, 1, 4096);
  closeSync(fd);
  rmSync(join(home, "models/manifests/qwen2.5/0.5b"));
  const r = k(["pull", Q25.name]);
  rec("pull", [Q25.name, "(tampered blob in the store)"], r, { exit1: r.status === 1, refused: r.stderr.includes(`digest mismatch, file must be downloaded again: expected sha256:${Q25.sha256}`), blobDeleted: !blobs().includes(`sha256-${Q25.sha256}`), noManifest: manifestOf(Q25.name) === "" });
  copyFileSync(good, path, constants.COPYFILE_FICLONE);
  rmSync(good);
  const r2 = k(["pull", Q25.name]);
  rec("pull", [Q25.name, "(restored blob, verify-only)"], r2, { exit0: ok(r2), verified: r2.stderr.includes("verifying sha256 digest") && r2.stderr.endsWith("success\n"), manifest: manifestOf(Q25.name).startsWith(Q25.sha256) });
}
{
  // $KUSANAGI_LIBRARY: more entries in the same S-form
  const tinyUrl = `${Q25.url.slice(0, Q25.url.lastIndexOf("/"))}/README.md`;
  const tiny = Buffer.from(await (await fetch(tinyUrl)).arrayBuffer());
  const L = ` :license "${Q25.license}" :license-url "${Q25.licenseUrl}"`;
  const extra = join(wk, "extra-library.kotoba");
  writeFileSync(extra, [
    `(library "test"`,
    `  (model "tiny:ok" :url "${tinyUrl}" :sha256 "${sha(tiny)}" :size ${tiny.length}${L})`,
    `  (model "tiny:tampered" :url "${tinyUrl}" :sha256 "${"0".repeat(64)}" :size ${tiny.length}${L})`,
    `  (model "tiny:plain" :url "${tinyUrl.replace("https:", "http:")}" :sha256 "${sha(tiny)}" :size ${tiny.length}${L})`,
    `  (model "tiny:nolicense" :url "${tinyUrl}" :sha256 "${sha(tiny)}" :size ${tiny.length})`,
    `  (model "${Q35.name}" :url "https://example.invalid/not-the-pinned-file" :sha256 "${"1".repeat(64)}" :size 1${L}))`,
    "",
  ].join("\n"));
  const E = { KUSANAGI_LIBRARY: extra };
  const before = blobs().length;
  let r = k(["pull", "tiny:tampered"], E);
  rec("pull", ["tiny:tampered", "($KUSANAGI_LIBRARY)"], r, { exit1: r.status === 1, digestMismatch: r.stderr.includes("digest mismatch"), noBlobLeft: blobs().length === before });
  r = k(["pull", "tiny:plain"], E);
  rec("pull", ["tiny:plain", "($KUSANAGI_LIBRARY)"], r, { exit1: r.status === 1, refused: r.stderr.includes("not in the kusanagi library"), noBlobLeft: blobs().length === before });
  r = k(["pull", "tiny:nolicense"], E);
  rec("pull", ["tiny:nolicense", "($KUSANAGI_LIBRARY)"], r, { exit1: r.status === 1, refused: r.stderr.includes("not in the kusanagi library"), noBlobLeft: blobs().length === before });
  r = k(["pull", "tiny:ok"], E);
  rec("pull", ["tiny:ok", "($KUSANAGI_LIBRARY)"], r, { exit0: ok(r), blob: blobs().includes(`sha256-${sha(tiny)}`) });
  r = k(["rm", "tiny:ok"], E);
  rec("rm", ["tiny:ok"], r, { exit0: ok(r), blobGone: !blobs().includes(`sha256-${sha(tiny)}`) });
  // seed qwen3.5:4b from the local copy; the built-in pin wins over the redefinition in $KUSANAGI_LIBRARY
  copyFileSync(gguf, join(blobDir, `sha256-${Q35.sha256}`), constants.COPYFILE_FICLONE);
  r = k(["pull", Q35.name], E);
  rec("pull", [Q35.name, "(seeded; $KUSANAGI_LIBRARY redefines it)"], r, { exit0: ok(r), builtinWins: !r.stderr.includes("example.invalid") && manifestOf(Q35.name).startsWith(Q35.sha256), license: field(manifestOf(Q35.name), "license") === Q35.license });
}

// ---- 3. r-mm-config ----
const mfDir = join(wk, "modelfiles");
mkdirSync(mfDir);
const SYSTEM = "You are a concise assistant. Answer in as few words as possible.";
const NUM_PREDICT = 16;
writeFileSync(join(mfDir, "concise.kotoba"), [
  ";; a kusanagi model file (Kotoba S-form): the pinned Qwen3.5-4B, short answers",
  "(model",
  `  (from "${gguf}")`,
  `  (parameter :num_predict ${NUM_PREDICT})`,
  "  (parameter :think false)",
  `  (system "${SYSTEM}")`,
  '  (license "Apache-2.0, see https://huggingface.co/Qwen/Qwen3.5-4B"))',
  "",
].join("\n"));
const MODEL = "concise:latest";
{
  const r = k(["create", "concise", "-f", join(mfDir, "concise.kotoba")]);
  const m = manifestOf(MODEL);
  rec("create", ["concise", "-f", "concise.kotoba"], r, {
    exit0: ok(r), steps: ["gathering model components", `copying file sha256:${Q35.sha256} 100%`, "parsing GGUF", `using existing layer sha256:${Q35.sha256}`, "writing manifest", "success"].every((s) => r.stderr.includes(s)),
    sameBlob: m.startsWith(Q35.sha256 + "\n"), config: /^[0-9a-f]{64}$/.test(field(m, "config")) && fileSha(join(blobDir, `sha256-${field(m, "config")}`)) === field(m, "config"),
  });
}
{
  const r = k(["show", "concise"]);
  rec("show", ["concise"], r, {
    exit0: ok(r), arch: /architecture\s+qwen35\n/.test(r.stdout),
    parameters: r.stdout.includes(`  Parameters\n    num_predict         ${NUM_PREDICT}\n    think               false\n`),
    system: r.stdout.includes(`  System\n    ${SYSTEM}\n`), license: r.stdout.includes("  License\n    Apache-2.0, see"),
  });
}
{ const r = k(["show", "concise", "--parameters"]); rec("show", ["concise", "--parameters"], r, { exit0: ok(r), text: r.stdout === `num_predict${" ".repeat(20)}${NUM_PREDICT}\nthink${" ".repeat(26)}false\n` }); }
{ const r = k(["show", "concise", "--system"]); rec("show", ["concise", "--system"], r, { exit0: ok(r), text: r.stdout === `${SYSTEM}\n` }); }
{ const r = k(["show", "concise", "--template"]); rec("show", ["concise", "--template"], r, { exit0: ok(r), think: r.stdout.includes("<think>") }); }
let modelfileOut = "";
{
  const r = k(["show", "concise", "--modelfile"]);
  modelfileOut = r.stdout;
  rec("show", ["concise", "--modelfile"], r, { exit0: ok(r), header: r.stdout.startsWith(";; Model file generated by kusanagi show\n"), fromBlob: r.stdout.includes(`(from "${join(blobDir, `sha256-${Q35.sha256}`)}")`), sform: r.stdout.includes(`(parameter :num_predict ${NUM_PREDICT})`) && r.stdout.includes(`(system "${SYSTEM}")`) });
}
{
  writeFileSync(join(mfDir, "again.kotoba"), modelfileOut);
  const r = k(["create", "concise:again", "-f", join(mfDir, "again.kotoba")]);
  rec("create", ["concise:again", "-f", "(show --modelfile)"], r, { exit0: ok(r), sameConfig: field(manifestOf("concise:again"), "config") === field(manifestOf(MODEL), "config"), sameBlob: manifestOf("concise:again").startsWith(Q35.sha256) });
}
{
  writeFileSync(join(mfDir, "child.kotoba"), `(model (from "${Q35.name}") (parameter :num_predict 32))\n`);
  const r = k(["create", "child", "-f", join(mfDir, "child.kotoba")]);
  const s = k(["show", "child", "--license"]);
  rec("create", ["child", "-f", "(from qwen3.5:4b)"], r, { exit0: ok(r), sameBlob: manifestOf("child:latest").startsWith(Q35.sha256), inheritsLicense: s.stdout === `${Q35.license}\n${Q35.licenseUrl}\n` });
}
for (const [label, text, msg] of [
  ["template", `(model (from "${gguf}") (template "{{ .Prompt }}"))`, "template is not supported"],
  ["temperature", `(model (from "${gguf}") (parameter :temperature 0.7))`, "parameter :temperature is not supported: kusanagi-serve decodes greedily"],
  ["no from", "(model (parameter :num_predict 4))", "exactly one from"],
  ["not S-form", "FROM qwen3.5:4b\nPARAMETER num_predict 4\n", "a model file is one model form"],
  ["unbalanced", `(model (from "${gguf}")`, "cannot read the S-form"],
  ["not GGUF", `(model (from "${join(mfDir, "concise.kotoba")}"))`, "invalid file magic"],
] as const) {
  writeFileSync(join(mfDir, "bad.kotoba"), text);
  const n = blobs().length;
  const r = k(["create", "bad", "-f", join(mfDir, "bad.kotoba")]);
  rec("create", ["bad", `(${label})`], r, { exit1: r.status === 1, msg: r.stderr.includes(msg), noModel: manifestOf("bad:latest") === "", noBlobLeft: blobs().length === n });
}

// run: the model file's system message and :num_predict reach kusanagi-serve
const prompt = "What is the capital of France?";
let first = "";
{
  const r = k(["run", "concise", prompt]);
  first = r.stdout;
  rec("run", ["concise", prompt], r, { exit0: ok(r), paris: /paris/i.test(r.stdout), noThinking: !r.stdout.includes("Thinking...") });
}
{
  const body = { model: MODEL, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }], max_tokens: NUM_PREDICT, chat_template_kwargs: { enable_thinking: false } };
  const res = (await (await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", body: JSON.stringify(body) })).json()) as { choices: { message: { content: string } }[] };
  const content = res.choices[0].message.content;
  records.push({ command: "v1-compare", args: [JSON.stringify(body)], exit: 0, stdout: content, stderr: "", ms: 0, checks: { sameAsV1: first.trimEnd() === content.trimEnd() } });
  console.log(`${first.trimEnd() === content.trimEnd() ? "ok  " : "FAIL"} run output equals /v1 with the same system message and max_tokens`);
}
{
  // :num_predict caps the reply: the CLI's text equals the /v1 reply for the same request with max_tokens, which
  // stops for length after exactly NUM_PREDICT completion tokens (the --verbose eval count is the server's
  // predicted_n timing, which leaves out the first token, the one prefill yields)
  const long = "Count from 1 to 100, separated by commas.";
  const r = k(["run", "concise", "--verbose", long]);
  const body = { model: MODEL, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: long }], max_tokens: NUM_PREDICT, chat_template_kwargs: { enable_thinking: false } };
  const res = (await (await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", body: JSON.stringify(body) })).json()) as { choices: { message: { content: string }; finish_reason: string }[]; usage: { completion_tokens: number } };
  const evalCount = Number(r.stderr.match(/^eval count:\s+(\d+) token/m)?.[1] ?? -1);
  rec("run", ["concise", "--verbose", "(a long answer)"], r, {
    exit0: ok(r), sameAsV1: r.stdout.trimEnd() === res.choices[0].message.content.trimEnd(),
    cappedAtNumPredict: res.usage.completion_tokens === NUM_PREDICT && res.choices[0].finish_reason === "length",
    verboseCounts: evalCount === NUM_PREDICT || evalCount === NUM_PREDICT - 1,
  });
}
{ const r = k(["stop", "concise"]); rec("stop", ["concise"], r, { exit0: ok(r) }); }

// rm: the shared weights stay while another model uses them; config blobs go with their last model
{
  const cfg = field(manifestOf(MODEL), "config");
  let r = k(["rm", "concise"]);
  rec("rm", ["concise"], r, { exit0: ok(r), blobKept: blobs().includes(`sha256-${Q35.sha256}`), configKept: blobs().includes(`sha256-${cfg}`) });
  r = k(["rm", "concise:again", "child", Q35.name, Q25.name]);
  rec("rm", ["concise:again", "child", Q35.name, Q25.name], r, { exit0: ok(r), empty: blobs().length === 0 });
  r = k(["list"]);
  rec("list", ["(after rm)"], r, { exit0: ok(r), empty: listed(r.stdout).length === 0 });
}

// ---- the binary ----
const otool = spawnSync("otool", ["-L", kusanagi], { encoding: "utf8" }).stdout;
const sources = ["engine/cli.kotoba", "engine/library.kotoba", ...readdirSync(join(repo, "engine/src/kusanagi/cli")).map((f) => `engine/src/kusanagi/cli/${f}`)];
const amuHead = spawnSync("git", ["-C", amu, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
const passed = records.every((r) => Object.values(r.checks).every(Boolean));
const pass = (pred: (r: Rec) => boolean) => records.filter(pred).length > 0 && records.filter(pred).every((r) => Object.values(r.checks).every(Boolean));
const summary = {
  schema: "kusanagi-store-check.v1",
  observedAt: new Date().toISOString(),
  passed,
  acceptance: {
    library: pass((r) => r.command === "pull" && r.args[0] === Q25.name),
    config: pass((r) => (r.command === "create" && r.args[0] === "concise") || (r.command === "show" && r.args[0] === "concise") || (r.command === "run" && r.args[0] === "concise") || r.command === "v1-compare"),
    libraryModel: Q25.name, libraryDigest: Q25.sha256, configModel: Q35.name, configDigest: Q35.sha256,
  },
  manifestSha256: libCheck.manifestSha256,
  host: { cpu: cpus()[0]?.model, cores: cpus().length, memGiB: Math.round(totalmem() / 2 ** 30) },
  amu: amuHead,
  kusanagiSha256: fileSha(kusanagi),
  kusanagiDylibs: otool.split("\n").slice(1).map((l) => l.trim().split(" ")[0]).filter(Boolean),
  sources: Object.fromEntries(sources.map((p) => [p, fileSha(join(repo, p))])),
  checks: records.map((r) => ({ command: r.command, args: r.args, exit: r.exit, ms: r.ms, checks: r.checks })),
};
const rawJson = JSON.stringify({ records }, null, 2);
writeFileSync(join(out, "raw/records.json"), rawJson);
const sumJson = JSON.stringify(summary, null, 2) + "\n";
writeFileSync(join(out, "summary.json"), sumJson);
const libJson = readFileSync(join(out, "raw/library-check.json"));
writeFileSync(join(out, "SHA256SUMS"), `${sha(libJson)}  raw/library-check.json\n${sha(rawJson)}  raw/records.json\n${sha(sumJson)}  summary.json\n`);
rmSync(wk, { recursive: true, force: true });
console.log(`${passed ? "PASS" : "FAIL"}: ${records.length} records; ${join(out, "summary.json")}`);
process.exit(passed ? 0 : 1);
