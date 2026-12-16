# 2026-12-16 · s-vulkan: the engine decodes on Vulkan (gad RADV)

Migration step `s-vulkan`. This record covers `kusanagi-run-vk`, the engine's Qwen3.5 greedy decode on the Vulkan
route ([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)). It was run on the seven cases of the E4 record and
compared with the Metal engine's greedy oracle on the same prompt ids.

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`, sha256
  `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. It was read in place.
- **Compiler:** kotoba-lang/amu `feedc9b65` (PR #1945 with #1944). The binary was `bin/amu-linux-x86_64`, sha256
  `a896501a…`.
- **Build:** route B2. The unit was made with `tools/b2/95-flatten` and compiled with `--format b2`. The image
  `kusanagi-run-vk` is 694328 bytes, sha256 `72add7d9…`. It maps no glibc and no `ld.so`.
- **Kernels:** the 15 SPIR-V modules written by `tools/b2/93-engine-dispatch modules`. Their sha256 values are in
  `raw/results.json` and equal amu's MODULES pins.
- **Oracle:** `bench/results/2026-12-16-e4-serve/raw/results.json`. For each case it holds the Metal engine's greedy
  tokens (`cases[].oracle.greedy`) and the prompt ids (`cases[].llama.prompt`, which equal the engine's own
  tokenization).
- **Harness:** `engine/tools/vulkan-check.mts`. Its sha256 is in `raw/results.json`. The harness is a test client and
  is not on the engine path.
- **The 7735HS was not used or touched.**

## Reproduce

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-16-s-vulkan --reps 3 --amu-rev feedc9b65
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

On `code` the harness ran the case again to the fifth pick with `MARGINS 1` (`raw/code-margins.stderr`). At that
pick (position 29) the two largest logits on the Vulkan route are:

| Token | Logit | Picked by |
| --- | --- | --- |
| 15336 | 23.010704 | the Vulkan route |
| 53277 | 23.009813 | the Metal oracle |

They differ by 0.00089. After that pick the two replies go different ways.

A different f32 summation order in the two kernel sets is a likely cause. This is a hypothesis; it was not isolated
per kernel. The harness counts the case as a near-tie divergence, not as equal: the two picks must be exactly the
two largest logits and less than 0.01 apart.

## Timings

Three more runs of gate-chat, each with 34 prompt tokens and 32 reply tokens. All three equal the oracle. Raw ns
values are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| decode, ms per token (31 steps) | 25.92 | 25.81 | 26.58 |
| prompt, ms per token (one token per pass) | 25.60 | 25.25 | 26.23 |

The prompt runs one token per pass because the batched kernels are not ported yet. Each run also hashes the 2.7 GB
model in Kotoba before it reads the model (about 57 s); that time is in `wallNs` and not in the figures above.

For reference only: the E4 record's Metal run of the same case on an M1 Max decoded at 16.7 ms per token. That host
was shared and is different hardware, so the two figures are not a comparison of the routes.

`SHA256SUMS` covers `summary.json` and `raw/`.

## After the merge with s-cpu

This record was taken on the branch before s-cpu (#8) landed on main. That merge adds a server backend function to
`model/qwen35.kotoba`, which the Vulkan route does not call. On the merged tree the image is 698568 bytes, and
gate-chat was run once more on gad: all 32 greedy tokens equal the oracle. The pins in `raw/results.json` are those of
the run above. `engine/tools/vulkan-contract.test.mts` checks the route's own three files against them.
