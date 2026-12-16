// Static contract of the CPU backend (s-cpu, docs/engine-cpu.md) and of the x86_64-linux bundler, for any CI host:
// no Amu, no model and no network needed. The live gate (the CPU's greedy tokens against the engine oracle on the
// pinned weights, on aarch64-macos and x86_64-linux) is engine/tools/cpu-check.mts; its record is
// bench/results/2026-12-16-s-cpu/.
//   node --test engine/tools/cpu-contract.test.mts
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { bundle, tokenize } from "./bundle.mts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
const cpuDir = "engine/src/kusanagi/engine/cpu/";
const cpuMods = readdirSync(root + cpuDir).filter((f) => f.endsWith(".kotoba")).map((f) => [f, read(cpuDir + f)] as const);
const linux = read("engine/plat/linux/kusanagi/engine/plat.kotoba");
const macos = read("engine/plat/macos/kusanagi/engine/plat.kotoba");
const wasi = read("engine/plat/wasi/kusanagi/engine/plat.kotoba");
const serve = read("engine/src/kusanagi/engine/srv/serve.kotoba");
const doc = read("docs/engine-cpu.md");
const ENTRIES = ["engine/cpu-gate.kotoba", "engine/serve-cpu.kotoba"];
const linuxBundle = (e: string) => bundle(root + e, [root + "engine/src", root + "engine/plat/linux"]);
const wasiBundle = (e: string) => bundle(root + e, [root + "engine/src", root + "engine/plat/wasi"]);
// Amu's wasm32-wasi guest API (amu ADR 0414, seed/82 xw-rt-head-w)
const KXRT_W = ["load64", "store64", "load8", "store8", "state", "alloc", "argc", "argv", "open", "pread", "read", "size",
  "close", "write", "now-ns", "exit"].map((n) => `kxrt-w-${n}`);

