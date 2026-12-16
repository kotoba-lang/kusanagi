# 2026-12-17 · s-vulkan-serve: kusanagi-serve on Vulkan serves /v1 (gad RADV)

Migration step `s-vulkan`. This record covers `kusanagi-serve-vk`. It is the engine's OpenAI-compatible server
(`srv/serve.kotoba`, the same server code as the Metal and CPU builds) with the Vulkan route as its backend
(`model/q35vk.kotoba`). It ran on gad and served over loopback. A test client sent the seven cases of the E4 record
to it, streamed and non-streamed. Each reply was compared with the Metal engine's greedy oracle
([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Host:** gad. AMD Ryzen AI Max+ 395, 32 threads, 96 GB. Linux 7.0.0-38-generic.
- **GPU:** Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8. The environment was
  `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/radeon_icd.json` and `MESA_SHADER_CACHE_DISABLE=true`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `2247ce3dc` (main after #1945). The binary was `bin/amu-linux-x86_64`, sha256
  `64f22937…`.
- **Build:** route B2 (`engine/tools/vulkan-build.mts`). `tools/b2/95-flatten` flattened `engine/serve-vk.kotoba`
  with `engine/src` and `engine/plat/linux-vk` into one unit of 22 modules and 552507 bytes. The unit was compiled
  with `--format b2`. The image `kusanagi-serve-vk` is 997688 bytes, sha256 `38e0829d…`.
- **Platform:** `engine/plat/linux-vk`. The server and the command line look up macOS libSystem names: sockets,
  `signal`, mach time and `_NSGetArgc`/`_NSGetArgv`. This module answers those names with Linux system calls, as
  `engine/plat/linux` does for the CPU build. Every other name goes to the B2 runtime's `dlsym`, which serves its libc
  subset and the objects it loaded (libvulkan and the RADV driver).
- **Kernels:** the 15 SPIR-V modules from `tools/b2/93-engine-dispatch modules`. Their sha256 values are in
  `raw/results.json`.
- **Port:** 18451 on 127.0.0.1. The harness refuses 8788, the fleet's ports and the default port 18434.
- **Harness:** `engine/tools/vulkan-serve-check.mts`. Its sha256 is in `raw/results.json`. The harness is a test
  client and is not on the engine path.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-serve-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17-s-vulkan-serve --rounds 3 --amu-rev 2247ce3dc2cb759182940120e86d504c0de085e0
```

## Process

The harness read these values while the server was running (`raw/results.json` under `process`):

- The server had no child processes.
- Its `/proc/PID/maps` held no `libc.so.6` and no `ld-linux`. It held 10 mappings of libvulkan and 5 of the RADV
  driver.
- `ss -ltnp` showed one listening socket, `127.0.0.1:18451`, owned by the server.

## API

`GET /v1/models` listed `qwen3.5-4b`. These error cases returned the same status codes as in the E4 record:

| Request | Status |
| --- | ---: |
| invalid JSON | 400 |
| wrong model | 404 |
| no messages | 400 |
| prompt too long | 400 |
| unknown path | 404 |

## Correctness

Each case was sent twice, non-streamed and with `"stream": true`. The prompt ids the server logged equal the E4
record's in all seven cases. In all seven cases the streamed reply equals the non-streamed one and ends with
`data: [DONE]`.

| Case | API | Prompt tokens | Reply tokens | Finish | Result |
| --- | --- | ---: | ---: | --- | --- |
| gate-chat | chat | 34 | 32 | length | equal |
| capital | chat | 24 | 2 | stop | equal |
| system-ja | chat | 38 | 7 | stop | equal |
| code | chat | 26 | 48 | length | the first 4 equal, then a near-tie divergence |
| multi-turn | chat | 41 | 8 | stop | equal |
| thinking | chat | 19 | 48 | length | equal |
| completion | completions | 7 | 24 | length | equal |

The `code` case departs at the same pick as in the `kusanagi-run-vk` records. After the server stopped, the harness
ran `kusanagi-run-vk` on the case's prompt ids to that pick with `MARGINS 1` (`raw/code-margins.stderr`). At
position 29 the two largest logits are:

| Token | Logit | Picked by |
| --- | --- | --- |
| 15336 | 23.010704 | the Vulkan route |
| 53277 | 23.009813 | the Metal oracle |

They differ by 0.00089. The case counts as a near-tie divergence, not as equal: the two picks must be exactly the
two largest logits and less than 0.01 apart, and every earlier pick must equal the oracle's.

## Timings

The harness sent gate-chat three more times, non-streamed. All three replies equal the oracle. The figures come from
the server's `serve-req` log line (`raw/serve.stderr.txt`). Raw values are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| decode, ms per token (31 steps) | 27.76 | 27.76 | 27.78 |
| time to first token, ms (34 prompt tokens) | 825.4 | 819.7 | 830.9 |

The prompt runs one token per pass because the batched prompt kernels are not ported to the Vulkan route yet. The
server loads and hashes the model once at start, so that time is not in these figures.

`SHA256SUMS` covers `summary.json` and `raw/`.
