/**
 * Repository policy gate for kotoba-lang/kusanagi (run by Awai CI, `.awai/ci.json`).
 *
 * - zero .sh / .mjs, except the frozen legacy list below, which may only shrink
 *   (decision d-legacy-sh in osdk/positioning-gap: the bench/kernels gate drivers
 *   that moved from kotoba-lang/murakumo with history and retire at E7);
 * - no address on port 8788 (host:8788 or --port 8788; a bare number such as a
 *   benchmark value is not an address) and no *.gftd.* host in tracked text.
 *
 *   node scripts/ci/policy.mts            # check the working tree
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/** Frozen. Remove entries as files are ported or retired; never add one. */
export const LEGACY_SCRIPTS: readonly string[] = [
  "bench/kernels/attention-metal/run.sh",
  "bench/kernels/attention/run.sh",
  "bench/kernels/batch-metal/run.sh",
  "bench/kernels/clip-full-metal/run.sh",
  "bench/kernels/clip-tokenizer-metal/run.sh",
  "bench/kernels/clip-tower-metal/run.sh",
  "bench/kernels/conv-epilogue-metal/run.sh",
  "bench/kernels/conv-metal/run.sh",
  "bench/kernels/conv2d-3x3/run.sh",
  "bench/kernels/gate.sh",
  "bench/kernels/gemm-f16-metal/run.sh",
  "bench/kernels/gemm-metal/run.sh",
  "bench/kernels/gguf-metal/run.sh",
  "bench/kernels/groupnorm-silu/run.sh",
  "bench/kernels/ops-metal/run.sh",
  "bench/kernels/pipeline-metal/big_f16.sh",
  "bench/kernels/pipeline-metal/run.sh",
  "bench/kernels/qwen2-metal/run.sh",
  "bench/kernels/qwen35-metal/run.sh",
  "bench/kernels/resblock-metal/run.sh",
  "bench/kernels/safetensors-metal/run.sh",
  "bench/kernels/sampler-metal/run.sh",
  "bench/kernels/sha256-metal/big.sh",
  "bench/kernels/sha256-metal/run.sh",
  "bench/kernels/spatial-metal/run.sh",
  "bench/kernels/text-encode-metal/run.sh",
  "bench/kernels/unet-metal/run.sh",
  "bench/kernels/unet-sdxl-metal/run.sh",
  "bench/kernels/unet-sdxl-named/run.sh",
  "bench/kernels/unet-sdxl-profile/run.sh",
  "bench/kernels/vae-metal/run.sh",
];

/** host:8788, [::1]:8788 or --port 8788 / --port=8788. */
export const PORT_8788 = /(?:[\w.\]-]:8788\b|--port[= ]8788\b)/;

const SKIP_DIRS = new Set([".git", "node_modules", ".agent-output"]);
const TEXT_MAX = 2 * 1024 * 1024;

export function walk(root: string, dir = root, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(root, p, out);
    else out.push(relative(root, p));
  }
  return out.sort();
}

export interface PolicyResult {
  ok: boolean;
  errors: string[];
}

export function checkPolicy(files: string[], read: (f: string) => string | null, legacy: readonly string[] = LEGACY_SCRIPTS): PolicyResult {
  const errors: string[] = [];
  const allowed = new Set(legacy);
  for (const f of files) {
    if (/\.(sh|mjs)$/.test(f) && !allowed.has(f)) errors.push(`${f}: zero .sh/.mjs policy (not in the frozen legacy list)`);
    if (f === "scripts/ci/policy.mts" || f === "scripts/ci/policy.test.mts") continue;
    const text = read(f);
    if (text === null) continue;
    if (PORT_8788.test(text)) errors.push(`${f}: names an address on port 8788`);
    if (/[a-z0-9-]+\.gftd\.[a-z]/i.test(text)) errors.push(`${f}: names a *.gftd.* host`);
  }
  return { ok: errors.length === 0, errors };
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, "..", "..");
  const files = walk(root);
  const res = checkPolicy(files, (f) => {
    const p = join(root, f);
    if (statSync(p).size > TEXT_MAX) return null;
    const buf = readFileSync(p);
    return buf.includes(0) ? null : buf.toString("utf8");
  });
  if (!res.ok) {
    for (const e of res.errors) console.error(e);
    process.exit(1);
  }
  console.log(`policy ok: ${files.length} files, ${LEGACY_SCRIPTS.length} frozen legacy scripts`);
}
