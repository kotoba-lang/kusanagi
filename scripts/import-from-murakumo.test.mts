import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IMPORT_PATHS, filterRepoArgs, freezeLegacy } from "./import-from-murakumo.mts";

describe("engine import", () => {
  it("keeps the engine, its benchmarks, docs and ontologies, and nothing of the network", () => {
    for (const p of ["engine/", "bench/", "osdk/", "docs/positioning-gap.md", "docs/engine-serve.md"]) assert.ok(IMPORT_PATHS.includes(p), p);
    for (const p of IMPORT_PATHS) assert.doesNotMatch(p, /^(src|test|kotoba|tools|hermes|macos-client|docs\/adr)\b/, p);
    assert.deepEqual(filterRepoArgs(["a/", "b.md"]), ["filter-repo", "--force", "--path", "a/", "--path", "b.md"]);
  });
  it("freezes the imported scripts sorted, and only there", () => {
    const src = "x\nexport const LEGACY_SCRIPTS: readonly string[] = [];\ny\n";
    const out = freezeLegacy(src, ["b/run.sh", "a/gate.sh"]);
    assert.match(out, /\[\n  "a\/gate\.sh",\n  "b\/run\.sh",\n\]/);
    assert.ok(out.startsWith("x\n") && out.endsWith("y\n"));
    assert.throws(() => freezeLegacy("nothing", []), /LEGACY_SCRIPTS/);
  });
});
