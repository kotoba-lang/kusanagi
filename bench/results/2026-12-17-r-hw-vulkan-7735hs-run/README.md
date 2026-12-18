# 2026-12-17 · r-hw-vulkan-7735hs-run: kusanagi-run-vk on the 7735HS (Awai OS, Radeon 680M)

Acceptance record for `r-hw-vulkan` on the owned 7735HS. The device runs Awai OS (Android 17, x86_64), and its Vulkan is
Mesa RADV behind Android's HAL. The image is the same x86_64 route B2 build as on Linux. Amu's route B2 loads Android's
bionic closure and binds `dlopen("libvulkan.so.1")` to the vendor HAL `/vendor/lib64/hw/vulkan.radeon.so`
(kotoba-lang/amu#1949, `tools/b2/55-android.kotoba`). No Android build of the engine is needed. The cases, the oracle
and the pass rule are those of `../2026-12-16-s-vulkan` ([docs/engine-vulkan.md](../../../docs/engine-vulkan.md)).

## Setup

- **Device:** inventory row `7735hs-mq` of the owned-device inventory (network-awai/awai-os
  `android/desktop/pc-ab-device/osdk/device-inventory.json`).
  - Before anything was copied, the harness checked the device's serial (as sha256), ABI, image hash (vbmeta digest)
    and page size against that row (`engine/tools/vulkan-android.mts`). It fails closed on a mismatch, and all four
    matched.
  - CPU: AMD Ryzen 7 7735HS with Radeon Graphics. Memory: 23.8 GB.
  - Build: `Generic/lineage_Generic_x86_64_awai_ab/...:17/CP2A.260605.016`. Kernel `7.3.0-gaef13bd66e42`. SELinux
    enforcing.
  - The runs used the adb `shell` user. The values are in `raw/results.json` under `host.device`.
- **GPU:** AMD Radeon 680M (RADV REMBRANDT) through `vulkan.radeon.so`. The environment was
  `MESA_SHADER_CACHE_DISABLE=true`.
- **Build host:** gad (x86_64 Linux), attached to the device over adb.
- **Model:** `Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.
  The harness checked this sha256 on the device.
- **Compiler:** kotoba-lang/amu `c1f1eec37` (branch of #1949). The binary was `bin/amu-linux-x86_64`, sha256
  `7d8d7f97…`.
- **Build:** route B2. The image `kusanagi-run-vk` is 749240 bytes, sha256 `9b629e7d…`. Its 20 SPIR-V modules are those
  of `tools/b2/93-engine-dispatch modules`, with sha256 values in `raw/results.json`.
- **Tokens per pass:** 16.
- **Device changes:** none. Nothing was flashed or installed. Files went to one directory under `/data/local/tmp`, which
  was removed afterwards.
- **Fleet:** the node stayed in the router and was not drained. The router had 9 of 9 peers ready before and after,
  with the 7735HS lane idle. After the runs, `verify-stability` returned ok (`raw/fleet.json`).

## Reproduce

Put the model on the device once, for example `adb -s SERIAL push Qwen3.5-4B-Q4_K_M.gguf /data/local/tmp/M/`. Then, on
the build host:

```
node engine/tools/vulkan-check.mts --amu $AMU --android SERIAL --inventory device-inventory.json --device-id 7735hs-mq \
  --device-model /data/local/tmp/M/Qwen3.5-4B-Q4_K_M.gguf --out bench/results/2026-12-17-r-hw-vulkan-7735hs-run \
  --amu-rev c1f1eec37c5c6098bd569034eabc93f1136bb8ac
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

The `code` case departs at the same pick as on gad. At position 29, tokens 15336 (the Vulkan route) and 53277 (the Metal
oracle) are the two largest logits, 0.00088 apart (`raw/code-margins.stderr`).

## Timings

The timings come from three more runs of gate-chat, and all three equal the oracle. The raw ns values, with each prompt
pass's own time, are in `raw/results.json` under `timing`.

| | median | min | max |
| --- | ---: | ---: | ---: |
| prompt, ms (34 tokens: passes of 16, 16 and 2) | 739.14 | 738.41 | 739.63 |
| decode, ms per token (31 steps) | 142.65 | 142.65 | 142.76 |

- **Passes:** in rep 1 they took 237.5 ms (16 tokens), 242.0 ms (16 tokens) and 259.4 ms (2 tokens).
- **Wall time:** each run took about 154 s on the device. Most of that is the model's sha256 check before decoding.
- **Scope of the numbers:** they are for this device, image and model. They are not a comparison with other engines.

`SHA256SUMS` covers `summary.json` and `raw/`.
