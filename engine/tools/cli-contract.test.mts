// Static contract of the kusanagi CLI (s-cli, docs/engine-cli.md) that runs on any CI host, without Metal, Amu or a
// model. The live check (build, then pull -> run -> rm on the pinned model and every other command) is
// engine/tools/cli-check.mts and needs an Apple Silicon Mac; its record is checked here. This file keeps the parts a
// Linux runner can see from failing silently: the eight commands and their Ollama names, loopback only, HTTPS and
// digest-pinned pulls, the fleet's ports refused, the store layout and the s-model-store seam, the docs' build command.
//   node --test engine/tools/cli-contract.test.mts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
const entry = read("engine/cli.kotoba");
const cmd = read("engine/src/kusanagi/cli/cmd.kotoba");
const net = read("engine/src/kusanagi/cli/net.kotoba");
const store = read("engine/src/kusanagi/cli/store.kotoba");
const sys = read("engine/src/kusanagi/cli/sys.kotoba");
const doc = read("docs/engine-cli.md");
const COMMANDS = ["serve", "run", "pull", "list", "ps", "rm", "show", "stop"];
const FLEET_PORTS = [8788, 18230, 18236, 18237, 18497];

describe("kusanagi CLI contract", () => {
  it("dispatches the eight Ollama commands (and the ls alias)", () => {
    for (const c of COMMANDS) {
      assert.ok(entry.includes(`(s/eq? cmd "${c}")`), `engine/cli.kotoba dispatches ${c}`);
      assert.ok(entry.includes(`\\n  ${c} `), `usage lists ${c}`);
      assert.ok(doc.includes(`kusanagi ${c}`), `docs/engine-cli.md documents kusanagi ${c}`);
    }
    assert.ok(entry.includes('(s/eq? cmd "ls")'), "ls is an alias of list");
  });

  it("prints Ollama's table columns and messages", () => {
    assert.match(cmd, /"NAME" 24\) \(s\/pad-right "ID" 16\) \(s\/pad-right "SIZE" 10\) "MODIFIED\\n"/);
    for (const col of ["PROCESSOR", "CONTEXT", "UNTIL"]) assert.ok(cmd.includes(`"${col}`), `ps column ${col}`);
    for (const msg of ["pulling manifest", "verifying sha256 digest", "writing manifest", "success", "deleted '", "couldn't find model \\\"", "bind: address already in use"]) {
      assert.ok(cmd.includes(msg), `message ${msg}`);
    }
    assert.ok(sys.includes('"Error: "'), "errors are printed as Error: ... and exit 1");
    for (const flag of ["--think", "--hidethinking", "--verbose", "--nowordwrap"]) assert.ok(entry.includes(flag), `run takes ${flag}`);
  });

  it("talks to kusanagi-serve on 127.0.0.1 only", () => {
    assert.match(net, /\(b\/poke8 f \(\+ sa 4\) 127\)[\s\S]{0,12}\(b\/poke8 f \(\+ sa 5\) 0\)[\s\S]{0,12}\(b\/poke8 f \(\+ sa 6\) 0\)[\s\S]{0,12}\(b\/poke8 f \(\+ sa 7\) 1\)/);
    assert.doesNotMatch(entry + cmd + net, /KUSANAGI_HOST|--host|--bind/, "no option names another host");
  });

  it("defaults to kusanagi-serve's port and refuses the fleet's", () => {
    assert.match(cmd, /18434 \(s\/parse-nat e\)/);
    for (const p of FLEET_PORTS) assert.ok(cmd.includes(`(= p ${p})`), `port ${p} refused`);
  });

  it("pulls over HTTPS only, pinned by SHA-256", () => {
    assert.match(net, /\(s\/starts\? url "https:\/\/"\)/, "the URL must be https");
    assert.match(net, /kCFStreamPropertyHTTPFinalURL[\s\S]*a redirect left https/, "the final URL after redirects must be https");
    assert.match(store, /\(s\/starts\? \(word l 1\) "https:\/\/"\) \(hex64\? \(word l 2\)\)/, "library entries need an https URL and a digest");
    assert.match(cmd, /\(if \(not \(s\/eq\? got hex\)\)\s*\(let \[r \(s\/rm-file f src\)\]/, "a blob with another digest is deleted");
    const lib = store.match(/\(defn builtin-library \[\] :string([\s\S]*?)\n\n/)![1];
    const lines = [...lib.matchAll(/"([^"\n]+)\\n"/g)].map((m) => m[1].split(" "));
    assert.ok(lines.length >= 1);
    for (const [name, url, digest, size] of lines) {
      assert.match(name, /^[a-z0-9._-]+:[a-z0-9._-]+$/);
      assert.match(url, /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//, `${name}: URL pinned to a commit`);
      assert.match(digest, /^[0-9a-f]{64}$/);
      assert.ok(Number(size) > 0);
    }
  });

  it("keeps the store layout and the s-model-store seam documented", () => {
    for (const p of ["blobs/sha256-", "/manifests/", "/run", "KUSANAGI_LIBRARY", "KUSANAGI_HOME", "KUSANAGI_MODELS"]) {
      assert.ok(store.includes(p), `store.kotoba ${p}`);
      assert.ok(doc.includes(p.replace(/^\//, "")), `docs/engine-cli.md ${p}`);
    }
    assert.match(store, /\(defn library-text /, "library-text is the one place entries come from");
    assert.match(doc, /s-model-store/);
  });

  it("only signals a process that is a kusanagi-serve the CLI started", () => {
    assert.match(store, /\(s\/ends\? \(s\/pid-path f p\) "\/kusanagi-serve"\)/);
    assert.match(cmd, /KUSANAGI_SERVE must name a file called kusanagi-serve/);
  });

  it("documents the same build command as the entry", () => {
    const build = "compile engine/cli.kotoba --source-path engine/src --runtime-profile amu-program-metal";
    assert.ok(entry.includes(build), "engine/cli.kotoba header");
    assert.ok(doc.includes(build), "docs/engine-cli.md");
  });

  it("has a passing live record from engine/tools/cli-check.mts", () => {
    const dir = readdirSync(root + "bench/results").filter((d) => d.endsWith("-s-cli")).sort().at(-1);
    assert.ok(dir, "bench/results/*-s-cli");
    const base = `bench/results/${dir}/`;
    const summary = JSON.parse(read(base + "summary.json"));
    assert.equal(summary.passed, true);
    assert.deepEqual(summary.commandsCovered, COMMANDS);
    assert.equal(summary.acceptance.pullRunRm, true);
    assert.deepEqual(summary.kusanagiDylibs, ["/usr/lib/libSystem.B.dylib"]);
    for (const line of read(base + "SHA256SUMS").trim().split("\n")) {
      const [hex, file] = line.split(/\s+/);
      assert.ok(existsSync(root + base + file), file);
      assert.equal(createHash("sha256").update(readFileSync(root + base + file)).digest("hex"), hex, `${file} matches SHA256SUMS`);
    }
  });
});
