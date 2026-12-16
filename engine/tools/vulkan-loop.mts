// A repeat run of kusanagi-run-vk (docs/engine-vulkan.md), to look for intermittent failures. A test client, not on
// the engine path: on an x86_64 Linux host with a Vulkan driver it builds kusanagi-run-vk and the SPIR-V
// (vulkan-build.mts), then runs one E4 case --runs times in a row, each time as a new process. For every run it records
// the exit status, the signal, the wall time, whether greedy equals the oracle, and the kernel's amdgpu log lines
// written during the run (dmesg, when readable). Failed runs keep their stderr. Writes raw data, a summary and
// SHA-256 sums into --out.
//
// --link-at S makes a hard link to the model in --out S seconds into each run and removes it when the run ends. A new
// link changes the file's change time (st_ctime) without changing its bytes, as another workspace linking the same
// model file does. Give it a private copy of the model: the link changes the change time for every reader of the file.
//
//   node engine/tools/vulkan-loop.mts --amu AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan-loop [--runs 40] [--case gate-chat] [--link-at S] [--amu-rev REV]
import { spawn, spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cpus, totalmem, release, hostname } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENV, MODEL_SHA256, ORACLE, builder, device, fail, fileSha, pin, repo, sha } from "./vulkan-build.mts";

const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const amu = resolve(opt("amu") ?? fail("--amu"));
const model = resolve(opt("model") ?? fail("--model"));
const out = resolve(opt("out") ?? fail("--out"));
const runs = Number(opt("runs", "40"));
const name = opt("case", "gate-chat")!;
const amuRev = opt("amu-rev", "unrecorded");
const linkAt = opt("link-at") === undefined ? null : Number(opt("link-at"));
if (process.platform !== "linux" || process.arch !== "x64") fail("an x86_64 Linux host");
export const SOURCES = ["engine/run-vk.kotoba", "engine/gpu/vulkan/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba"];

if (existsSync(out)) fail(`${out} exists`);
const art = join(out, "artifacts");
mkdirSync(join(out, "raw"), { recursive: true });
mkdirSync(art);
if (fileSha(model) !== MODEL_SHA256) fail("the model's sha256 is not the pin");
const digest = join(art, "model.sha256");
writeFileSync(digest, MODEL_SHA256 + "\n");
const B = builder(amu, art);
const run = B.image("engine/run-vk.kotoba", ["engine/src", "engine/gpu/vulkan", "engine"], "kusanagi-run-vk");
const spv = B.modules();
const e4 = JSON.parse(readFileSync(join(repo, ORACLE), "utf8"));
const c = e4.cases.find((x: any) => x.name === name) ?? fail(`no case ${name}`);
const ids: number[] = c.llama.prompt, oracle: number[] = c.oracle.greedy;

/** the kernel log's amdgpu and trap lines as `dmesg --raw` gives them (seconds since boot, which do not move between
 * reads as the wall-clock times can), or null when dmesg is not readable */
const kmsg = () => { const z = spawnSync("dmesg", ["--raw"], { encoding: "utf8" }); return z.status === 0 ? z.stdout.split("\n").filter((l) => /amdgpu|drm|traps|segfault|general protection/i.test(l)) : null; };
const bootS = (l: string) => Number(/\[\s*([0-9.]+)\]/.exec(l)?.[1] ?? 0);
/** one run as a child process; with --link-at, the model's hard link exists from S seconds in until the run ends */
function once(): Promise<{ status: number | null; signal: string | null; stderr: string; link: { atNs: number; ctimeBefore: number; ctimeAfter: number } | null }> {
  return new Promise((done) => {
    const p = spawn(run.img, [model, digest, spv.dir, ids.join(","), String(oracle.length)], { env: ENV, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    p.stderr.setEncoding("utf8").on("data", (d) => { stderr += d; });
    const t0 = process.hrtime.bigint();
    let link: { atNs: number; ctimeBefore: number; ctimeAfter: number } | null = null;
    const lp = join(out, "model-link");
    const timer = linkAt === null ? null : setTimeout(() => {
      const ctimeBefore = statSync(model, { bigint: true }).ctimeNs;
      linkSync(model, lp);
      link = { atNs: Number(process.hrtime.bigint() - t0), ctimeBefore: Number(ctimeBefore), ctimeAfter: Number(statSync(model, { bigint: true }).ctimeNs) };
    }, linkAt * 1000);
    const kill = setTimeout(() => p.kill("SIGKILL"), 1_800_000);
    p.on("close", (status, signal) => {
      if (timer) clearTimeout(timer);
      clearTimeout(kill);
      if (existsSync(lp)) rmSync(lp);
      done({ status, signal, stderr, link });
    });
  });
}

const results = [];
for (let i = 1; i <= runs; i++) {
  const before = kmsg();
  const t0 = process.hrtime.bigint();
  const z = await once();
  const wallNs = Number(process.hrtime.bigint() - t0);
  const after = kmsg();
  const greedy = (z.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const ns = z.stderr.match(/^q35vk-ns prompt-tokens (\d+) prompt (\d+) decode-steps (\d+) decode (\d+)$/m);
  const equalsOracle = z.status === 0 && greedy.length === oracle.length && greedy.every((t, k) => t === oracle[k]);
  const r = { run: i, exit: z.status, signal: z.signal, wallNs, equalsOracle, tokens: greedy.length, link: z.link,
    promptNs: ns ? Number(ns[2]) : null, decodeNs: ns ? Number(ns[4]) : null,
    kernelLog: before && after ? after.filter((l) => bootS(l) > Math.max(0, ...before.map(bootS))) : null };
  if (!equalsOracle) writeFileSync(join(out, `raw/run-${String(i).padStart(3, "0")}.stderr`), z.stderr);
  console.log(`run ${i}: exit ${z.status}${z.signal ? ` signal ${z.signal}` : ""} ${equalsOracle ? "equal" : "NOT EQUAL"}`);
  results.push(r);
}
const failed = results.filter((r) => !r.equalsOracle);
const raw = {
  host: { hostname: hostname(), kernel: release(), cpu: cpus()[0]?.model, cpus: cpus().length, memBytes: totalmem(), ...device() },
  environment: ENV, model: { path: model, sha256: MODEL_SHA256 }, oracle: { path: ORACLE, sha256: sha(readFileSync(join(repo, ORACLE))) },
  amu: { rev: amuRev, compiler: B.compiler(), sources: B.sources() },
  sources: Object.fromEntries(SOURCES.map((f) => [f, pin(join(repo, f))])),
  harness: { "engine/tools/vulkan-loop.mts": pin(fileURLToPath(import.meta.url)), "engine/tools/vulkan-build.mts": pin(join(repo, "engine/tools/vulkan-build.mts")) },
  image: run.image, unit: run.unit, modules: spv.pins, case: name, linkAt, results,
};
writeFileSync(join(out, "raw/results.json"), JSON.stringify(raw, null, 1) + "\n");
const summary = { case: name, runs, linkAt, equal: runs - failed.length, failed: failed.map((r) => ({ run: r.run, exit: r.exit, signal: r.signal, tokens: r.tokens, wallNs: r.wallNs })) };
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 1) + "\n");
rmSync(art, { recursive: true });
const files = ["summary.json", ...readdirSync(join(out, "raw")).sort().map((f) => `raw/${f}`)];
writeFileSync(join(out, "SHA256SUMS"), files.map((f) => `${sha(readFileSync(join(out, f)))}  ${f}`).join("\n") + "\n");
console.log(`loop: ${summary.equal}/${runs} equal`, JSON.stringify(summary.failed));
