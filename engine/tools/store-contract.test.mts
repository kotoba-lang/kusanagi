// Static contract of the model store, the library manifest and the Kotoba model file (s-model-store,
// docs/engine-model-store.md) that runs on any CI host, without Metal, Amu, a model or the network. The live check
// (library against Hugging Face, pull qwen2.5:0.5b with a tampered blob refused, create -f -> show -> run) is
// engine/tools/store-check.mts and needs an Apple Silicon Mac; its record is checked here.
//   node --test engine/tools/store-contract.test.mts
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { GENERATED_PATH, generatedLibrary, libraryText, parseLibrary, readForms, repoRoot as root, sha256 } from "./library.mts";

const read = (p: string) => readFileSync(root + p, "utf8");
const entry = read("engine/cli.kotoba");
const cmd = read("engine/src/kusanagi/cli/cmd.kotoba");
const store = read("engine/src/kusanagi/cli/store.kotoba");
const mf = read("engine/src/kusanagi/cli/modelfile.kotoba");
const sform = read("engine/src/kusanagi/cli/sform.kotoba");
const doc = read("docs/engine-model-store.md");
const text = libraryText();
const lib = parseLibrary(text);

describe("library manifest", () => {
  it("is Kotoba S-form data with license-verified, digest-pinned public HTTPS entries", () => {
    assert.equal(lib.schema, "kusanagi.library.v1");
    assert.ok(lib.entries.length >= 2);
    for (const e of lib.entries) {
      assert.match(e.url, /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/[^/]+\.gguf$/, `${e.name}: a GGUF pinned to a commit`);
      assert.match(e.licenseUrl, /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/LICENSE$/, `${e.name}: license pinned to a commit`);
      assert.equal(e.license, "apache-2.0", `${e.name}: an OSI license the owner gates allow`);
      assert.equal(e.format, "gguf");
    }
    assert.doesNotMatch(text, /\(defn|\(ns /, "data, not code");
  });

  it("holds the acceptance model and the model the engine runs", () => {
    const q25 = lib.entries.find((e) => e.name === "qwen2.5:0.5b");
    assert.ok(q25, "r-mm-library: kusanagi pull qwen2.5:0.5b");
    assert.ok(lib.entries.some((e) => e.name === "qwen3.5:4b" && e.runs && e.sha256 === "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"));
  });

  it("is embedded in the CLI by gen-library.mts, unchanged", () => {
    assert.equal(read(GENERATED_PATH), generatedLibrary(text), "run node engine/tools/gen-library.mts");
    assert.ok(read(GENERATED_PATH).includes(`"${sha256(text)}"`));
    assert.match(store, /\[kusanagi\.cli\.library :as lib\]/);
    assert.match(store, /\(entries-of \(lib\/manifest-text\)\)/, "the built-in manifest comes first, so $KUSANAGI_LIBRARY cannot redefine it");
  });

  it("reads back in the TypeScript and the Kotoba reader alike (same escapes, comments)", () => {
    assert.deepEqual(readForms('(a "b\\"c\\\\d\\ne" :k 12) ; x\n'), [[{ atom: "a" }, 'b"c\\d\ne', { atom: ":k" }, { atom: "12" }]]);
    assert.throws(() => readForms("(a [b])"));
    for (const esc of ["(= d 110) 10", "(= d 116) 9"]) assert.ok(sform.includes(esc), `sform.kotoba decodes ${esc}`);
    assert.match(sform, /\(= c 59\)/, "; comments");
  });
});

describe("model file and create", () => {
  it("dispatches create -f and the show flags", () => {
    assert.ok(entry.includes('(s/eq? cmd "create")'));
    assert.ok(entry.includes("\\n  create "), "usage lists create");
    for (const fl of ["-f", "--file", "--file="]) assert.ok(entry.includes(`"${fl}"`), fl);
    for (const fl of ["--modelfile", "--parameters", "--template", "--system", "--license"]) {
      assert.ok(entry.includes(fl), `show ${fl}`);
      assert.ok(cmd.includes(`"${fl}"`), `cmd.kotoba handles ${fl}`);
      assert.ok(doc.includes(fl), `docs document ${fl}`);
    }
  });

  it("knows from, parameter, system and license, and refuses what the engine cannot apply", () => {
    for (const h of ["from", "parameter", "system", "license"]) assert.ok(mf.includes(`(s/eq? h "${h}")`), h);
    for (const h of ["template", "adapter", "message"]) assert.match(mf, new RegExp(`\\(s/eq\\? h "${h}"\\) "${h} is not supported`), h);
    for (const p of [":num_predict", ":think"]) assert.ok(mf.includes(`(s/eq? key "${p}")`), p);
    assert.match(mf, /:temperature[\s\S]*decodes greedily/);
    assert.ok(mf.includes("(defn render "), "the canonical form show --modelfile prints");
  });

  it("copies a GGUF into the store before hashing it and names layers by digest", () => {
    assert.match(cmd, /"clonefile"/, "copy-on-write where the file system has it");
    assert.match(cmd, /hex \(sha-of f part\)/, "the blob is what was hashed");
    assert.match(cmd, /1179993927/, "GGUF magic");
    for (const m of ["gathering model components", "copying file sha256:", "parsing GGUF", "using existing layer sha256:", "creating new layer sha256:", "writing manifest"]) assert.ok(cmd.includes(m), m);
  });

  it("applies the model file in run: system first, :num_predict as max_tokens, :think as the default", () => {
    assert.match(cmd, /\\"role\\":\\"system\\"/);
    assert.match(cmd, /\\"max_tokens\\":/);
    assert.match(cmd, /\(s\/eq\? \(mf\/think-of cfg\) "false"\) 0/);
    assert.match(entry, /\(bool-flag f n "--think" -1\)/, "absent --think defers to the model file");
  });

  it("documents the model file as a Kotoba S-form next to Ollama's Modelfile", () => {
    for (const w of ["FROM", "PARAMETER", "TEMPLATE", "SYSTEM", "LICENSE", "kusanagi create", "show --modelfile", "v0.40.22"]) assert.ok(doc.includes(w), w);
  });
});

// AWAI-4197 (P2): the digest a model is checked against must not come from whoever supplies the model. The engine's
// sha-verify! takes the expected digest as an argument, so what matters is who fills it in on the `kusanagi` path.
describe("the expected digest is ours, not the caller's", () => {
  it("the CLI has no flag that sets a digest, from an argument or the environment", () => {
    assert.doesNotMatch(entry, /"--(digest|sha256|expect|checksum)=?"/);
    assert.doesNotMatch(cmd, /(getenv|flag)[^\n]*"[^"]*(digest|sha256|checksum)[^"]*"/i);
  });

  it("every kusanagi-serve the CLI starts gets the store's manifest as its digest file", () => {
    const uses = [...cmd.matchAll(/"--digest\\n"\s*([^\n]*)/g)].map((m) => m[1]);
    assert.ok(uses.length >= 2, "run and serve");
    for (const u of uses) assert.match(u, /^\(st\/manifest-path f full\)/);
  });

  it("pull compares the download with the library entry and deletes it on a mismatch", () => {
    assert.match(cmd, /\[hex \(st\/entry-digest e\)/);
    assert.match(cmd, /\(let \[r \(s\/rm-file f src\)\] \(s\/cat4 "digest mismatch/);
  });

  it("no shipped entry point passes a self-supplied digest for a second model file (MTP head, drafter)", () => {
    for (const f of readdirSync(root + "engine").filter((n) => n.endsWith(".kotoba"))) {
      assert.doesNotMatch(read("engine/" + f), /mexpect|load-spec|--(mtp|draft)[a-z-]*digest/, f);
    }
  });
});

describe("store-check record", () => {
  it("has a passing live record from engine/tools/store-check.mts for this manifest", () => {
    const dir = readdirSync(root + "bench/results").filter((d) => d.endsWith("-s-model-store")).sort().at(-1);
    assert.ok(dir, "bench/results/*-s-model-store");
    const base = `bench/results/${dir}/`;
    const summary = JSON.parse(read(base + "summary.json"));
    assert.equal(summary.passed, true);
    assert.equal(summary.acceptance.library, true);
    assert.equal(summary.acceptance.config, true);
    assert.equal(summary.acceptance.libraryModel, "qwen2.5:0.5b");
    assert.equal(summary.manifestSha256, sha256(text), "the record was taken with this manifest");
    assert.deepEqual(summary.kusanagiDylibs, ["/usr/lib/libSystem.B.dylib"]);
    for (const line of read(base + "SHA256SUMS").trim().split("\n")) {
      const [hex, file] = line.split(/\s+/);
      assert.ok(existsSync(root + base + file), file);
      assert.equal(sha256(readFileSync(root + base + file)), hex, `${file} matches SHA256SUMS`);
    }
  });
});
