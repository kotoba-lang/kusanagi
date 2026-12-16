# 2026-12-17c · s-vulkan-batched: kusanagi-run-vk with batched prompt passes (gad RADV)

Migration step `s-vulkan`, batched prompt passes. `kusanagi-run-vk` now runs the prompt in passes of up to 16 tokens:

- mm (ids 21-24) does the matvecs. It decodes each weight block once for all the pass's tokens.
- dnfn (id 26) runs the Gated DeltaNet for all the pass's tokens in one dispatch.
- The pass's last token goes through the head.

This is the "after" record. `../2026-12-17c-s-vulkan-pass1` is the "before" record: the same image and kernels with one
token per pass. The cases, the oracle and the pass rule are those of `../2026-12-16-s-vulkan`
([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `b2ed26d98` (main after #1947). The binary was `bin/amu-linux-x86_64`, sha256
  `7d8d7f97…`.
- **Build:** route B2. The image `kusanagi-run-vk` is 707960 bytes, sha256 `dfd12166…`. Its roots are `engine/src`, `engine/gpu/vulkan` and
  `engine`.
- **Kernels:** the 20 SPIR-V modules from `tools/b2/93-engine-dispatch modules`. Their sha256 values are in
  `raw/results.json`.
- **Tokens per pass:** 16, the image's 8th argument. The harness option is `--pass 16`.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17c-s-vulkan-batched --pass 16 --reps 3 --amu-rev b2ed26d981fd3839659fc7d23eb5e4477ba591f3
```

## Correctness

| Case | Prompt tokens | Reply tokens | Result |
| --- | ---: | ---: | --- |
| gate-chat | 34 | 32 | equal |
| capital | 24 | 2 | equal |
| system-ja | 38 | 7 | equal |
| code | 26 | 48 | the first 4 equal, then a near-tie divergence |
| multi-turn | 41 | 8 | equal |
| thinking | 19 | 48 | equal |
| completion | 7 | 24 | equal |

The `code` case departs at the same pick as in every earlier Vulkan record. At position 29 tokens 15336 (the Vulkan
route) and 53277 (the Metal oracle) are the two largest logits, 0.00088 apart (`raw/code-margins.stderr`). With one
token per pass on the same image they are 0.00089 apart (`../2026-12-17c-s-vulkan-pass1`). mm sums in a different order
than mv, so the logits move in the sixth digit. The pick does not change.

## Timings

Three more runs of gate-chat. All three equal the oracle. Raw ns values, with each prompt pass's own time, are in
`raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| prompt, ms (34 tokens: passes of 16, 16 and 2) | 173.54 | 165.34 | 174.93 |
| decode, ms per token (31 steps) | 26.60 | 25.97 | 26.95 |

Per pass, in rep 1 (ms): 63.0 (16 tokens), 62.0 (16 tokens), 40.2 (2 tokens). A 2-token pass runs mv once per token
and dnf once per token.

### Before and after on one image

| | passes of 1 (`-pass1`) | passes of up to 16 (this record) |
| --- | ---: | ---: |
| prompt, ms, median (min .. max) | 779.66 (769.40 .. 781.51) | 173.54 (165.34 .. 174.93) |
| decode, ms per token, median | 26.54 | 26.60 |

`SHA256SUMS` covers `summary.json` and `raw/`.
