// The Vulkan route's build on an x86_64 Linux host (docs/engine-vulkan.md), shared by vulkan-check.mts and
// vulkan-serve-check.mts. A build step on the build host, not part of the program:
//   1. Amu's tools/b2/95-flatten, built as a B2 image, flattens an entry and its modules into one unit;
//   2. the unit compiles with --format b2 (no libc, no dynamic linker; libvulkan.so.1 is mapped by the B2 loader);
//   3. Amu's tools/b2/93-engine-dispatch, built as a B2 image, writes the engine kernels' SPIR-V (`modules`).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Target } from "./vulkan-android.mts";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const MODEL_SHA256 = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4";
export const ORACLE = "bench/results/2026-12-16-e4-serve/raw/results.json";
export const ICD = "/usr/share/vulkan/icd.d/radeon_icd.json";
export const ENV = { PATH: "/usr/bin:/bin", VK_DRIVER_FILES: ICD, MESA_SHADER_CACHE_DISABLE: "true" };
/** a pick counts as a near-tie divergence when the two picks are the two largest logits, closer than this */
export const TIE = 0.01;
// spirv_to_wgsl: 93-engine-dispatch also writes the WGSL (`wgsl`, amu ADR 0379), so its unit needs the translator
const KIR = ["tools/spirv_encode.kotoba", "tools/gpu_kernel_kir2.kotoba", "tools/gpu_kernels_v2.kotoba", "tools/spirv_to_wgsl.kotoba"];
const NS = "(ns g (:export [main]))\n";

export function fail(m: string): never { console.error(`vulkan: ${m}`); process.exit(2); }
export const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
export function fileSha(p: string): string {
  const h = createHash("sha256");
  const fd = openSync(p, "r");
  const buf = Buffer.allocUnsafe(1 << 24);
  for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0; ) h.update(buf.subarray(0, n));
  closeSync(fd);
  return h.digest("hex");
}
export const pin = (p: string) => ({ bytes: readFileSync(p).length, sha256: sha(readFileSync(p)) });
/** an f32 given as its order-preserving integer key (kusanagi-run-vk MARGINS) */
export const f32 = (k: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(k >= 0 ? k : (0x80000000 | -k) >>> 0); return b.readFloatLE(0); };

export function builder(amu: string, art: string) {
  const manifest = (program: string[]) =>
    readFileSync(join(amu, "tools/b2/MANIFEST"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"))
      .map((l) => l.replace("@ARCH@", "x86_64")).filter((f) => !f.endsWith("90-vk-probe.kotoba")).concat(program);
  const compile = (src: string, img: string) => {
    const z = spawnSync(join(amu, "bin/amu-linux-x86_64"), ["compile", src, "--target", "x86_64-linux", "--output", img, "--format", "b2"],
      { cwd: art, env: { PATH: "/usr/bin:/bin", KEXE_CAP_RESOURCES_35: art }, encoding: "utf8", timeout: 1_800_000 });
    if (z.status !== 0 || z.stderr || !z.stdout.includes(":format :b2")) fail(`compile ${src}: ${z.status} ${z.stderr.slice(-400)}`);
    chmodSync(img, 0o755);
  };
  const flatSrc = join(art, "b2-flatten.kotoba"), flat = join(art, "b2-flatten.elf");
  writeFileSync(flatSrc, NS + manifest(["tools/b2/95-flatten.kotoba"]).map((f) => readFileSync(join(amu, f), "utf8") + "\n").join(""));
  compile(flatSrc, flat);
  return {
    sources: () => Object.fromEntries([...manifest(["tools/b2/95-flatten.kotoba", "tools/b2/92-dispatch.kotoba", "tools/b2/93-engine-dispatch.kotoba"]), ...KIR].map((f) => [f, pin(join(amu, f))])),
    compiler: () => pin(join(amu, "bin/amu-linux-x86_64")),
    /** entry (repo-relative) flattened with the roots, compiled to art/name */
    image(entry: string, roots: string[], name: string) {
      const unit = join(art, `${name}.kotoba`), img = join(art, name);
      const z = spawnSync(flat, ["x86_64", amu, unit, join(repo, entry), ...roots.map((r) => join(repo, r))], { encoding: "utf8" });
      if (z.status !== 0) fail(`flatten ${entry}: ${z.stderr.slice(-400)}`);
      compile(unit, img);
      return { img, unit: pin(unit), image: pin(img), flatten: z.stdout };
    },
    /** the SPIR-V modules, in art/spv */
    modules() {
      const src = join(art, "b2-engine.kotoba"), img = join(art, "b2-engine.elf"), spv = join(art, "spv");
      writeFileSync(src, NS + manifest(["tools/b2/92-dispatch.kotoba", "tools/b2/93-engine-dispatch.kotoba"]).map((f) => readFileSync(join(amu, f), "utf8") + "\n").join("")
        + KIR.map((m) => readFileSync(join(amu, m), "utf8").split("\n").slice(1).join("\n") + "\n").join(""));
      compile(src, img);
      if (!existsSync(spv)) mkdirSync(spv);
      const mz = spawnSync(img, ["modules", spv], { env: { PATH: "/usr/bin:/bin" }, encoding: "utf8" });
      if (mz.status !== 0 || !mz.stdout.includes("engine modules done")) fail(`modules: ${mz.status} ${mz.stderr.slice(-300)}`);
      return { dir: spv, pins: Object.fromEntries(readdirSync(spv).sort().map((f) => [f, pin(join(spv, f))])) };
    },
  };
}

/** the device and driver vulkaninfo reports */
export function device() {
  const vk = spawnSync("vulkaninfo", ["--summary"], { encoding: "utf8" });
  return { device: (vk.stdout ?? "").match(/deviceName\s*=\s*(.+)/)?.[1]?.trim() ?? "unknown", driver: (vk.stdout ?? "").match(/driverInfo\s*=\s*(.+)/)?.[1]?.trim() ?? "unknown" };
}

/** run kusanagi-run-vk on ids for steps picks with MARGINS 1 (prompt passes of pass tokens): greedy and the top-2 of every pick */
export function margins(runImg: string, model: string, digest: string, spv: string, ids: number[], steps: number, pass = 16, target?: Target) {
  const args = [model, digest, spv, ids.join(","), String(steps), "32", "1", String(pass)];
  const z = target ? target.exec(runImg, args) : spawnSync(runImg, args, { env: ENV, encoding: "utf8", timeout: 1_800_000 });
  const greedy = (z.stderr.match(/^greedy ([0-9 ]+)$/m)?.[1] ?? "").split(" ").filter(Boolean).map(Number);
  const top2 = [...z.stderr.matchAll(/^top2 (\d+) (\d+) (-?\d+) (\d+) (-?\d+)$/gm)].map((m) => ({ pos: Number(m[1]), first: Number(m[2]), firstLogit: f32(Number(m[3])), second: Number(m[4]), secondLogit: f32(Number(m[5])) }));
  return { exit: z.status, greedy, top2, stderr: z.stderr };
}

/** the divergence record of a reply that departs from the oracle at step k (margins run on the same prompt ids) */
export function divergence(m: ReturnType<typeof margins>, oracle: number[], got: number[], k: number) {
  const t = m.top2.at(-1)!;
  const margin = t.firstLogit - t.secondLogit;
  return { step: k, pos: t.pos, engine: t.first, engineLogit: t.firstLogit, oracle: oracle[k], secondId: t.second, secondLogit: t.secondLogit, margin,
    nearTie: t.first === got[k] && t.second === oracle[k] && margin < TIE, prefixEqual: m.greedy.slice(0, k).every((x, i) => x === oracle[i]) };
}
