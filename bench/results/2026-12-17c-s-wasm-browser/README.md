# 2026-12-17c · s-wasm-browser: the browser build again, after the batched Vulkan change (gad RADV)

Migration step `s-wasm-browser` ([docs/engine-browser.md](../../../docs/engine-browser.md)). This is the
`kusanagi-run-wg.wasm` gate taken again. `model/q35vk.kotoba` is shared by the Vulkan and WebGPU routes, and it
changed for the Vulkan route's batched prompt passes (`../2026-12-17c-s-vulkan-batched`).

- **On WebGPU:** each GPU route now declares `max-pass`, the most tokens a prompt pass takes. The WebGPU route says
  1, because Amu writes no WGSL for mm and dnfn yet. On this route q35vk loads only kernel ids 0-13 and runs the prompt
  one token per pass, as before.
- **Other changes:** `engine/run-wg.kotoba` passes `(q/nb)` as the tokens per pass. The head writes its argmax to the
  word `oTOK + j`, which for a one-token pass is `oTOK`, as before.

The cases, the oracle, the browser and the pass rule are those of `../2026-12-17-s-wasm-browser`. That record also
holds the WebView 157 part (`s-webview`), which was not run again here.

## Setup

- **Host:** gad, bare metal. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. The GPU is the Radeon 8060S (RADV, WebGPU
  adapter `amd` / `rdna-3`). The run was in a network namespace with only loopback (`unshare -n`).
- **Browser:** Chrome for Testing 159.0.8154.107 headless shell, sha256 `48c2a2119e527ef1…`. The flags are those of
  the earlier record.
- **Model:** sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. The harness needs the file
  named `model.gguf`, so it was given a symbolic link to the shared model. A hard link would have changed the
  shared file's change time; see `../2026-12-17-s-vulkan-loop`.
- **Module:** `kusanagi-run-wg.wasm`, 236,027 bytes, sha256 `bf6767d56c5ed29fb1b8fe6554774c2d0979f879a2a27530b8a036c44160d33f`.
  - It was bundled with `engine/tools/bundle.mts` (roots `engine/src`, `engine/gpu/webgpu`, `engine/plat/wasi`).
  - It was compiled on 21mbp by kotoba-lang/amu `seed/bootstrap/aarch64-macos/amu-full-root.macho` at
    `15534e280`, sha256 `1f38c8a3de5cea08…`, the binary of the earlier record. The target was `--target wasm32-wasi`.
    The module has 452 functions.
- **Kernels:** the WGSL of kernel ids 0-13 and 18 from amu `15534e280` (`IMAGE wgsl DIR`). The bytes equal the pins
  in amu `scripts/seed/wgsl-engine.test.mts` and the earlier record's (`raw/gate.json` `host.wgsl`).
- **Sources:** pinned in `raw/gate.json` `host.sources`.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/bundle.mts --entry engine/run-wg.kotoba --root engine/src --root engine/gpu/webgpu --root engine/plat/wasi --out run-wg.kotoba
$AMU/seed/bootstrap/aarch64-macos/amu-full-root.macho compile run-wg.kotoba --target wasm32-wasi --output kusanagi-run-wg.wasm 3<.
IMAGE wgsl WGSL-DIR    # IMAGE: amu scripts/seed/wgsl-engine.test.mts buildEngineImage
ln -s Qwen3.5-4B-Q4_K_M.gguf model.gguf
unshare -n node engine/tools/browser-check.mts gate --chrome CHROME --wasm kusanagi-run-wg.wasm --model model.gguf \
  --wgsl WGSL-DIR --out bench/results/2026-12-17c-s-wasm-browser --jobs 1 --amu-rev 15534e2809
```

## The cases

Each case ran in a fresh browser, one after another. The harness exited 0.

| Case | Prompt tokens | Result |
| --- | ---: | --- |
| gate-chat | 34 | equal |
| capital | 24 | equal |
| system-ja | 38 | equal |
| code | 26 | the first 4 equal, then a near-tie divergence |
| multi-turn | 41 | equal |
| thinking | 19 | equal |
| completion | 7 | equal |

Every prompt's ids equal llama.cpp's. At the `code` case's fifth pick, tokens 15336 and 53277 are the two largest
logits, 0.00089 apart (`raw/margins-code.stderr.txt`). That is the same pick and margin as in the earlier record and
in `../2026-12-17c-s-vulkan-pass1`, which also runs one token per pass.

`SHA256SUMS` covers `raw/`.
