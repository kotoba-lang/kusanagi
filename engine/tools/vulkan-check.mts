// s-vulkan acceptance check of kusanagi-run-vk (docs/engine-vulkan.md). A test client, not on the engine path: on
// an x86_64 Linux host with a Vulkan driver (gad: RADV on the Radeon 8060S) it builds kusanagi-run-vk with Amu
// selfhost route B2 (vulkan-build.mts) and runs the E4 record's seven cases on it, comparing every greedy token with
// the Metal engine's oracle on the same prompt ids:
//   each case: kusanagi-run-vk MODEL SHA256-FILE SPV-DIR IDS STEPS 32 0 PASS, IDS the case's prompt ids (llama.cpp's
//   tokenization in the E4 record, equal to the engine's), STEPS the oracle's token count, PASS the prompt's tokens
//   per pass (--pass: 16, the batched prompt kernels; 1, one token per pass); greedy must equal the oracle, or
//   depart only at a near-tie: the case is run again up to its first differing pick with MARGINS 1, and the two picks
//   must be the two largest logits there, closer than TIE (counted apart from the equal cases);
//   then gate-chat again --reps times, for the timings.
// The engine prints `greedy ...`, `q35vk-passes ...` and `q35vk-ns ...` on stderr. Writes raw data, a summary and
// SHA-256 sums into --out.
//
//   node engine/tools/vulkan-check.mts --amu AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan-batched [--pass 16] [--reps 3] [--amu-rev REV]
//
// On an Android device attached to the build host over adb (vulkan-android.mts; r-hw-vulkan on the 7735HS): add
//   --android SERIAL --inventory device-inventory.json --device-id 7735hs-mq --device-model /data/local/tmp/.../MODEL.gguf
//   [--device-dir /data/local/tmp/kusanagi-vk]
// The device must match its inventory row (serial sha256, ABI, image hash) before anything is copied; the images run there
// with MESA_SHADER_CACHE_DISABLE=true, and --model is then the model's path on the device (checked by sha256 there).
//
// AMU is an Amu checkout with bin/amu-linux-x86_64 (kotoba-lang/amu; REV is recorded as given).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, totalmem, release, hostname } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENV, MODEL_SHA256, ORACLE, TIE, builder, device, divergence, fail, fileSha, margins, pin, repo, sha } from "./vulkan-build.mts";
import { Android, androidOptions, localTarget, type Target } from "./vulkan-android.mts";

const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const amu = resolve(opt("amu") ?? fail("--amu"));
const A = androidOptions(opt);
const model = A ? A.model : resolve(opt("model") ?? fail("--model"));
const out = resolve(opt("out") ?? fail("--out"));
const reps = Number(opt("reps", "3"));
const pass = Number(opt("pass", "16"));
if (!(pass >= 1 && pass <= 16)) fail("--pass 1 .. 16");
const amuRev = opt("amu-rev", "unrecorded");
if (process.platform !== "linux" || process.arch !== "x64") fail("an x86_64 Linux host");
export const SOURCES = ["engine/run-vk.kotoba", "engine/gpu/vulkan/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba",
  "engine/src/kusanagi/engine/base.kotoba", "engine/src/kusanagi/engine/profile.kotoba", "engine/src/kusanagi/engine/model/qwen35.kotoba"];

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
const run = B.image("engine/run-vk.kotoba", ["engine/src", "engine/gpu/vulkan", "engine"], "kusanagi-run-vk");
writeFileSync(join(out, "raw/flatten.stdout"), run.flatten);
const spv = B.modules();
const target: Target = droid ?? localTarget(ENV);
if (droid) {
  droid.clean();
  droid.sh(`mkdir -p ${A!.dir}`);
  droid.push(run.img, "755"); droid.push(digest); droid.push(spv.dir);
  droid.existing(model, model, MODEL_SHA256);
}

