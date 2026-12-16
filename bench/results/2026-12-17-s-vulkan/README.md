# 2026-12-17 · s-vulkan: kusanagi-run-vk after the server backend change (gad RADV)

Migration step `s-vulkan`. This is the `kusanagi-run-vk` record taken again. Since the 2026-12-16 record,
`model/q35vk.kotoba` has changed for the server (`kusanagi-serve-vk`, see `../2026-12-17-s-vulkan-serve`):

- `step!` takes the state slot.
- The head runs only on the passes whose pick is used.
- The model loader is shared with the backend.

The cases, the oracle and the pass rule are the same as in `../2026-12-16-s-vulkan`
([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `2247ce3dc` (main after #1945). The binary was `bin/amu-linux-x86_64`, sha256
  `64f22937…`.
- **Build:** route B2 (`engine/tools/vulkan-build.mts`). The image `kusanagi-run-vk` is 699072 bytes, sha256
  `d74c3b89…`. It is the same image the server record's harness built.
- **Kernels:** the 15 SPIR-V modules from `tools/b2/93-engine-dispatch modules`. Their sha256 values are in
  `raw/results.json`.
- **Harness:** `engine/tools/vulkan-check.mts` with `engine/tools/vulkan-build.mts`. Their sha256 values are in
  `raw/results.json`.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17-s-vulkan --reps 3 --amu-rev 2247ce3dc2cb759182940120e86d504c0de085e0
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

The `code` case departs at the same pick as before. At position 29 tokens 15336 and 53277 have the logits
23.010704 and 23.009813, which differ by 0.00089 (`raw/code-margins.stderr`).

## Timings

Three more runs of gate-chat. All three equal the oracle. Raw ns values are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| decode, ms per token (31 steps) | 26.36 | 26.08 | 26.72 |
| prompt, ms per token (one token per pass) | 26.35 | 25.85 | 26.87 |

## An earlier run with the same build

The first attempt at this record used the same sources and the same compiler. Its first run, gate-chat, ended on
signal 4 (SIGILL) after 60.7 s. That is after the model hash (about 57 s) and before the first greedy pick, so no
token was printed. The B2 runtime reported a fault address in the image (`0x42e223`). The other six cases and the
three timing runs of that attempt equalled the oracle, with `code` the same near-tie. The crash did not occur again:
it did not happen in this record's 10 runs or in the server record. Its cause is not known. That attempt is not
part of this record, and it is kept on gad (`out/rec2`).

`SHA256SUMS` covers `summary.json` and `raw/`.
