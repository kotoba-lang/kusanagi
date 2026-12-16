// Static contract of the Vulkan route (s-vulkan, docs/engine-vulkan.md) that runs on any CI host, without a GPU, Amu
// or the model. The live check is engine/tools/vulkan-check.mts on an x86_64 Linux host with RADV (gad); its record
// is checked here.
//   node --test engine/tools/vulkan-contract.test.mts
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { repoRoot as root, sha256 } from "./library.mts";

const read = (p: string) => readFileSync(root + p, "utf8");
const entry = read("engine/run-vk.kotoba");
const vk = read("engine/gpu/vulkan/kusanagi/engine/vk.kotoba");
const q35vk = read("engine/src/kusanagi/engine/model/q35vk.kotoba");
const ORACLE = "bench/results/2026-12-16-e4-serve/raw/results.json";
// the code the record must have been taken with (the route's own files)
const PINNED = ["engine/run-vk.kotoba", "engine/gpu/vulkan/kusanagi/engine/vk.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba"];

describe("Vulkan route sources", () => {
  it("reach native code only through the boot function, with no macOS or Objective-C symbol", () => {
    for (const [name, s] of [["run-vk", entry], ["vk", vk], ["q35vk", q35vk]]) {
      assert.doesNotMatch(s, /_NSGet|objc_|MTL|mach_absolute_time|Foundation\.framework/, `${name}: Linux only`);
    }
    assert.match(entry, /\(typed-cap-call :gpu\/compute :string :string ""\)/, "the boot function comes from wire 42 (95-flatten makes it 85-boot's)");
  });

  it("binds the engine's kernel ABI: W bytes, A floats, P sixteen words through a dynamic uniform offset", () => {
    assert.match(vk, /vmax-k \[\] :i64 36/);
    assert.match(vk, /vkCmdBindDescriptorSets/);
    assert.match(vk, /vkCmdPipelineBarrier2/);
    assert.match(q35vk, /\(defn kernel-ids \[\] :vector-i64 \(vector-i64 0 1 2 3 4 5 6 7 8 9 10 11 12 13\)\)/);
  });

  it("verifies the model's digest before it reads the weights, with the Linux struct stat", () => {
    assert.match(q35vk, /\(b\/sha-verify-os! f R fd expect \(v\/stat-os\)\)/);
    assert.match(q35vk, /\(b\/stamp-same-os! f R fd shv \(v\/stat-os\)\)/);
  });
});

describe("the s-vulkan record", () => {
  const dir = readdirSync(root + "bench/results").filter((d) => d.endsWith("-s-vulkan")).sort().at(-1);
  it("exists and passes", () => {
    assert.ok(dir, "bench/results/*-s-vulkan");
    const summary = JSON.parse(read(`bench/results/${dir}/summary.json`));
    assert.equal(summary.status, "PASS_S_VULKAN_RUN");
    assert.equal(summary.cases.length, 7);
    for (const c of summary.cases) {
      if (c.equalsOracle) continue;
      // a divergence only at a measured near-tie: the engine's pick and the oracle's are the two largest logits
      assert.ok(c.divergence?.nearTie && c.divergence.prefixEqual && c.divergence.margin < summary.tie, `${c.name}: differs from the oracle beyond a near-tie`);
      assert.equal(c.divergence.oracle, c.divergence.secondId, c.name);
    }
    assert.ok(summary.equal >= 6, "at most one near-tie case");
  });

  it("has the Metal oracle's greedy tokens for every case up to a near-tie, on the oracle's prompt ids", () => {
    const raw = JSON.parse(read(`bench/results/${dir}/raw/results.json`));
    const e4 = JSON.parse(read(ORACLE));
    assert.equal(raw.oracle.sha256, sha256(readFileSync(root + ORACLE)));
    assert.equal(raw.model.sha256, "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4");
    for (const c of e4.cases) {
      const r = raw.results.find((x: { name: string }) => x.name === c.name);
      assert.ok(r, c.name);
      assert.equal(r.promptTokens, c.llama.prompt.length, c.name);
      if (r.equalsOracle) assert.deepEqual(r.greedy, c.oracle.greedy, c.name);
      else assert.deepEqual(r.greedy.slice(0, r.oraclePrefix), c.oracle.greedy.slice(0, r.oraclePrefix), c.name);
    }
    for (const t of raw.timing) assert.equal(t.equalsOracle, true, t.tag);
  });

  it("was taken with the route's current files", () => {
    const raw = JSON.parse(read(`bench/results/${dir}/raw/results.json`));
    for (const f of PINNED) assert.equal(raw.sources[f].sha256, sha256(readFileSync(root + f)), `${f}: rerun vulkan-check.mts`);
  });

  it("matches its SHA256SUMS", () => {
    const base = `bench/results/${dir}/`;
    for (const line of read(base + "SHA256SUMS").trim().split("\n")) {
      const [hex, file] = line.split(/\s+/);
      assert.ok(existsSync(root + base + file), file);
      assert.equal(sha256(readFileSync(root + base + file)), hex, `${file} matches SHA256SUMS`);
    }
  });
});

