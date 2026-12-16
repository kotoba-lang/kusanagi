# 2026-12-17 · s-wasm-browser: the engine in headless Chrome on WebGPU (gad RADV), and WebView 157 (s-webview)

Migration step `s-wasm-browser` ([docs/engine-browser.md](../../../docs/engine-browser.md)). The Amu-built module
`kusanagi-run-wg.wasm` ran Qwen3.5-4B greedy decode in a browser page, on the GPU through WebGPU, on the 7 cases of
the E4 record. Each case's greedy tokens were compared with the Metal engine's oracle on the same prompt ids, as for
the Vulkan route (`../2026-12-17b-s-vulkan`).

**Result:** 6 of 7 cases equal the oracle on every token. In `code`, the first 4 tokens are equal and the 5th pick is
a near-tie: at position 29 tokens 15336 and 53277 have the logits 23.010704 and
23.009813, which differ by 0.00089 (`raw/margins-code.stderr.txt`). The Vulkan route picks the
same token at the same position, with the same two logits. Every prompt's ids equal llama.cpp's.

Step `s-webview` did not run the gate: in WebView 157 on the gad Cuttlefish VM, WebGPU gives no adapter (see
[WebView](#webview-157-in-the-gad-cuttlefish-vm-s-webview) below).

## Setup

- **Host:** gad, bare metal. AMD Ryzen AI Max+ 395, 32 threads, 96 GB, Linux 7.0.0-38-generic, Radeon 8060S
  (RADV GFX1151, Mesa 25.2.8). The run was in a network namespace with only loopback (`unshare -n`). Another
  session's `kusanagi-run-vk` used the same GPU for part of the run.
- **Browser:** Chrome for Testing 159.0.8154.107, `chrome-headless-shell-linux64` from
  `storage.googleapis.com/chrome-for-testing-public`. Binary sha256 `48c2a2119e527ef14e1d084676edf2be23aa61ad00e84fac4010b70a4d51176a`. Flags:
  `--headless --no-sandbox --remote-debugging-pipe --enable-unsafe-webgpu --enable-features=Vulkan
  --use-angle=vulkan --use-vulkan=native --ignore-gpu-blocklist`. WebGPU adapter: `amd` /
  `rdna-3`.
- **Model:** `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. The
  module checks the digest before any other read. The page reads the file by range from disk (a `File` set on its
  input by the harness); it is never copied whole.
- **Module:** `kusanagi-run-wg.wasm`, 231,274 bytes, sha256 `dfe3be4444e78d3787eddb746b41d893d0f549c36a36ebe163177b8d103d5034`.
  - The source is kotoba-lang/kusanagi branch `claude/s-wasm-browser`, bundled with `engine/tools/bundle.mts`
    (roots `engine/src`, `engine/gpu/webgpu`, `engine/plat/wasi`). The unit `run-wg.kotoba` is sha256
    `6b49834cd00524096408f337c1a168e9c34207f917d55d4ef6818bb47ea3cf68`.
  - The compiler is kotoba-lang/amu `seed/bootstrap/aarch64-macos/amu-full-root.macho`, sha256
    `1f38c8a3de5cea083d6134e1872bbe1d516924a48fe8a956eb85f872e629d390` (the same binary as the s-wasm-wasi
    record), `--target wasm32-wasi`, on 21mbp. 447 functions.
- **Kernels:** the WGSL of kernel ids 0-13 from amu `8e21732af (kotoba-lang/amu#1948 head, merged as 15534e280)`
  (`tools/b2/93-engine-dispatch.kotoba wgsl DIR`). The bytes equal the pins in amu
  `scripts/seed/wgsl-engine.test.mts`, and amu's gate found each bit-identical to its SPIR-V on Vulkan.
  - `eng-0.wgsl` `9ce89ac2e63fcd13…`
  - `eng-1.wgsl` `99101fd7c345606f…`
  - `eng-2.wgsl` `362d1f0f409349eb…`
  - `eng-3.wgsl` `a5f165bda04227f8…`
  - `eng-4.wgsl` `dbaf3018372efe82…`
  - `eng-5.wgsl` `17baf93c089b6600…`
  - `eng-6.wgsl` `932f5ab006281bcc…`
  - `eng-7.wgsl` `c67c89fdb632f8c6…`
  - `eng-8.wgsl` `a2b0f0a44239a24a…`
  - `eng-9.wgsl` `8e4452cfb2726de0…`
  - `eng-10.wgsl` `54809c3ae393c067…`
  - `eng-11.wgsl` `1e1a54228b5c95cc…`
  - `eng-12.wgsl` `8740d91cc69e61eb…`
  - `eng-13.wgsl` `98ad5a36d2f94745…`
  - `eng-18.wgsl` `390e6f8e326f51bd…`
- **Sources and harness** (`raw/gate.json` `host.sources`):
  - `engine/run-wg.kotoba` `ef1f1ee41b1747b4…`
  - `engine/gpu/webgpu/kusanagi/engine/vk.kotoba` `e7a38ec9ff3a9eba…`
  - `engine/src/kusanagi/engine/model/q35vk.kotoba` `3a5ae1dc5272dec3…`
  - `engine/plat/wasi/kusanagi/engine/plat.kotoba` `f7590de1fec28038…`
  - `engine/web/host.js` `56b13b71291ecf93…`
  - `engine/web/kusanagi.html` `16df8f848020b823…`
  - `engine/tools/browser-check.mts` `643c4bf7d8339207…`
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/bundle.mts --entry engine/run-wg.kotoba --root engine/src --root engine/gpu/webgpu --root engine/plat/wasi --out run-wg.kotoba
$AMU/seed/bootstrap/aarch64-macos/amu-full-root.macho compile run-wg.kotoba --target wasm32-wasi --output kusanagi-run-wg.wasm 3<.
# the WGSL: amu scripts/seed/wgsl-engine.test.mts builds the B2 engine image; then IMAGE wgsl WGSL-DIR
unshare -n node engine/tools/browser-check.mts gate --chrome CHROME --wasm kusanagi-run-wg.wasm --model model.gguf \
  --wgsl WGSL-DIR --out bench/results/2026-12-17-s-wasm-browser --jobs 1 --amu-rev REV
```

Each case is a fresh browser, run one after another (`--jobs 1`). A case that departs from the oracle is run again
up to its first differing pick with `--margins 1`. The harness exits 0 when every case equals the oracle or departs
only at a near-tie (the two picks are the two largest logits, closer than 0.01), and every prompt's ids equal
llama.cpp's. This run exited 0.

## The cases

| Case | Prompt tokens | Tokens | Browser = oracle | Prompt ids = llama.cpp | Prompt, ms per token | Decode, ms per token | Page, s |
| --- | ---: | ---: | --- | --- | ---: | ---: | ---: |
| gate-chat | 34 | 32 | **yes** | yes | 26.91 | 35.42 | 193 |
| capital | 24 | 2 | **yes** | yes | 26.48 | 31.30 | 190 |
| system-ja | 38 | 7 | **yes** | yes | 25.51 | 28.53 | 187 |
| code | 26 | 48 | the first 4 equal, then a near-tie | yes | 27.80 | 30.22 | 219 |
| multi-turn | 41 | 8 | **yes** | yes | 26.28 | 28.77 | 185 |
| thinking | 19 | 48 | **yes** | yes | 25.76 | 29.04 | 187 |
| completion | 7 | 24 | **yes** | yes | 27.66 | 28.75 | 188 |

- **Prompt** is one token per pass, and only the last prompt pass runs the head (the 248,320-row matvec, four
  dispatches here). **Decode** is the steps after the first pick; every decode pass runs the head.
- **Page** is the wall time of one case from the page's `run()`: the module's start, the sha256 of the 2.7 GB model in
  scalar wasm, the weight upload, the 14 pipelines and the decode.
- For comparison, the Vulkan route on the same GPU (`../2026-12-17b-s-vulkan`): gate-chat decode median 26.03 ms per
  token. One run per case here, not a benchmark of WebGPU against Vulkan.

## WebView 157 in the gad Cuttlefish VM (s-webview)

`engine/tools/webview-check.mts` serves the page, the module and the files on a loopback port of gad, maps it into
the VM with `adb reverse` (removed after each run) and opens the page in `org.chromium.webview_shell`. The device is
`127.0.0.1:6520`: Cuttlefish x86_64, Android 17 (`CP4A.261205.010`, userdebug), 4 GB, Android System WebView
157.0.8103.78, Vulkan through gfxstream over the host's RADV.

- **The page, its Worker and the module run** (`raw/webview/webview-module-usage.json`): with no arguments the
  module prints its usage on stderr and exits, and the page posts the result back.
- **WebGPU gives no adapter.** `navigator.gpu` exists, but `requestAdapter()` answers null in the Worker and on the
  page, also with `featureLevel: "compatibility"` (`raw/webview/webview-probe-default.json`). The same holds with
  WebView's debug command line (`/data/local/tmp/webview-command-line`, read by this userdebug build, removed
  afterwards): `--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=native --ignore-gpu-blocklist`, and
  `--enable-unsafe-webgpu --use-webgpu-adapter=opengles --enable-features=WebGPUCompatibilityMode
  --ignore-gpu-blocklist` (`raw/webview/webview-probe-unsafe-webgpu-*.json`). The console says
  `Failed to create WebGPU Context Provider` (`raw/webview/logcat-webgpu.txt`).
- Two runs that read the model (the CPU build `kusanagi-cpu-gate.wasm` on `capital`, and this module without WebGPU
  up to its digest check) did not return a result: the renderer went idle after about 54 s of CPU, with no request
  open. Not diagnosed; the CPU build needs about 3 GB of linear memory in a 4 GB VM.

**Next step for s-webview:** an Awai OS WebView whose GPU path gives WebGPU an adapter, with the RAM and storage for
the 2.7 GB model; then `webview-check.mts gate` with this module.

## What this does not show

- One GPU, one browser build (Chrome on Linux, Vulkan). Other WebGPU back ends (Metal, D3D12) were not run.
- The prompt goes one token per pass; there is no drafting.
- The requirement r-wasm-browser names Qwen2.5-0.5B. The engine runs the qwen35 profile only (s-families).

## Files

- `raw/gate.json`: the host, the browser, the adapter, the sha256 of the module, the kernels, the sources and the
  oracle, and per case its tokens, timings and comparison.
- `raw/gate-*.stderr.txt`: each case's stderr (`greedy ...`, `q35vk-ns ...`). `raw/margins-code.stderr.txt`: the
  margins run of `code`.
- `raw/webview/`: the WebView probes' results and the logcat lines.
- `SHA256SUMS` covers every file here except itself.
