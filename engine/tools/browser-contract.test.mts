// Static contract of the browser build (s-wasm-browser, docs/engine-browser.md) that runs on any CI host, without a
// browser, a GPU, Amu or the model. The live check is engine/tools/browser-check.mts on a host with headless Chrome
// and WebGPU (gad); its record is checked here.
//   node --test engine/tools/browser-contract.test.mts
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { repoRoot as root, sha256 } from "./library.mts";

const read = (p: string) => readFileSync(root + p, "utf8");
const VK = "engine/gpu/vulkan/kusanagi/engine/vk.kotoba", WG = "engine/gpu/webgpu/kusanagi/engine/vk.kotoba";
const ORACLE = "bench/results/2026-12-16-e4-serve/raw/results.json";
// the files the record must have been taken with
export const PINNED = ["engine/run-wg.kotoba", WG, "engine/src/kusanagi/engine/model/q35vk.kotoba", "engine/plat/wasi/kusanagi/engine/plat.kotoba",
  "engine/web/host.js", "engine/web/kusanagi.html"];
const publics = (s: string) => [...s.matchAll(/^\(defn ([a-z0-9!?-]+) \[/gm)].map((m) => m[1]).sort();

describe("the two GPU routes", () => {
  it("give model/q35vk the same functions: kusanagi.engine.vk once in engine/gpu/vulkan and once in engine/gpu/webgpu", () => {
    assert.equal(existsSync(root + "engine/src/kusanagi/engine/vk.kotoba"), false, "no route under engine/src: the build picks one by its root");
    for (const f of ["open", "begin!", "disp!", "run!", "arena-u32", "upload-w!", "zero-a!", "arena-base", "stat-os", "max-groups", "now-ns", "vmax-k", "vmax-disp"])
      for (const [name, file] of [["webgpu", WG], ["vulkan", VK]]) assert.ok(publics(read(file)).includes(f), `${name}: ${f}`);
    const q = read("engine/src/kusanagi/engine/model/q35vk.kotoba");
    for (const m of q.matchAll(/\(v\/([a-z0-9!?-]+)/g)) assert.ok(publics(read(WG)).includes(m[1]) && publics(read(VK)).includes(m[1]), `v/${m[1]}`);
  });
  it("leave q35vk no mapped memory of its own: weights, zeroing and reads go through the route", () => {
    const q = read("engine/src/kusanagi/engine/model/q35vk.kotoba");
    assert.doesNotMatch(q, /\(vector-at V [0-9]+\)|\(vector-at \(m-V M\) [0-9]+\)|"memset"/);
    assert.match(q, /\(v\/upload-w! f R V fd dstart dlen\)/);
    assert.match(q, /\(v\/max-groups\)/);
  });
  it("the WebGPU route speaks to the host only through the file gpu, with the host's opcodes", () => {
    const wg = read(WG), host = read("engine/web/host.js");
    assert.match(wg, /\(b\/cstr f mal "gpu"\)/);
    assert.doesNotMatch(wg, /dlopen|vkCreate|typed-cap-call/);
    assert.match(host, /new WebAssembly\.Suspending\(/, "fd_read waits for the GPU in place (JSPI)");
    assert.match(host, /WebAssembly\.promising\(/);
    for (const [op, what] of [[1, "OPEN"], [2, "PIPE"], [3, "UPLOAD"], [4, "BEGIN"], [5, "DISP"], [6, "RUN"], [7, "ZERO"], [8, "READ"]])
      assert.match(host, new RegExp(`//   ${op} ${what}`), what);
    assert.match(read("engine/run-wg.kotoba"), /\(plat\/boot\)/);
  });
});

describe("the s-wasm-browser record", () => {
  const dir = readdirSync(root + "bench/results").filter((d) => d.endsWith("-s-wasm-browser")).sort().at(-1);
  it("exists and passes: each case equals the oracle, or departs only at a near-tie", () => {
    assert.ok(dir, "bench/results/*-s-wasm-browser");
    const g = JSON.parse(read(`bench/results/${dir}/raw/gate.json`));
    const e4 = JSON.parse(read(ORACLE));
    assert.equal(g.rows.length, e4.cases.length);
    assert.equal(g.host.oracleSha256, sha256(readFileSync(root + ORACLE)));
    for (const c of e4.cases) {
      const r = g.rows.find((x: { name: string }) => x.name === c.name);
      assert.ok(r, c.name);
      assert.equal(r.exit, 0, c.name);
      assert.equal(r.promptIdsEqualLlama, true, c.name);
      if (r.equalsEngineOracle) assert.deepEqual(r.greedy, c.oracle.greedy, c.name);
      else {
        assert.ok(r.divergence?.nearTie && r.divergence.margin < 0.01, `${c.name}: differs beyond a near-tie`);
        assert.deepEqual(r.greedy.slice(0, r.oraclePrefix), c.oracle.greedy.slice(0, r.oraclePrefix), c.name);
      }
    }
  });
  it("was taken with the build's current files", () => {
    const g = JSON.parse(read(`bench/results/${dir}/raw/gate.json`));
    for (const f of PINNED) assert.equal(g.host.sources[f], sha256(readFileSync(root + f)), `${f}: rerun browser-check.mts`);
  });
  it("matches its SHA256SUMS", () => {
    const base = `bench/results/${dir}/`;
    for (const line of read(base + "SHA256SUMS").trim().split("\n")) {
      const [hex, file] = line.split(/\s+/);
      assert.equal(sha256(readFileSync(root + base + file)), hex, `${file} matches SHA256SUMS`);
    }
  });
});
