# The engine on Vulkan (s-vulkan)

Migration step `s-vulkan` of [positioning-gap.md](positioning-gap.md). The engine runs Qwen3.5-4B greedy decode
on Linux through Vulkan, from the command line (`kusanagi-run-vk`) and behind the OpenAI-compatible server
(`kusanagi-serve-vk`). Everything on the path is Kotoba built by Amu selfhost (KOTOBA-262):

- **The host programs:** `engine/run-vk.kotoba` and `engine/serve-vk.kotoba`, on
  `engine/gpu/vulkan/kusanagi/engine/vk.kotoba` and `engine/src/kusanagi/engine/model/q35vk.kotoba`.
  - Since s-wasm-browser the GPU route is its own root (`engine/gpu/vulkan`; the browser build's is
    `engine/gpu/webgpu`, see [engine-browser.md](engine-browser.md)), so a build picks one by the roots it is given.
  - It is built for `x86_64-linux` by Amu's route B2 (amu ADR 0375).
  - The resulting image maps `libvulkan.so.1` and the RADV driver through the Kotoba loader. It has no glibc and no
    `ld.so`.
- **The kernels:** SPIR-V from Amu's KIR v2 builder, written by `tools/b2/93-engine-dispatch.kotoba modules`. They
  use the engine's ABI: binding 0 W (the GGUF data region, bytes), binding 1 A (the f32 arena), binding 2 P (sixteen
  u32, a dynamic uniform offset per dispatch).
  - Each kernel id is the Metal kernel's id in `engine/src/kusanagi/engine/kernels.kotoba`.
  - The P fields are the ones the Metal step encoder gives the same kernel.

The model file, its digest pin, the profile (`profile.kotoba`) and the arena layout and state slots are
`qwen35.kotoba`'s, unchanged.

## What runs

| | Metal route (`qwen35.kotoba`) | Vulkan route (`q35vk.kotoba`) |
| --- | --- | --- |
| Prompt | batched passes (multi-token kernels) | one token per pass |
| Decode | one token per command buffer | one token per command buffer |
| Kernels | 36 (hand MSL) | 14 single-token ids: mv Q8_0/Q4_K/Q5_K/Q6_K (0-3), emb (4-7), rms1, swiglu, dnf, qkr, attd, argmax (8-13) |
| Drafting (MTP, DFlash) | yes | no |
| Server (`/v1`) | `kusanagi-serve` | `kusanagi-serve-vk`: the same `srv/serve.kotoba`, one token per pass, no drafting |

Each token is one command buffer. It holds the embedding, 32 layers and the head (about 400 dispatches). Every
dispatch is followed by a compute-to-compute memory barrier. The command buffer then ends with a compute-to-host
barrier, is submitted, and the queue is waited on.

## Build and run

The build runs on an x86_64 Linux host. You need an Amu checkout (kotoba-lang/amu, with
`bin/amu-linux-x86_64`), a Vulkan driver, and the pinned model (`unsloth/Qwen3.5-4B-GGUF` @ `e87f176`,
`Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`). Then run:

```
node engine/tools/vulkan-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan --amu-rev REV
```

The harness does these steps:

1. Builds Amu's flattener.
2. Flattens `engine/run-vk.kotoba` with its modules.
3. Compiles the result with `--format b2` into `kusanagi-run-vk`.
4. Writes the SPIR-V.
5. Runs the seven cases of the E4 record (`bench/results/2026-12-16-e4-serve`) and compares each greedy token with
   the Metal engine's oracle. A case that differs is run again up to its first differing pick with `MARGINS 1`, which
   prints the two largest logits. It passes as a near-tie divergence only if the two picks are exactly those two
   logits and they are less than 0.01 apart.

You can also run the image directly:

```
kusanagi-run-vk MODEL SHA256-FILE SPV-DIR IDS STEPS [LAYERS [MARGINS]]
```

The model is refused unless its SHA-256 equals the digest file. The digest is checked before any other read. The
`struct stat` stamp is taken with x86_64 Linux offsets (`base.kotoba` `fd-stamp-os`). `greedy ...` and
`q35vk-ns ...` are printed on stderr. The run needs these environment variables:

- `VK_DRIVER_FILES`: the RADV ICD.
- `MESA_SHADER_CACHE_DISABLE=true`: the shader cache's thread is refused on route B2, which runs single-threaded
  (ADR 0375 E3).

## The server

`engine/serve-vk.kotoba` is the server's entry for the Vulkan route. It runs the same server code as the Metal and
CPU builds (`srv/serve.kotoba`, `srv/tok.kotoba`, `srv/buf.kotoba`), with `q35vk/backend` as its backend:

