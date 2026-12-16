# 2026-12-17b · s-vulkan-serve: kusanagi-serve-vk after the GPU route moved to its own root (gad RADV)

The server record taken again for the same change as `../2026-12-17b-s-vulkan`: `kusanagi.engine.vk` in
`engine/gpu/vulkan`, and `model/q35vk.kotoba` reaching the GPU's memory only through the route. The checks are those
of `../2026-12-17-s-vulkan-serve`: on the E4 record's 7 cases, the prompt ids equal E4's, the replies equal the
oracle up to a near-tie, the streams equal the non-streamed replies, the error statuses equal E4's, and the process
maps no glibc or `ld.so`. The server listened on loopback port 18473.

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
- **Build:** route B2 with the roots `engine/src`, `engine/gpu/vulkan`, `engine/plat/linux-vk` and `engine`. The
  image `kusanagi-serve-vk` is 998032 bytes, sha256 `7578e5beb28e0934…`.

## Reproduce

```
node engine/tools/vulkan-serve-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17b-s-vulkan-serve --port 18473 --amu-rev 8e21732af
```

## Result

Status `PASS_S_VULKAN_SERVE`: oracle yes, promptIds yes, stream yes, errors yes, errorsEqualE4 yes, process yes, timing yes. 6 cases equal the oracle and
1 (`code`) is the near-tie of the run record, margin 0.00089.

| gate-chat, 3 streamed rounds | median | min | max |
| --- | ---: | ---: | ---: |
| decode, ms per token | 27.80 | 27.44 | 27.89 |
| time to first token, ms (34 prompt tokens) | 816.26 | 809.32 | 823.64 |

## Files

`summary.json`, `raw/` (the server's stderr, the `code` margins run, the flatten output and `results.json` with the
replies and the sha256 of the sources, the harness,
the images and the modules), `SHA256SUMS`.
