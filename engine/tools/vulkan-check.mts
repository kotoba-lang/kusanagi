// s-vulkan acceptance check (migration step s-vulkan; docs/engine-vulkan.md). A test client, not on the engine path:
// on an x86_64 Linux host with a Vulkan driver (gad: RADV on the Radeon 8060S) it builds kusanagi-run-vk with Amu
// selfhost route B2 and runs the E4 record's seven cases on it, comparing every greedy token with the Metal engine's
// oracle on the same prompt ids.
//   1. Amu's tools/b2/95-flatten (built as a B2 image) flattens engine/run-vk.kotoba and its modules into one unit,
//      which compiles with --format b2 (no libc, no dynamic linker; libvulkan.so.1 is mapped by the B2 loader);
//   2. Amu's tools/b2/93-engine-dispatch (built as a B2 image) writes the engine kernels' SPIR-V (`modules`);
//   3. each case: kusanagi-run-vk MODEL SHA256-FILE SPV-DIR IDS STEPS, IDS the case's prompt ids (llama.cpp's
//      tokenization in the E4 record, equal to the engine's), STEPS the oracle's token count; greedy must equal it;
//      a case that differs is run again up to its first differing pick with MARGINS 1: the record gives the two
//      largest logits there. It counts as a near-tie divergence (not as equal) when the engine's pick and the
//      oracle's are those two and their logits differ by less than TIE (f32 summation order differs between the
//      Metal and the Vulkan kernels); anything else fails;
//   4. gate-chat again --reps times, for the timings.
// Writes raw data, a summary and SHA-256 sums into --out.
//
//   node engine/tools/vulkan-check.mts --amu AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan [--reps 3] [--amu-rev REV]
//
// The engine prints `greedy ...` and `q35vk-ns ...` on stderr, as the Metal route does.
// AMU is an Amu checkout with bin/amu-linux-x86_64 (kotoba-lang/amu; REV is recorded as given).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { cpus, totalmem, release, hostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
function fail(m: string): never { console.error(`vulkan-check: ${m}`); process.exit(2); }
const amu = resolve(opt("amu") ?? fail("--amu"));
const model = resolve(opt("model") ?? fail("--model"));
const out = resolve(opt("out") ?? fail("--out"));
const reps = Number(opt("reps", "3"));
const amuRev = opt("amu-rev", "unrecorded");
if (process.platform !== "linux" || process.arch !== "x64") fail("an x86_64 Linux host");

