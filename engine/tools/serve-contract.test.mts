// Static contract of kusanagi-serve (E4, docs/engine-serve.md) that runs on any CI host, without Metal or a model.
// The live check (build, serve, compare with the greedy oracle and llama.cpp) is engine/tools/serve-check.mts and
// needs an Apple Silicon Mac; this file keeps the parts a Linux runner can see from failing silently:
// loopback-only bind, the default port outside the fleet's ports, the routes, the user-facing names, the build
// command the docs give, and the generated Unicode table.
//   node --test engine/tools/serve-contract.test.mts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
const entry = read("engine/serve.kotoba");
const serve = read("engine/src/kusanagi/engine/srv/serve.kotoba");
const buf = read("engine/src/kusanagi/engine/srv/buf.kotoba");
const doc = read("docs/engine-serve.md");

// Ports the fleet uses on the same hosts (docs/engine-serve.md); the engine's default must be none of them.
const FLEET_PORTS = [8788, 18230, 18236, 18237, 18497];

describe("kusanagi-serve contract", () => {
  it("binds 127.0.0.1 only", () => {
    // sockaddr_in bytes 4..7 are the address: 127.0.0.1
    assert.match(serve, /\(\+ sa 4\) 127\)[\s\S]{0,40}\(\+ sa 5\) 0\)[\s\S]{0,40}\(\+ sa 6\) 0\)[\s\S]{0,40}\(\+ sa 7\) 1\)/);
    assert.match(serve, /cannot bind 127\.0\.0\.1/);
    assert.doesNotMatch(entry, /--(host|bind|listen)\b/, "no option widens the bind");
  });

  it("defaults to port 18434, outside the fleet's ports", () => {
    const m = entry.match(/flag f argc argv "--port" "(\d+)"/);
    assert.ok(m, "default --port in engine/serve.kotoba");
    assert.equal(m[1], "18434");
    assert.ok(!FLEET_PORTS.includes(Number(m[1])));
  });

  it("serves the documented /v1 routes and /health", () => {
    for (const route of ["/v1/models", "/v1/models/", "/v1/chat/completions", "/v1/completions", "/health"]) {
      assert.ok(buf.includes(`"${route}"`), `route literal ${route}`);
      assert.ok(doc.includes(route.replace(/\/$/, "")), `docs/engine-serve.md names ${route}`);
    }
  });

  it("uses the kusanagi names", () => {
    assert.ok(buf.includes('"kusanagi-serve listening on http://127.0.0.1:"'));
    assert.ok(buf.includes('\\"owned_by\\":\\"kusanagi\\"'));
    assert.match(entry, /usage: kusanagi-serve --model FILE\.gguf --digest FILE\.sha256/);
    // response ids
    for (const id of ['"{\\"id\\":\\"chatcmpl-kusanagi-"', '"data: {\\"id\\":\\"chatcmpl-kusanagi-"', '"{\\"id\\":\\"cmpl-kusanagi-"', '"data: {\\"id\\":\\"cmpl-kusanagi-"'])
      assert.ok(buf.includes(id), `id literal ${id}`);
  });

  it("has no murakumo name left in the engine (the network keeps that name)", () => {
    for (const [name, text] of [["engine/serve.kotoba", entry], ["srv/serve.kotoba", serve], ["srv/buf.kotoba", buf]] as const)
      assert.doesNotMatch(text, /murakumo/i, name);
    assert.match(entry, /^\(ns kusanagi\.serve-main\b/);
    assert.match(serve, /^\(ns kusanagi\.engine\.srv\.serve\b/);
  });

  it("documents the same build command as the entry", () => {
    const cmd = "compile engine/serve.kotoba --source-path engine/src --runtime-profile amu-program-metal";
    assert.ok(entry.includes(cmd), "engine/serve.kotoba header");
    assert.ok(doc.includes(cmd), "docs/engine-serve.md");
    assert.ok(read("README.md").includes(cmd), "README Quick start");
  });

  it("refuses the model before reading it unless its digest matches", () => {
    assert.match(entry, /--digest/);
    assert.match(doc, /refused unless its SHA-256 equals the digest file/);
  });

  it("keeps the generated Unicode table in sync with its generator", (t) => {
    const header = read("engine/src/kusanagi/engine/ucd.kotoba").match(/Unicode (\d+\.\d+)/);
    assert.ok(header, "ucd.kotoba names its Unicode version");
    // The table comes from the JavaScript regex property tables, so only a runtime with the same Unicode version
    // can regenerate it byte for byte; others skip instead of reporting a false difference.
    if (process.versions.unicode !== header[1]) {
      t.skip(`table is Unicode ${header[1]}, this runtime has ${process.versions.unicode}`);
      return;
    }
    const r = spawnSync(process.execPath, [root + "engine/tools/gen-ucd.mts", "--check"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
