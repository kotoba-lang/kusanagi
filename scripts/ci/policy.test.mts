import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkPolicy } from "./policy.mts";

describe("repository policy", () => {
  it("refuses a new .sh or .mjs file", () => {
    const r = checkPolicy(["a/run.sh", "b/x.mjs", "c/ok.mts"], () => "");
    assert.equal(r.ok, false);
    assert.equal(r.errors.length, 2);
  });
  it("allows only the frozen legacy scripts", () => {
    assert.equal(checkPolicy(["bench/kernels/gate.sh"], () => "", ["bench/kernels/gate.sh"]).ok, true);
  });
  it("refuses port 8788 and *.gftd.* hosts", () => {
    assert.equal(checkPolicy(["a.md"], () => "listen on 8788").ok, false);
    assert.equal(checkPolicy(["a.md"], () => "https://x.gftd.example").ok, false);
    assert.equal(checkPolicy(["a.md"], () => "port 18236").ok, true);
  });
});
