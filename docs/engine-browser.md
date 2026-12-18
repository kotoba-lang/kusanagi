# The engine in a browser (s-wasm-browser, s-webview)

Migration steps `s-wasm-browser` and `s-webview` of [positioning-gap.md](positioning-gap.md). The engine runs
Qwen3.5-4B greedy decode in a browser page, on the GPU through WebGPU. Everything on the engine path is Kotoba built
by Amu selfhost (KOTOBA-262); the page's JavaScript is the host, as wasmtime is for the WASI build:

- **The module:** `engine/run-wg.kotoba` with `model/q35vk.kotoba` (the Vulkan route's model driver),
  `engine/gpu/webgpu/kusanagi/engine/vk.kotoba` (the GPU route) and `engine/plat/wasi` (the WASI platform of
  [engine-cpu.md](engine-cpu.md)), bundled by `engine/tools/bundle.mts` and compiled by Amu `--target wasm32-wasi`.
- **The kernels:** WGSL that Amu's `tools/spirv_to_wgsl.kotoba` writes from the engine kernels' SPIR-V (amu ADR 0379,
  `tools/b2/93-engine-dispatch.kotoba wgsl DIR`). Amu's gate checks every kernel id's WGSL in Chrome against its
  SPIR-V on Vulkan, bit for bit (amu `docs/evidence/wgsl-engine-gate-20261217`).
- **The host:** `engine/web/host.js`, a dedicated Worker. It gives the module `wasi_snapshot_preview1` over the files
  the page hands it, and WebGPU as one more file, `gpu`. `engine/web/kusanagi.html` is the page.

## Two GPU routes, one model driver

`model/q35vk.kotoba` drives the GPU through `kusanagi.engine.vk`. There are two modules of that name, one per root:

| | `engine/gpu/vulkan` | `engine/gpu/webgpu` |
| --- | --- | --- |
| Used by | `kusanagi-run-vk`, `kusanagi-serve-vk` (Amu route B2, x86_64 Linux) | `kusanagi-run-wg` (Amu `--target wasm32-wasi`) |
| Device | `libvulkan.so.1` through the boot function | the host's `gpu` file: one command record per write |
| Kernels | `eng-K.spv` | `eng-K.wgsl`, translated from the same SPIR-V |
| Weights | read into mapped W memory | the host copies the file's bytes into W (`UPLOAD`) |
| Arena reads | the mapped arena | `READ` into the module's memory |
| Widest grid | the head's 248,320 rows in one dispatch | 65,535 workgroups per dimension: wider matvecs go in row spans |
| Tokens per prompt pass (`max-pass`) | up to 16 (mm, dnfn; [engine-vulkan.md](engine-vulkan.md)) | 1: Amu writes no WGSL for mm and dnfn yet |

A build picks the route by its roots, so no file under `engine/src` names a route. A row span is its own dispatch
over its rows' weights and outputs. A row's value does not depend on the other rows, so the result is the same.

The `gpu` file's commands are listed at the top of `host.js`. A command that has an answer (open, pipeline, upload,
run, read) is followed by a read of the file, and the host's `fd_read` is a `WebAssembly.Suspending` import (JSPI).
The module waits for the GPU in place, with no change to Amu's runtime. All dispatches of a token are recorded
into one list and run as one compute pass, which orders their storage accesses.

## Build and run

The module is built on a Mac with Amu's `seed/bootstrap/aarch64-macos/amu-full-root.macho`. The WGSL is built on an
x86_64 Linux host with `bin/amu-linux-x86_64` (the B2 image of `93-engine-dispatch`, as for the SPIR-V):

```
node engine/tools/bundle.mts --entry engine/run-wg.kotoba --root engine/src --root engine/gpu/webgpu --root engine/plat/wasi --out run-wg.kotoba
$AMU/seed/bootstrap/aarch64-macos/amu-full-root.macho compile run-wg.kotoba --target wasm32-wasi --output kusanagi-run-wg.wasm 3<.
B2-ENGINE-IMAGE wgsl WGSL-DIR          # amu scripts/seed/wgsl-engine.test.mts builds the image
```

`engine/tools/browser-check.mts` runs it in Chrome headless shell with WebGPU and the DevTools protocol on a pipe:

```
unshare -n node engine/tools/browser-check.mts gate --chrome CHROME --wasm kusanagi-run-wg.wasm --model model.gguf --wgsl WGSL-DIR --out OUT --jobs 4
```

Each case is a fresh browser. The harness sets the module, the model (named `model.gguf`), its digest file and the
kernels on the page's file inputs, so the page reads the model from disk by range and never copies it whole. The
module verifies the model's sha256 before it reads anything else, then uploads the weights. It prints `greedy ...`
and `q35vk-ns ...`. With `--margins 1` it also prints `top2 ...` per pick.

`engine/tools/webview-check.mts` runs the same page in Android System WebView over `adb`. It serves the page, the
module and the files on a loopback port of the host, which it maps into the device with `adb reverse` and removes
afterwards. The page fetches its job, reads the files by Range requests and posts the result back.

## Results

See [`bench/results/2026-12-17-s-wasm-browser`](../bench/results/2026-12-17-s-wasm-browser/README.md).

On gad (Radeon 8060S, RADV) in Chrome headless shell 159, on the 7 cases of the E4 record and on the same prompt
ids, 6 cases equal the Metal engine's greedy oracle on every token. In `code` the 5th pick is a near-tie: the two
largest logits are 0.00089 apart, and the Vulkan route picks the same token with the same two logits. On
gate-chat a decode token took 35.4 ms (Vulkan on the same GPU: 26.0 ms). A page takes about 190 s per case; most
of it is the module's sha256 of the 2.7 GB model in scalar wasm and the weight upload. These are single runs, not a
benchmark.

The Vulkan route was taken again after the move to `engine/gpu/vulkan`
([`2026-12-17b-s-vulkan`](../bench/results/2026-12-17b-s-vulkan/README.md),
[`2026-12-17b-s-vulkan-serve`](../bench/results/2026-12-17b-s-vulkan-serve/README.md)); both pass as before.

## What is open

- **WebView (`s-webview`):** WebView 157.0.8103.78 in the gad Cuttlefish VM (Android 17) exposes `navigator.gpu`,
  but `requestAdapter()` answers null, on the page and in the Worker, including with WebView's debug command line
  (`--enable-unsafe-webgpu --ignore-gpu-blocklist`, Vulkan or the OpenGL ES compatibility adapter). The console
  says `Failed to create WebGPU Context Provider`. The VM's GPU is gfxstream over the host's RADV. The page, the
  Worker and the module run and the result reaches the harness, so the WebGPU adapter is the missing piece. Next:
  an Awai OS WebView whose GPU path gives WebGPU an adapter, with the RAM and storage for the 2.7 GB model (this VM
  has 4 GB and 1.2 GB free on /data); then `webview-check.mts gate`.
- The prompt goes one token per pass, as on the Vulkan route. There is no drafting.
- One browser build and one GPU. Other WebGPU back ends (Metal, D3D12) were not run.