- **The backend:** op 1 runs one token per pass (`n` = 1), so the server advances the slot one token at a time. The
  head (final norm, the vocabulary matrix and argmax) runs only on the pass whose pick is used. Op 3 reads the pick
  from the arena. Op 0 zeroes the recurrent and KV state. Op 5 answers 1, the most tokens per pass.
- **The platform:** `engine/plat/linux-vk`. The server and the command line look up libSystem names under
  `RTLD_DEFAULT`, with macOS struct layouts and option numbers. This module answers those names with Linux system
  calls, as `engine/plat/linux` does for the CPU build:
  - `socket`, `setsockopt` (macOS option numbers translated), `bind` (the macOS `sockaddr_in` rewritten),
    `listen` and `accept`;
  - `signal` (through `rt_sigaction`);
  - `mach_absolute_time` (`CLOCK_MONOTONIC` in ns), with `mach_timebase_info` answering 1/1;
  - `time`, `_NSGetArgc` and `_NSGetArgv`.

  Every other name goes to the B2 runtime's `dlsym`: its libc subset (`malloc`, `open`, `pread`, `fstat` with the
  Linux layout, and so on), then the objects it loaded (libvulkan). The model loader therefore reads the stat stamp
  with the Linux offsets (`stamp-same-os!` with os 1).

Build and check it on an x86_64 Linux host:

```
node engine/tools/vulkan-serve-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/DATE-s-vulkan-serve --rounds 3 --amu-rev REV
```

The harness builds `kusanagi-serve-vk`, `kusanagi-run-vk` and the SPIR-V, and starts the server on 127.0.0.1
(`--port`, default 18451; 8788, the fleet's ports and 18434 are refused). It records the server's process facts:
child processes, the objects in its maps, and its listening sockets. It then checks the error statuses against the
E4 record and sends the seven E4 cases, streamed and non-streamed. Each case must log the E4 prompt ids, equal the
oracle (or depart only at a near-tie, as above), and stream the same reply as the non-streamed request, ending with
`[DONE]`. The image takes the same flags as `kusanagi-serve`:

```
kusanagi-serve-vk --model MODEL --digest SHA256-FILE --spv SPV-DIR [--port 18434] [--name qwen3.5-4b]
```

### The CPU build's stat stamp

On Linux, the CPU build (`cpu/qwen35.kotoba`) keeps `stamp-same!`, which reads macOS offsets. That is correct and
needs no move to `stamp-same-os!`. `engine/plat/linux` answers `fstat` itself and copies the kernel's Linux
`struct stat` into the macOS arm64 layout `base.kotoba` reads (`st_mtimespec` at 48, `st_ctimespec` at 64,
`st_size` at 96). A move to the Linux offsets would read the translated buffer at the wrong places. Only the Vulkan
build, whose `fstat` is the B2 runtime's own with the Linux layout, uses `stamp-same-os!` with os 1. The contract
test checks both.

## Acceptance

- **On gad (Radeon 8060S, GFX1151, RADV):** see `bench/results/2026-12-16-s-vulkan`, `bench/results/2026-12-17-s-vulkan`
  (taken again after the backend change) and `bench/results/2026-12-17-s-vulkan-serve`.
  - Six of the seven cases equal the oracle on every token.
  - `code` equals it for 4 tokens. At the fifth pick the two largest logits are 15336 and 53277, 0.0009 apart
    (about 23.01). The Vulkan route picks 15336 and the Metal oracle picks 53277; the replies then go different
    ways. The harness reports this as a near-tie divergence, not as equal.
  - The likely cause is a different f32 summation order in the Metal and the Vulkan kernels (hypothesis, not
    isolated per kernel).
- **The server on gad:** see `bench/results/2026-12-17-s-vulkan-serve`. It serves `/v1` over loopback, streamed and
  non-streamed. Six cases equal the oracle and `code` is the same near-tie divergence. The prompt ids equal the E4
  record's, the streamed replies equal the non-streamed ones, and the error statuses equal E4's. The process maps no
  glibc and no `ld.so`. Gate-chat decoded at a median of 27.76 ms per token, with a median time to first token of
  825 ms for 34 prompt tokens.
- **`r-hw-vulkan` as worded (the 7735HS, Radeon 680M): open.** The 7735HS is a live yamata fleet node, and draining
  it is a fleet decision outside this step (`f-7735hs-live`).

## Next

- **Batched prompt passes.** Port the multi-token kernels (`mm`, `dnfn`, `qkn`, `attb`).
- **The 7735HS acceptance**, once the fleet decision is taken.
- **A one-off SIGILL.** One `kusanagi-run-vk` run ended on signal 4 before its first pick. It did not occur again in
  the next 10 runs or in the server record, and its cause is not known (`bench/results/2026-12-17-s-vulkan`).
