# 2026-12-17 · s-vulkan-loop: 40 runs of kusanagi-run-vk in a row (gad RADV)

Migration step `s-vulkan`. One attempt at the `2026-12-17-s-vulkan` record ended on signal 4 (SIGILL), and the cause
was not known. This record runs the same build 40 times in a row to look for that failure again.

## Setup

- **Host and GPU:** gad, Radeon 8060S Graphics (RADV GFX1151), Mesa 25.2.8, as in `../2026-12-17-s-vulkan`.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
- **Compiler:** kotoba-lang/amu `2247ce3dc`.
- **Build:** the `kusanagi-run-vk` image was 699072 bytes, sha256 `d74c3b89…`. That is the image the failed attempt
  ran. The sources were kusanagi `2580562`. Their sha256 values are in `raw/results.json`.
- **Case:** gate-chat, 34 prompt tokens and 32 greedy picks. Each run was a new process.
- **The 7735HS and the fleet were not used or touched.**

## Reproduce

```
node engine/tools/vulkan-loop.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17-s-vulkan-loop --runs 40 --amu-rev 2247ce3dc2cb759182940120e86d504c0de085e0
```

This used the first version of `engine/tools/vulkan-loop.mts`. Its sha256 is in `raw/results.json`. Later the
harness gained `--link-at`, and its kernel-log diff was changed (see below).

## Result

All 40 runs exited 0, and every run's 32 picks equal the oracle.

| | median | min | max |
| --- | ---: | ---: | ---: |
| wall time per run, s (model hash included) | 73.90 | 67.49 | 77.74 |
| prompt, ms (34 tokens, one per pass) | 906.1 | 875.6 | 1088.6 |
| decode, ms per token (31 steps) | 26.80 | 25.94 | 32.70 |

Other GPU work ran on gad at the same time, including this step's kernel development runs. The timings are noisier than in
`../2026-12-17-s-vulkan`.

## The kernel log

`kernelLog` in `raw/results.json` was meant to hold the amdgpu and trap lines written during each run. The first
harness compared `dmesg --time-format iso` lines as text. The wall-clock time dmesg prints for an old line can move
between two reads, so old lines showed up as new. Run 1, for example, lists 58 lines from earlier hours.

For this README, each run's lines were filtered to the run's own time window instead. The windows were rebuilt
backwards from the record's write time with each run's `wallNs`.

- **Runs 21 and 22:** `ring gfx_0.0.0 timeout ... device wedged, but recovered through reset`, at 16:28:50 and
  16:30:14 UTC. The pids in those lines are kusanagi-run-vk processes started by hand for this step's kernel development
  (an image with a wrong mm grid). They were not loop runs: runs 21 and 22 both equal the oracle. One of those
  processes printed `refused: vulkan vkQueueSubmit result 4294967292` (VK_ERROR_DEVICE_LOST) and then `b2: fatal
  signal 4`. A device loss is therefore one way to reach signal 4.
- **Runs 1, 2 and 30:** trap lines from other programs (`abi.elf`, `t_f32_*.elf`). These are other jobs on gad.
- **Every other run:** no lines.

The harness now reads `dmesg --raw`. Its seconds-since-boot stamps do not move between reads.

## What caused the earlier SIGILL

The failed attempt is `out/rec2` on gad. Its stderr was:

```
b2: fatal signal 4 at 0x42e223
b2:   fault address 0x42e223, ...
b2:   frame 0x461675 ...
```

The image was rebuilt from the same sources with the same compiler, and it came out bit for bit the same (sha256
`d74c3b89…`). Its symbol table places the address:

- **The trap:** 0x42e223 is a `ud2` in `kusanagi-engine-base--stamp-same-os!`. It is the bounds trap of
  `(vector-at [0] 1)`, which is the engine's refusal.
- **The caller:** the first frame is in `q35vk--load`.

`stamp-same-os!` refuses when the model file's stat stamp after hashing differs from the stamp taken before. The stamp on Linux is the size, the modification time and the change time (`st_ctime`), each time in seconds and nanoseconds. The load had hashed for about
57 s.

On gad the model file had a second hard link, in another agent's workspace:
`kusanagi-s-wasm/out-smoke/wasm32-wasi/root/model.gguf`. That directory was created at 15:20:32 UTC. The failed
gate-chat run started at about 15:20:10 and ended at 15:21:11, so the link was made while the model was being
hashed. Making a hard link changes the file's change time, so the stamp after the hash no longer matched, and the
engine refused.

`../2026-12-17c-s-vulkan-link` runs this on purpose against a private copy of the model. Three runs of 3 ended the
same way, at the same address.

The check worked as designed: it treats a changed change time as a changed file. The failure came from another
workspace hard-linking the shared model while it was being hashed.

`SHA256SUMS` covers `summary.json` and `raw/`.
