# 2026-12-17c · s-vulkan-pass1: kusanagi-run-vk, one prompt token per pass (gad RADV)

Migration step `s-vulkan`. This is the "before" record for the batched prompt passes. The image, the compiler and the
kernels are those of `../2026-12-17c-s-vulkan-batched`. The only difference is the image's 8th argument: 1 token per
prompt pass (`--pass 1`), so every prompt token is its own pass through mv and dnf, as in `../2026-12-17-s-vulkan`.

## Setup

The setup is the same as `../2026-12-17c-s-vulkan-batched`:

- **Host and GPU:** gad, Radeon 8060S Graphics (RADV GFX1151).
- **Model:** sha256 `00fe7986…`.
- **Compiler:** amu `b2ed26d98`.
- **Image:** sha256 `dfd12166…`.
- **Kernels:** the same 20 modules.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17c-s-vulkan-pass1 --pass 1 --reps 3 --amu-rev b2ed26d981fd3839659fc7d23eb5e4477ba591f3
```

## Correctness

Six cases equal the oracle on every token. `code` equals it for 4 tokens, then departs at position 29 at a near-tie:
tokens 15336 and 53277, 0.00089 apart (`raw/code-margins.stderr`).

## Timings

Three more runs of gate-chat. All three equal the oracle. Raw ns values are in `raw/results.json` under `timing`.
Each run has 34 prompt passes.

| | median | min | max |
| --- | ---: | ---: | ---: |
| prompt, ms (34 tokens, one per pass) | 779.66 | 769.40 | 781.51 |
| decode, ms per token (31 steps) | 26.54 | 26.19 | 26.84 |

`SHA256SUMS` covers `summary.json` and `raw/`.
