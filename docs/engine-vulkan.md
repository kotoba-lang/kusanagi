# The engine on Vulkan (s-vulkan)

Migration step `s-vulkan` of [positioning-gap.md](positioning-gap.md). The engine runs Qwen3.5-4B greedy decode
on Linux through Vulkan. Everything on the path is Kotoba built by Amu selfhost (KOTOBA-262):

- **The host program:** `engine/run-vk.kotoba`, `engine/src/kusanagi/engine/vk.kotoba` and
  `engine/src/kusanagi/engine/model/q35vk.kotoba`.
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
| Server (`/v1`) | `kusanagi-serve` | not yet: `run-vk` is a command-line decode only |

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

## Acceptance

- **On gad (Radeon 8060S, GFX1151, RADV):** see `bench/results/2026-12-16-s-vulkan`.
  - Six of the seven cases equal the oracle on every token.
  - `code` equals it for 4 tokens. At the fifth pick the two largest logits are 15336 and 53277, 0.0009 apart
    (about 23.01). The Vulkan route picks 15336 and the Metal oracle picks 53277; the replies then go different
    ways. The harness reports this as a near-tie divergence, not as equal.
  - The likely cause is a different f32 summation order in the Metal and the Vulkan kernels (hypothesis, not
    isolated per kernel).
- **`r-hw-vulkan` as worded (the 7735HS, Radeon 680M): open.** The 7735HS is a live yamata fleet node, and draining
  it is a fleet decision outside this step (`f-7735hs-live`).

## Next

- **`kusanagi-serve` on Linux.** The server's sockets and its CLI's process calls go through macOS symbols
  (`_NSGetArgv`, `posix_spawn`); they need their Linux counterparts.
- **Batched prompt passes.** Port the multi-token kernels (`mm`, `dnfn`, `qkn`, `attb`).
- **The 7735HS acceptance**, once the fleet decision is taken.