type Case = { name: string; prompt: number[]; oracle: number[] };
const e4 = JSON.parse(readFileSync(join(repo, ORACLE), "utf8"));
const cases: Case[] = e4.cases.map((c: any) => ({ name: c.name, prompt: c.llama.prompt, oracle: c.oracle.greedy as number[] }));
function runCase(c: Case, tag: string) {
  const z = target.exec(run.img, [model, digest, spv.dir, c.prompt.join(","), String(c.oracle.length), "32", "0", String(pass)]);
  const wallNs = z.wallNs;
  writeFileSync(join(out, `raw/${tag}.stdout`), z.stdout);
  writeFileSync(join(out, `raw/${tag}.stderr`), z.stderr);
  const greedy = (z.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const ns = z.stderr.match(/^q35vk-ns prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)$/m);
  const prefix = greedy.findIndex((t, i) => t !== c.oracle[i]);
  const passes = (z.stderr.match(/^q35vk-passes((?: \d+:\d+)*)$/m)?.[1] ?? "").trim().split(" ").filter(Boolean).map((p) => { const [n, ns] = p.split(":").map(Number); return { tokens: n, ns }; });
  return { name: c.name, tag, exit: z.status, promptTokens: c.prompt.length, steps: c.oracle.length, greedy,
    equalsOracle: z.status === 0 && greedy.length === c.oracle.length && prefix < 0,
    oraclePrefix: prefix < 0 ? greedy.length : prefix,
    promptNs: ns ? Number(ns[2]) : null, decodeSteps: ns ? Number(ns[3]) : null, decodeNs: ns ? Number(ns[4]) : null, passes, wallNs };
}
const results = cases.map((c) => {
  const r = runCase(c, c.name);
  let div = null;
  if (!r.equalsOracle && r.exit === 0) {
    const m = margins(run.img, model, digest, spv.dir, c.prompt, r.oraclePrefix + 1, pass, target);
    writeFileSync(join(out, `raw/${c.name}-margins.stderr`), m.stderr);
    div = divergence(m, c.oracle, r.greedy, r.oraclePrefix);
  }
  console.log(`${r.name}: ${r.equalsOracle ? "equal" : div?.nearTie ? "near-tie divergence" : "DIFFERS"} ${r.oraclePrefix}/${r.steps}${div ? ` margin ${div.margin}` : ""}`);
  return { ...r, divergence: div };
});
const gate = cases.find((c) => c.name === "gate-chat") ?? fail("no gate-chat case");
const timing = Array.from({ length: reps }, (_, i) => runCase(gate, `gate-chat-rep${i + 1}`));
const dv = droid ? { device: `/vendor/lib64/hw/vulkan.${identity!.vulkanHal}.so (${identity!.cpu})`, driver: "the Android Vulkan HAL through amu route B2" } : device();
if (droid) droid.clean();
const ok = results.every((r) => r.equalsOracle || (r.divergence?.nearTie && r.divergence.prefixEqual)) && timing.every((r) => r.equalsOracle);
const raw = {
  host: droid ? { buildHost: { hostname: hostname(), kernel: release() }, device: { deviceId: A!.deviceId, ...identity, ...dv } }
    : { hostname: hostname(), kernel: release(), cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(), ...dv },
  environment: droid ? { MESA_SHADER_CACHE_DISABLE: "true" } : ENV, pass, model: { path: model, sha256: modelSha }, oracle: { path: ORACLE, sha256: sha(readFileSync(join(repo, ORACLE))) },
  amu: { rev: amuRev, compiler: B.compiler(), sources: B.sources() },
  sources: Object.fromEntries(SOURCES.map((f) => [f, pin(join(repo, f))])),
  harness: { "engine/tools/vulkan-check.mts": pin(fileURLToPath(import.meta.url)), "engine/tools/vulkan-build.mts": pin(join(repo, "engine/tools/vulkan-build.mts")),
    "engine/tools/vulkan-android.mts": pin(join(repo, "engine/tools/vulkan-android.mts")) },
  image: run.image, unit: run.unit, modules: spv.pins, results, timing,
};
writeFileSync(join(out, "raw/results.json"), JSON.stringify(raw, null, 1) + "\n");
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const dec = timing.map((r) => r.decodeNs! / r.decodeSteps!);
const pre = timing.map((r) => r.promptNs! / r.promptTokens);
const ttft = timing.map((r) => r.promptNs!);
const summary = {
  status: ok ? "PASS_S_VULKAN_RUN" : "FAIL_S_VULKAN_RUN", device: dv.device, pass, tie: TIE, equal: results.filter((r) => r.equalsOracle).length, nearTie: results.filter((r) => r.divergence?.nearTie).length,
  cases: results.map((r) => ({ name: r.name, promptTokens: r.promptTokens, steps: r.steps, equalsOracle: r.equalsOracle, oraclePrefix: r.oraclePrefix, divergence: r.divergence, promptNs: r.promptNs })),
  gateChat: { reps, decodeNsPerToken: { median: med(dec), min: Math.min(...dec), max: Math.max(...dec) }, promptNsPerToken: { median: med(pre), min: Math.min(...pre), max: Math.max(...pre) },
    promptNs: { median: med(ttft), min: Math.min(...ttft), max: Math.max(...ttft) } },
};
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 1) + "\n");
rmSync(art, { recursive: true });
const files = ["summary.json", ...readdirSync(join(out, "raw")).sort().map((f) => `raw/${f}`)];
writeFileSync(join(out, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(out, f)))}  ${f}`).join("\n") + "\n");
console.log(summary.status, JSON.stringify(summary.gateChat));
process.exit(ok ? 0 : 1);
