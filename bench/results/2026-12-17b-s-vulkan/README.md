# 2026-12-17b · s-vulkan: kusanagi-run-vk after the GPU route moved to its own root (gad RADV)

Migration step `s-vulkan`, taken again for `s-wasm-browser` ([docs/engine-browser.md](../../../docs/engine-browser.md)).
The model driver `model/q35vk.kotoba` is now shared by the Vulkan and the WebGPU routes:

- `kusanagi.engine.vk` moved from `engine/src` to `engine/gpu/vulkan` (the WebGPU one is `engine/gpu/webgpu`).
- `q35vk` uploads the weights, zeroes the arena and reads it through the route (`upload-w!`, `zero-a!`,
  `arena-base`, `stat-os`), and splits a matvec wider than `max-groups` into row spans. On Vulkan `max-groups` is
  2^32 - 1, so every dispatch is the same as before.
- The top-2 scan of `--margins` keeps its tie rule and allocates no vector per value.

The cases, the oracle and the pass rule are those of `../2026-12-16-s-vulkan`.

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `8e21732af`, the head of kotoba-lang/amu#1948 (merged as `15534e280`). The binary
  was `bin/amu-linux-x86_64`, sha256 `7d8d7f97c73232b8…`. Its `tools/b2/93-engine-dispatch.kotoba` unit now
  includes `tools/spirv_to_wgsl.kotoba` (`engine/tools/vulkan-build.mts`).
- **Other load:** another session's `kusanagi-run-vk` ran on the same GPU for part of this run.
- **The 7735HS and the fleet were not used or touched.**
- **Build:** route B2. The image `kusanagi-run-vk` is 699408 bytes, sha256 `77de260c925315a5…`.

## Reproduce

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17b-s-vulkan --amu-rev 8e21732af
```

## Correctness

| Case | Result |
| --- | --- |
| gate-chat | equal |
| capital | equal |
| system-ja | equal |
| code | the first 4 equal, then a near-tie divergence |
| multi-turn | equal |
| thinking | equal |
| completion | equal |

`code` departs at the same pick as in the earlier records. At position 29 tokens 15336 and 53277 have the
logits 23.010704 and 23.009813, which differ by 0.00089 (`raw/code-margins.stderr`).

## Timings

Three more runs of gate-chat, all equal to the oracle. Raw ns values are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| decode, ms per token (31 steps) | 26.03 | 25.88 | 26.04 |
| prompt, ms per token (one token per pass) | 26.28 | 26.05 | 26.48 |

## Files

`summary.json` (status `PASS_S_VULKAN_RUN`), `raw/` (each run's output and `results.json` with the sources', the
harness', the image's and the modules' sha256), `SHA256SUMS`.