describe("the Vulkan server (kusanagi-serve-vk)", () => {
  const plat = read("engine/plat/linux-vk/kusanagi/engine/plat.kotoba");
  const serve = read("engine/serve-vk.kotoba");
  it("is the shared server with the Vulkan backend, on its own platform module", () => {
    assert.match(serve, /\(plat\/boot\)/);
    assert.match(serve, /\(s\/run f S T \(q35\/backend f M\)\)/);
    assert.match(q35vk, /\(defn backend /);
    assert.doesNotMatch(plat, /_NSGet[A-Za-z]+"\)|objc_|MTL/, "no macOS lookups of its own");
  });
  it("answers only the server's macOS names itself and leaves the rest to the B2 runtime's dlsym", () => {
    const names = /"(socket [^"]+)"/.exec(plat)![1].trim().split(" ");
    assert.deepEqual(names, ["socket", "setsockopt", "bind", "listen", "accept", "signal", "mach_absolute_time", "mach_timebase_info", "time", "_NSGetArgc", "_NSGetArgv"]);
    assert.match(plat, /\(b2-boot 3 \(ld \(b2-boot 4 0 0\)\) w\)/, "other names: the B2 runtime's dlsym");
    assert.doesNotMatch(plat, /SYS-OPENAT|\(sys 257/, "files are opened by the B2 runtime, not here");
  });
  it("reads the stat stamp in each Linux build's own layout", () => {
    // the Vulkan build's fstat is the B2 runtime's (Linux layout): os 1
    assert.match(q35vk, /\(b\/stamp-same-os! f R fd shv \(v\/stat-os\)\)/);
    // the CPU build's fstat is engine/plat/linux's, which copies Linux's struct stat into the macOS layout: os 0
    const linux = read("engine/plat/linux/kusanagi/engine/plat.kotoba");
    assert.match(linux, /\(defn- fstat /);
    assert.match(linux, /"malloc [^"]*\bfstat\b[^"]*"/);
    assert.match(read("engine/src/kusanagi/engine/cpu/qwen35.kotoba"), /\(b\/stamp-same! f R fd shv\)/);
  });

  const sdir = readdirSync(root + "bench/results").filter((d) => d.endsWith("-s-vulkan-serve")).sort().at(-1);
  it("has a passing record: oracle (near-ties apart), prompt ids, streams, errors, the process", () => {
    assert.ok(sdir, "bench/results/*-s-vulkan-serve");
    const s = JSON.parse(read(`bench/results/${sdir}/summary.json`));
    assert.equal(s.status, "PASS_S_VULKAN_SERVE");
    for (const [k, v] of Object.entries(s.checks)) assert.equal(v, true, k);
    assert.equal(s.cases.length, 7);
    for (const c of s.cases) {
      assert.equal(c.promptIdsEqualE4, true, c.name);
      assert.equal(c.streamEqualsNonStream && c.streamDone, true, c.name);
      if (!c.equalsOracle) assert.ok(c.divergence?.nearTie && c.divergence.prefixEqual && c.divergence.margin < s.tie, `${c.name}: beyond a near-tie`);
    }
  });
  it("was taken with the server's current route files, and matches its SHA256SUMS", () => {
    const base = `bench/results/${sdir}/`;
    const raw = JSON.parse(read(base + "raw/results.json"));
    for (const f of ["engine/serve-vk.kotoba", "engine/plat/linux-vk/kusanagi/engine/plat.kotoba", "engine/src/kusanagi/engine/model/q35vk.kotoba", "engine/gpu/vulkan/kusanagi/engine/vk.kotoba"])
      assert.equal(raw.sources[f].sha256, sha256(readFileSync(root + f)), `${f}: rerun vulkan-serve-check.mts`);
    for (const line of read(base + "SHA256SUMS").trim().split("\n")) {
      const [hex, file] = line.split(/\s+/);
      assert.equal(sha256(readFileSync(root + base + file)), hex, `${file} matches SHA256SUMS`);
    }
  });
});