const requires = (src: string) => [...src.matchAll(/\[(kusanagi\.[\w.-]+) :as/g)].map((m) => m[1]);

describe("CPU backend contract", () => {
  it("never reaches Metal: the CPU modules, the CPU entries and the server require no Metal module", () => {
    const metal = /^kusanagi\.engine\.(metal|kernels|model\.)/;
    for (const [name, src] of cpuMods) for (const r of requires(src)) assert.doesNotMatch(r, metal, `${name} requires ${r}`);
    for (const e of ENTRIES) for (const r of requires(read(e))) assert.doesNotMatch(r, metal, `${e} requires ${r}`);
    for (const r of requires(serve)) assert.doesNotMatch(r, metal, `srv/serve.kotoba requires ${r}`);
  });

  it("bundles each CPU entry for x86_64-linux with no Metal, Objective-C or wire-42 code in it", () => {
    for (const e of ENTRIES) {
      const b = linuxBundle(e);
      assert.equal(b, linuxBundle(e), `${e}: deterministic`);
      for (const bad of ["typed-cap-call", "MTLCreateSystemDefaultDevice", "newComputePipelineState", "Metal.framework"])
        assert.ok(!b.includes(bad), `${e} bundle holds ${bad}`);
      assert.match(b, /^\(ns kusanagi\.bundle\n  \(:export \[main\]\)\)/);
    }
  });

  it("the linux platform reaches the machine only through the kxrt-b- API and opens files read-only", () => {
    const calls = new Set([...linux.matchAll(/\((kxrt-[\w-]+)/g)].map((m) => m[1]));
    for (const c of calls) assert.match(c, /^kxrt-b-/, `${c} is outside route B2's API`);
    assert.match(linux, /\(sys 257 -100 p 524288 0 0 0\)/, "openat(AT_FDCWD, path, O_RDONLY | O_CLOEXEC)");
    assert.doesNotMatch(linux, /\(sys 2 /, "no open(2) with flags");
    assert.match(macos, /typed-cap-call :gpu\/compute/);
  });

  it("answers every libSystem name the engine looks up on the CPU path", () => {
    const table = linux.match(/\(defn- name-list \[\] :string\s+"([^"]+)"/)![1].trim().split(/\s+/);
    const used = new Set<string>();
    for (const e of ENTRIES) for (const m of linuxBundle(e).matchAll(/--sym f "([A-Za-z_0-9]+)"/g)) used.add(m[1]);
    for (const n of used) assert.ok(table.includes(n), `the linux platform does not answer ${n}`);
    // ids 2.. in table order are served by op 3's cond
    for (let i = 0; i < table.length; i++) assert.ok(linux.includes(`(= id ${i + 2})`), `op 3 serves id ${i + 2} (${table[i]})`);
  });

  it("the wasi platform reaches the host only through Amu's kxrt-w- API, with linux's name table (s-wasm-wasi)", () => {
    const calls = new Set([...wasi.matchAll(/\((kxrt-[\w-]+)/g)].map((m) => m[1]));
    for (const c of calls) assert.ok(KXRT_W.includes(c), `${c} is outside the wasm32-wasi API`);
    const table = (src: string) => src.match(/\(defn- name-list \[\] :string\s+"([^"]+)"/)![1];
    assert.equal(table(wasi), table(linux));
    const names = table(wasi).trim().split(/\s+/);
    for (let i = 0; i < names.length; i++) assert.ok(wasi.includes(`(= id ${i + 2})`) || (i + 2 >= 17 && i + 2 <= 21), `op 3 serves id ${i + 2}`);
    assert.match(wasi, /\(defn- open-ro \[p :i64 fl :i64\] :i64 \(if \(= \(bit-and fl 4294967295\) 0\) \(kxrt-w-open p \(strlen p\)\) -22\)\)/);
    assert.match(wasi, /\(and \(>= id 17\) \(<= id 21\)\) -38/, "sockets answer -ENOSYS");
    assert.match(wasi, /\(defn name \[\] :string "wasm32-wasi"\)/);
    const b = wasiBundle("engine/cpu-gate.kotoba");
    assert.equal(b, wasiBundle("engine/cpu-gate.kotoba"), "deterministic");
    for (const bad of ["typed-cap-call", "kxrt-b-", "MTLCreateSystemDefaultDevice"]) assert.ok(!b.includes(bad), `the wasi gate bundle holds ${bad}`);
  });

  it("serves on the CPU with the same loopback-only server and default port", () => {
    const e = read("engine/serve-cpu.kotoba");
    assert.match(e, /\(s\/listen! f S\)/);
    assert.match(e, /"--port" "18434"/);
    assert.doesNotMatch(e, /--(host|bind|listen)\b/);
  });

  it("documents the build commands the entries name", () => {
    for (const cmd of [
      "compile engine/cpu-gate.kotoba --source-path engine/src --source-path engine/plat/macos --runtime-profile amu-program-metal",
      "compile engine/serve-cpu.kotoba --source-path engine/src --source-path engine/plat/macos --runtime-profile amu-program-metal",
      "node engine/tools/bundle.mts --entry engine/serve-cpu.kotoba --root engine/src --root engine/plat/linux",
      "--target x86_64-linux",
      "--format b2",
      "node engine/tools/bundle.mts --entry engine/cpu-gate.kotoba --root engine/src --root engine/plat/wasi",
      "--target wasm32-wasi",
    ]) assert.ok(doc.includes(cmd), `docs/engine-cpu.md: ${cmd}`);
  });
});

describe("bundle.mts", () => {
  const tree = (files: Record<string, string>) => {
    const d = mkdtempSync(join(tmpdir(), "kusanagi-bundle-"));
    for (const [p, s] of Object.entries(files)) {
      mkdirSync(join(d, p, ".."), { recursive: true });
      writeFileSync(join(d, p), s);
    }
    return d;
  };

  it("renames per module, so a local named like another module's function is not captured", () => {
    const d = tree({
      "src/a/lib.kotoba": "(ns a.lib)\n(defn peek [x :i64] :i64 (+ x 1))\n(defn- fl [x :i64] :i64 x)\n",
      "src/a/two.kotoba": "(ns a.two)\n(defn- fl [x :i64] :i64 (* 2 x))\n",
      "main.kotoba": '(ns m (:require [a.lib :as l] [a.two :as t]) (:export [main]))\n;; l/peek in a comment\n(defn main [] :i64 (let [peek 5] (+ (l/peek peek) (l/fl 1) (t/fl 2) (count ":l/peek" "l/peek"))))\n',
    });
    const b = bundle(join(d, "main.kotoba"), [join(d, "src")]);
    assert.match(b, /\(defn m0--peek \[x :i64\]/);
    assert.match(b, /\(defn- m0--fl /);
    assert.match(b, /\(defn- m1--fl /);
    // the local peek stays a local; the call goes to the module's function
    assert.match(b, /\(let \[peek 5\] \(\+ \(m0--peek peek\) \(m0--fl 1\) \(m1--fl 2\)/);
    assert.match(b, /;; l\/peek in a comment/);
    assert.match(b, /":l\/peek" "l\/peek"/);
    assert.match(b, /\(defn main \[\]/);
  });

  it("refuses a qualified name the target does not define, and a missing namespace", () => {
    const d = tree({
      "src/a/lib.kotoba": "(ns a.lib)\n(defn x [] :i64 1)\n",
      "bad.kotoba": "(ns m (:require [a.lib :as l]) (:export [main]))\n(defn main [] :i64 (l/y))\n",
      "gone.kotoba": "(ns m (:require [a.nope :as n]) (:export [main]))\n(defn main [] :i64 0)\n",
    });
    assert.throws(() => bundle(join(d, "bad.kotoba"), [join(d, "src")]), /does not define y/);
    assert.throws(() => bundle(join(d, "gone.kotoba"), [join(d, "src")]), /a\.nope: 0 files/);
  });

  it("keeps strings with escapes and keywords whole", () => {
    const t = tokenize('(f "a \\" b" :k/w x/y)');
    assert.deepEqual(t.filter((x) => x.kind !== "ws").map((x) => x.text), ["(", "f", '"a \\" b"', ":k/w", "x/y", ")"]);
  });
});