export const MODEL_SHA256 = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4";
export const ORACLE = "bench/results/2026-12-16-e4-serve/raw/results.json";
export const ICD = "/usr/share/vulkan/icd.d/radeon_icd.json";
export const SOURCES = ["engine/run-vk.kotoba", "engine/src/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba",
  "engine/src/kusanagi/engine/base.kotoba", "engine/src/kusanagi/engine/profile.kotoba", "engine/src/kusanagi/engine/model/qwen35.kotoba"];

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
function fileSha(p: string): string {
  const h = createHash("sha256");
  const fd = openSync(p, "r");
  const buf = Buffer.allocUnsafe(1 << 24);
  for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) h.update(buf.subarray(0, n));
  closeSync(fd);
  return h.digest("hex");
}
const pin = (p: string) => ({ bytes: readFileSync(p).length, sha256: sha(readFileSync(p)) });
const NS = "(ns g (:export [main]))\n";
const manifest = (program: string[]) =>
  readFileSync(join(amu, "tools/b2/MANIFEST"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"))
    .map((l) => l.replace("@ARCH@", "x86_64")).filter((f) => !f.endsWith("90-vk-probe.kotoba")).concat(program);
const KIR = ["tools/spirv_encode.kotoba", "tools/gpu_kernel_kir2.kotoba", "tools/gpu_kernels_v2.kotoba"];

function compileB2(src: string, img: string, art: string) {
  const z = spawnSync(join(amu, "bin/amu-linux-x86_64"), ["compile", src, "--target", "x86_64-linux", "--output", img, "--format", "b2"],
    { cwd: art, env: { PATH: "/usr/bin:/bin", KEXE_CAP_RESOURCES_35: art }, encoding: "utf8", timeout: 1_800_000 });
  if (z.status !== 0 || z.stderr || !z.stdout.includes(":format :b2")) fail(`compile ${src}: ${z.status} ${z.stderr.slice(-400)}`);
  chmodSync(img, 0o755);
}

if (existsSync(out)) fail(`${out} exists`);
const art = join(out, "artifacts");
mkdirSync(join(out, "raw"), { recursive: true });
mkdirSync(art);
// the model, against the pin, before anything runs on it
const modelSha = fileSha(model);
if (modelSha !== MODEL_SHA256) fail(`the model's sha256 is ${modelSha}, not the pin`);
writeFileSync(join(art, "model.sha256"), MODEL_SHA256 + "\n");
// 1. flattener, unit, image
const flatSrc = join(art, "b2-flatten.kotoba");
writeFileSync(flatSrc, NS + manifest(["tools/b2/95-flatten.kotoba"]).map((f) => readFileSync(join(amu, f), "utf8") + "\n").join(""));
compileB2(flatSrc, join(art, "b2-flatten.elf"), art);
const unit = join(art, "run-vk.kotoba");
const fz = spawnSync(join(art, "b2-flatten.elf"), ["x86_64", amu, unit, join(repo, "engine/run-vk.kotoba"), join(repo, "engine/src"), join(repo, "engine")], { encoding: "utf8" });
writeFileSync(join(out, "raw/flatten.stdout"), fz.stdout);
if (fz.status !== 0) fail(`flatten: ${fz.stderr.slice(-400)}`);
const img = join(art, "kusanagi-run-vk");
compileB2(unit, img, art);
// 2. SPIR-V
const engSrc = join(art, "b2-engine.kotoba");
writeFileSync(engSrc, NS + manifest(["tools/b2/92-dispatch.kotoba", "tools/b2/93-engine-dispatch.kotoba"]).map((f) => readFileSync(join(amu, f), "utf8") + "\n").join("")
  + KIR.map((m) => readFileSync(join(amu, m), "utf8").split("\n").slice(1).join("\n") + "\n").join(""));
const engImg = join(art, "b2-engine.elf");
compileB2(engSrc, engImg, art);
const spv = join(art, "spv");
mkdirSync(spv);
const mz = spawnSync(engImg, ["modules", spv], { env: { PATH: "/usr/bin:/bin" }, encoding: "utf8" });
if (mz.status !== 0 || !mz.stdout.includes("engine modules done")) fail(`modules: ${mz.status} ${mz.stderr.slice(-300)}`);
const modules = Object.fromEntries(readdirSync(spv).sort().map((f) => [f, pin(join(spv, f))]));
// 3. the cases
type Case = { name: string; prompt: number[]; oracle: number[] };
const e4 = JSON.parse(readFileSync(join(repo, ORACLE), "utf8"));
const cases: Case[] = e4.cases.map((c: any) => ({ name: c.name, prompt: c.llama.prompt, oracle: c.oracle.greedy as number[] }));
export const TIE = 0.01;
const f32 = (k: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(k >= 0 ? k : (0x80000000 | -k) >>> 0); return b.readFloatLE(0); };
const env = { PATH: "/usr/bin:/bin", VK_DRIVER_FILES: ICD, MESA_SHADER_CACHE_DISABLE: "true" };
function runCase(c: Case, tag: string, steps = c.oracle.length, margins = 0) {
  const t0 = process.hrtime.bigint();
  const z = spawnSync(img, [model, join(art, "model.sha256"), spv, c.prompt.join(","), String(steps), "32", String(margins)], { env, encoding: "utf8", timeout: 1_800_000 });
  const wallNs = Number(process.hrtime.bigint() - t0);
  writeFileSync(join(out, `raw/${tag}.stdout`), z.stdout);
  writeFileSync(join(out, `raw/${tag}.stderr`), z.stderr);
  const greedy = (z.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const ns = z.stderr.match(/^q35vk-ns prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)$/m);
  const prefix = greedy.findIndex((t, i) => t !== c.oracle[i]);
  const top2 = [...z.stderr.matchAll(/^top2 (\d+) (\d+) (-?\d+) (\d+) (-?\d+)$/gm)].map((m) => ({ pos: Number(m[1]), first: Number(m[2]), firstLogit: f32(Number(m[3])), second: Number(m[4]), secondLogit: f32(Number(m[5])) }));
  return { name: c.name, tag, exit: z.status, promptTokens: c.prompt.length, steps: c.oracle.length, greedy,
    equalsOracle: z.status === 0 && greedy.length === c.oracle.length && prefix < 0,
    oraclePrefix: prefix < 0 ? greedy.length : prefix,
    top2, promptNs: ns ? Number(ns[2]) : null, decodeSteps: ns ? Number(ns[3]) : null, decodeNs: ns ? Number(ns[4]) : null, wallNs };
}
const results = cases.map((c) => {
  const r = runCase(c, c.name);
  let divergence = null;
  if (!r.equalsOracle && r.exit === 0) {
    const m = runCase(c, `${c.name}-margins`, r.oraclePrefix + 1, 1);
    const t = m.top2.at(-1)!;
    const margin = t.firstLogit - t.secondLogit;
    divergence = { step: r.oraclePrefix, pos: t.pos, engine: t.first, engineLogit: t.firstLogit, oracle: c.oracle[r.oraclePrefix], secondId: t.second, secondLogit: t.secondLogit, margin,
      nearTie: t.first === r.greedy[r.oraclePrefix] && t.second === c.oracle[r.oraclePrefix] && margin < TIE, prefixEqual: m.greedy.slice(0, r.oraclePrefix).every((x, i) => x === c.oracle[i]) };
  }
  console.log(`${r.name}: ${r.equalsOracle ? "equal" : divergence?.nearTie ? "near-tie divergence" : "DIFFERS"} ${r.oraclePrefix}/${r.steps}${divergence ? ` margin ${divergence.margin}` : ""}`);
  return { ...r, divergence };
});
// 4. timings
const gate = cases.find((c) => c.name === "gate-chat") ?? fail("no gate-chat case");
const timing = Array.from({ length: reps }, (_, i) => runCase(gate, `gate-chat-rep${i + 1}`));
const vk = spawnSync("vulkaninfo", ["--summary"], { encoding: "utf8" });
const device = (vk.stdout ?? "").match(/deviceName\s*=\s*(.+)/)?.[1]?.trim() ?? "unknown";
const driver = (vk.stdout ?? "").match(/driverInfo\s*=\s*(.+)/)?.[1]?.trim() ?? "unknown";
const ok = results.every((r) => r.equalsOracle || (r.divergence?.nearTie && r.divergence.prefixEqual)) && timing.every((r) => r.equalsOracle);
const raw = {
  host: { hostname: hostname(), kernel: release(), cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(), device, driver },
  environment: env, model: { path: model, sha256: modelSha }, oracle: { path: ORACLE, sha256: sha(readFileSync(join(repo, ORACLE))) },
  amu: { rev: amuRev, compiler: pin(join(amu, "bin/amu-linux-x86_64")), sources: Object.fromEntries([...manifest(["tools/b2/95-flatten.kotoba", "tools/b2/92-dispatch.kotoba", "tools/b2/93-engine-dispatch.kotoba"]), ...KIR].map((f) => [f, pin(join(amu, f))])) },
  sources: Object.fromEntries(SOURCES.map((f) => [f, pin(join(repo, f))])), harness: pin(fileURLToPath(import.meta.url)),
  image: pin(img), unit: pin(unit), modules, results, timing,
};
writeFileSync(join(out, "raw/results.json"), JSON.stringify(raw, null, 1) + "\n");
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const dec = timing.map((r) => r.decodeNs! / r.decodeSteps!);
const pre = timing.map((r) => r.promptNs! / r.promptTokens);
const summary = {
  status: ok ? "PASS_S_VULKAN_RUN" : "FAIL_S_VULKAN_RUN", device, tie: TIE, equal: results.filter((r) => r.equalsOracle).length, nearTie: results.filter((r) => r.divergence?.nearTie).length,
  cases: results.map((r) => ({ name: r.name, promptTokens: r.promptTokens, steps: r.steps, equalsOracle: r.equalsOracle, oraclePrefix: r.oraclePrefix, divergence: r.divergence })),
  gateChat: { reps, decodeNsPerToken: { median: med(dec), min: Math.min(...dec), max: Math.max(...dec) }, promptNsPerToken: { median: med(pre), min: Math.min(...pre), max: Math.max(...pre) } },
};
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 1) + "\n");
rmSync(art, { recursive: true });
const files = ["summary.json", ...readdirSync(join(out, "raw")).sort().map((f) => `raw/${f}`)];
writeFileSync(join(out, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(out, f)))}  ${f}`).join("\n") + "\n");
console.log(summary.status, JSON.stringify(summary.gateChat));
process.exit(ok ? 0 : 1);
