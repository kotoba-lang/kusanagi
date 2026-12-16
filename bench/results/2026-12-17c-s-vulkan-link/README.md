# 2026-12-17c · s-vulkan-link: a new hard link to the model during the hash ends the run on SIGILL (gad RADV)

Migration step `s-vulkan`. This record reproduces the one-off SIGILL of the first `2026-12-17-s-vulkan` attempt. The
cause is in `../2026-12-17-s-vulkan-loop/README.md`.

The harness `engine/tools/vulkan-loop.mts` was given `--link-at 30`. In each run it makes a hard link to the model 30
seconds in, while `kusanagi-run-vk` is still hashing the model. It removes the link when the run ends. The model was a
private copy (same bytes and sha256), so no other reader of the shared model file saw its change time move.

## Setup

- **Host and GPU:** gad, Radeon 8060S Graphics (RADV GFX1151).
- **Model:** a private copy of `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986…`, with one link before the run.
- **Compiler:** amu `b2ed26d98`.
- **Image:** sha256 `dfd12166…`, the image of `../2026-12-17c-s-vulkan-batched`.
- **Case:** gate-chat.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
cp Qwen3.5-4B-Q4_K_M.gguf PRIVATE/Qwen3.5-4B-Q4_K_M.gguf
node engine/tools/vulkan-loop.mts --amu $AMU --model PRIVATE/Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17c-s-vulkan-link --runs 3 --link-at 30 --amu-rev b2ed26d981fd3839659fc7d23eb5e4477ba591f3
```

## Result

All three runs exited with status 132 (signal 4), after 57.3 to 57.8 s, and printed no pick. Each run's stderr
(`raw/run-00N.stderr`) begins:

```
b2: fatal signal 4 at 0x42e223
```

In this image, as in the image of the failed attempt, 0x42e223 is the `ud2` in
`kusanagi-engine-base--stamp-same-os!`. That is the refusal taken when the model's stat stamp after the hash differs
from the stamp before it. In `raw/results.json`, each run's `link.ctimeBefore` and `link.ctimeAfter` show that the
model's change time moved when the link was made (about 30 s into the run). The bytes did not change.

An earlier run of the same reproduction on the pre-merge build (amu `0f3d9302b`) gave the same result: 3 of 3 at
0x42e223. In `../2026-12-17-s-vulkan-loop`, 40 runs without a new link all equal the oracle.

## What this means

- **A new hard link counts as a change.** The stamp check compares the size, the modification time and the change
  time. A new hard link to the model file changes its change time, so a run hashing the model at that moment refuses.
- **The refusal says nothing.** It traps with no message, so it shows only as `fatal signal 4`.
- **Avoiding it:** do not hard-link the pinned model into other workspaces while it may be in use. Use a copy or a
  symbolic link. A symbolic link does not change the target's change time.

`SHA256SUMS` covers `summary.json` and `raw/`.
