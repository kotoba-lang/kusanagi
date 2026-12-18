# 2026-12-17 · r-hw-vulkan-7735hs-serve: kusanagi-serve-vk on the 7735HS (Awai OS, Radeon 680M)

Acceptance record for `r-hw-vulkan`, server half, on the owned 7735HS. The device, the identity check, the model and
the fleet record are those of `../2026-12-17-r-hw-vulkan-7735hs-run`. The checks are those of
`../2026-12-17c-s-vulkan-serve-batched` ([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Server:** `kusanagi-serve-vk` ran on the device, bound to the device's `127.0.0.1:18451`. The build host reached it
  through `adb forward tcp:18451 tcp:18451`. The forward was removed afterwards, and the fleet's own adb forward was left
  as it was.
- **Compiler:** kotoba-lang/amu `6627e6de0` (branch of #1949). Its one change after `c1f1eec37` is in the glibc import
  path, and route B2's Android path is the same in both.
- **Images:** `kusanagi-serve-vk` is 1043816 bytes, sha256 `6c6c598b…`. `kusanagi-run-vk`, used for the near-tie margin,
  is 749296 bytes, sha256 `b8ee3d20…`.
- **Device changes:** none. Nothing was flashed or installed. Files went to one directory under `/data/local/tmp`, which
  was removed afterwards.

## Reproduce

```
node engine/tools/vulkan-serve-check.mts --amu $AMU --android SERIAL --inventory device-inventory.json --device-id 7735hs-mq \
  --device-model /data/local/tmp/M/Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17-r-hw-vulkan-7735hs-serve \
  --amu-rev 6627e6de0
```

## Correctness

All seven checks pass (`summary.json`):

- **Cases:** on the seven E4 cases, streamed and non-streamed, the prompt ids equal E4's. Six replies equal the oracle,
  and `code` departs at the same near-tie as in the run record (margin 0.00088). The streams equal the non-streamed
  replies.
- **Errors:** the error statuses equal E4's: bad JSON 400, wrong model 404, no messages 400, too long 400, unknown path
  404.
- **Process:** facts read from the device's `/proc`:
  - no child processes;
  - neither glibc nor `ld-linux` mapped;
  - neither bionic's `libc.so` nor `linker64` mapped;
  - the HAL `vulkan.radeon.so` mapped;
  - one listening socket, `127.0.0.1:18451`.

## Timings

gate-chat, 3 rounds, all equal to the oracle. The raw values are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| time to first token (server), ms, 34 prompt tokens | 857.68 | 857.37 | 859.25 |
| decode, ms per token (31 steps) | 142.93 | 142.77 | 143.07 |

The client's time to first token includes adb forwarding and was 927 to 987 ms. The numbers are for this device, image
and model.

`SHA256SUMS` covers `summary.json` and `raw/`.
