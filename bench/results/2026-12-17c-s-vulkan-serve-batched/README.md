# 2026-12-17c · s-vulkan-serve-batched: kusanagi-serve-vk with batched prompt passes (gad RADV)

Migration step `s-vulkan`, batched prompt passes. This is the `kusanagi-serve-vk` record taken again after the
Vulkan backend started taking prompt passes of up to 16 tokens (op 5 answers 16). The cases, the oracle, the client
and the pass rule are the same as in `../2026-12-17-s-vulkan-serve`
([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `b2ed26d98` (main after #1947, which added mm and dnfn). The binary was
  `bin/amu-linux-x86_64`, sha256 `7d8d7f97…`.
- **Build:** route B2. The roots are `engine/src`, `engine/gpu/vulkan`, `engine/plat/linux-vk` and `engine`. The unit is 560396
  bytes. The image `kusanagi-serve-vk` is 1006584 bytes, sha256 `e56a781c…`.
- **Kernels:** the 20 SPIR-V modules from `tools/b2/93-engine-dispatch modules`, including mm (21-24) and dnfn (26).
  Their sha256 values are in `raw/results.json`.
- **Port:** 18451 on 127.0.0.1.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-serve-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17c-s-vulkan-serve-batched --rounds 3 --amu-rev b2ed26d981fd3839659fc7d23eb5e4477ba591f3
```

## Correctness

The server sends a prompt in passes of up to 16 tokens. Gate-chat's 34 tokens go as 16 + 16 + 2. Each case was sent
non-streamed and with `"stream": true`.

- The prompt ids the server logged equal the E4 record's in all seven cases.
- In all seven cases the streamed reply equals the non-streamed one and ends with `data: [DONE]`.
- `/v1/models` lists `qwen3.5-4b`.
- The five error requests return the same status codes as E4: 400, 404, 400, 400 and 404.
- The process has no child processes and maps no `libc.so.6` and no `ld-linux`. It listens on `127.0.0.1:18451`
  only.

| Case | Prompt tokens | Result |
| --- | ---: | --- |
| gate-chat | 34 | equal |
| capital | 24 | equal |
| system-ja | 38 | equal |
| code | 26 | the first 4 equal, then a near-tie divergence |
| multi-turn | 41 | equal |
| thinking | 19 | equal |
| completion | 7 | equal |

The `code` case departs at the same pick as in the earlier records (`raw/code-margins.stderr`, position 29):

| Token | Logit | Picked by |
| --- | --- | --- |
| 15336 | 23.010700 | the Vulkan route |
| 53277 | 23.009819 | the Metal oracle |

They differ by 0.00088 (0.00089 before, with one token per pass). The prompt now sums its matvecs in mm's order, so
the logits moved in the sixth digit.

A first attempt at this record failed every case at the second pick. The backend wrote the head's argmax to arena
word `oTOK` for every pass. The server's first decode step reads the last prompt pass's pick as token `-pr0`, which
is word `oTOK + pr0 - 1`, as on Metal. With a last pass of 2 tokens it read a word that had not been written. The
pass now writes head token j's argmax to `oTOK + j`. `kusanagi-run-vk` feeds its first decode step the same way, so
`../2026-12-17c-s-vulkan-batched` covers this path too. That attempt is not part of this record.

## Timings

Three more gate-chat requests, non-streamed. All three replies equal the oracle. The figures come from the server's
`serve-req` log line (`raw/serve.stderr.txt`). Raw values are in `raw/results.json` under `timing`.

| | this record (passes of up to 16) | `../2026-12-17-s-vulkan-serve` (one token per pass) |
| --- | ---: | ---: |
| time to first token, ms, median (min .. max) | 168.8 (168.3 .. 169.5) | 825.4 (819.7 .. 830.9) |
| decode, ms per token, median (min .. max) | 27.49 (27.43 .. 28.08) | 27.76 (27.76 .. 27.78) |

The two records use different builds: the compiler, the kernels and `q35vk.kotoba` all changed between them.
`../2026-12-17c-s-vulkan-batched` and `../2026-12-17c-s-vulkan-pass1` compare the prompt time on one build, changing
only the tokens per pass.

`SHA256SUMS` covers `summary.json` and `raw/`.
