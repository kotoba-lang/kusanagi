/**
 * Move the engine from kotoba-lang/murakumo into this repository with its git
 * history (repo plan step rp-move-engine, AWAI-4491). Run once, after the E4 PR
 * in kotoba-lang/murakumo (item 1182) has merged and no open PR there touches
 * engine/ or bench/.
 *
 *   node scripts/import-from-murakumo.mts plan   --rev <murakumo main sha>
 *   node scripts/import-from-murakumo.mts import --rev <murakumo main sha> [--source <git url or path>]
 *
 * `import` clones the source at --rev into a temporary directory, keeps only
 * IMPORT_PATHS with `git filter-repo` (history preserved), merges the result
 * into the current branch with --allow-unrelated-histories, and freezes the
 * imported .sh/.mjs files in scripts/ci/policy.mts (decision d-legacy-sh).
 * Rollback: the source repository is untouched; reset this branch.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const IMPORT_PATHS: readonly string[] = [
  "engine/",
  "bench/",
  "osdk/",
  "docs/engine-plan.md",
  "docs/engine-profiles.md",
  "docs/engine-serve.md",
  "docs/inference-roadmap.md",
  "docs/benchmarks.md",
  "docs/media-generation-roadmap.md",
  "docs/positioning-gap.md",
  "docs/positioning-gap.json",
  "docs/engine-comparison.md",
  "docs/engine-comparison.json",
  "docs/assets/header-light.svg",
  "docs/assets/header-dark.svg",
];

const DEFAULT_SOURCE = "https://github.com/kotoba-lang/murakumo.git";

function run(cmd: string, args: string[], cwd: string): string {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed in ${cwd}:\n${r.stderr}`);
  return r.stdout;
}

export function filterRepoArgs(paths: readonly string[] = IMPORT_PATHS): string[] {
  return ["filter-repo", "--force", ...paths.flatMap((p) => ["--path", p])];
}

/** Rewrite the LEGACY_SCRIPTS array of policy.mts to the given sorted list. */
export function freezeLegacy(policySource: string, legacy: string[]): string {
  const body = legacy.length ? `[\n${[...legacy].sort().map((f) => `  ${JSON.stringify(f)},`).join("\n")}\n]` : "[]";
  const re = /export const LEGACY_SCRIPTS: readonly string\[\] = \[[\s\S]*?\];/;
  if (!re.test(policySource)) throw new Error("LEGACY_SCRIPTS not found in policy.mts");
  return policySource.replace(re, `export const LEGACY_SCRIPTS: readonly string[] = ${body};`);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opt = (k: string) => {
    const i = argv.indexOf(k);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const rev = opt("--rev");
  const source = opt("--source") ?? DEFAULT_SOURCE;
  if ((cmd !== "plan" && cmd !== "import") || !rev || !/^[0-9a-f]{7,40}$/.test(rev)) {
    console.error("usage: import-from-murakumo.mts plan|import --rev <sha> [--source <url|path>]");
    process.exit(2);
  }
  const root = resolve(import.meta.dirname, "..");
  if (cmd === "plan") {
    console.log(JSON.stringify({ phase: "VALIDATE_ONLY", source, rev, paths: IMPORT_PATHS, filterRepo: filterRepoArgs() }, null, 2));
    process.exit(0);
  }
  if (run("git", ["status", "--porcelain"], root).trim()) throw new Error("working tree is not clean");
  const tmp = mkdtempSync(join(tmpdir(), "kusanagi-import-"));
  try {
    const clone = join(tmp, "murakumo");
    run("git", ["clone", "--no-local", "--quiet", source, clone], tmp);
    run("git", ["checkout", "--quiet", "-B", "import", rev], clone);
    run("git", filterRepoArgs(), clone);
    run("git", ["fetch", "--quiet", clone, "import"], root);
    run("git", ["merge", "--allow-unrelated-histories", "--no-edit", "-m", `Import the engine from kotoba-lang/murakumo@${rev.slice(0, 12)} with history (AWAI-4491)`, "FETCH_HEAD"], root);
    const files = run("git", ["ls-files"], root).split("\n").filter(Boolean);
    const legacy = files.filter((f) => /\.(sh|mjs)$/.test(f));
    const policyPath = join(root, "scripts", "ci", "policy.mts");
    writeFileSync(policyPath, freezeLegacy(readFileSync(policyPath, "utf8"), legacy));
    run("git", ["add", policyPath], root);
    run("git", ["commit", "--quiet", "-m", `Freeze the ${legacy.length} imported .sh/.mjs files (decision d-legacy-sh)`], root);
    console.log(JSON.stringify({ phase: "VALIDATE_AND_EXECUTE", source, rev, files: files.length, frozenLegacy: legacy.length }, null, 2));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
