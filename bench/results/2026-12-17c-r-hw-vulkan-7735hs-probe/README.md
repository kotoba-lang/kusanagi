# 2026-12-17 · r-hw-vulkan on the 7735HS: route B2 cannot load Awai OS's Vulkan yet

Requirement `r-hw-vulkan` asks for the engine's oracle gate on the 7735HS, through RADV. The owner allowed taking the
live 7735HS out of the yamata fleet for this check, if it was put back afterwards. Before draining the node, this
probe checked whether a route B2 image can reach Vulkan on it at all. It cannot, so the node was not drained, and
neither `kusanagi-run-vk` nor `kusanagi-serve-vk` ran there.

## The device

`raw/device.txt` was read over `adb` from gad:

- **Node:** the router peer `7735hs-mq-220`. Its tunnel ends at an `adb forward` on gad, from port 18295 to the
  device's port 18236.
- **CPU:** AMD Ryzen 7 7735HS with Radeon Graphics.
- **OS:** Awai OS, which is Android 17. The fingerprint is
  `Generic/lineage_Generic_x86_64_awai_ab/Generic_x86_64:17/CP2A.260605.016/...`.
- **ABI and security:** `x86_64`, SELinux enforcing.
- **Vulkan:** Android's loader `/system/lib64/libvulkan.so`, with the HAL `ro.hardware.vulkan=radeon`, which is
  `/vendor/lib64/hw/vulkan.radeon.so`, Mesa RADV.
- **The probe's user:** `adb shell` (uid 2000), the same user the fleet's `llama-server` runs as.

## The probe

The probe is Amu's route B2 Vulkan probe, `tools/b2/90-vk-probe.kotoba`. It loads `libvulkan` with the Kotoba loader
and calls `vkEnumerateInstanceVersion` and `vkEnumerateInstanceExtensionProperties`. It loads no ICD, so it does not
touch the GPU.

- **Build:** kotoba-lang/amu `15534e280`, compiled from `tools/b2/MANIFEST` with `bin/amu-linux-x86_64` and
  `--format b2`. The image is sha256 `f49db0f83250a78f39339bce6185da1f3189179ddcb3544dfc11392505f7c944`.
- **On the device:** it was copied to `/data/local/tmp/claude-vkprobe/`, run as the `shell` user, and the directory
  was removed afterwards.

| Host | Run | Result |
| --- | --- | --- |
| gad (Ubuntu 24.04, glibc) | no argument | loads `/usr/lib/x86_64-linux-gnu/libvulkan.so.1`; instance version 1.3.275, 24 extensions (`raw/probe-gad.txt`) |
| 7735HS (Awai OS) | no argument | `refused: libvulkan: libvulkan.so.1 was not found in the system library paths` |
| 7735HS (Awai OS) | `/system/lib64/libvulkan.so` | `refused: /system/lib64/libvulkan.so: needed library not found: libziparchive.so` |

`raw/probe-7735hs.txt` holds the device's output. The `exit=0` line in it is the status of the `head` in the
command's pipe, not the probe's.

## What this means

- **The image starts.** The static route B2 executable runs on Awai OS as the `shell` user.
- **Linux paths only.** The B2 runtime looks for `libvulkan.so.1` only on glibc Linux paths (`vk-path-1..3` in
  `tools/b2/01-arch-x86_64.kotoba`).
- **Its loader cannot open Android's libvulkan.** That library is linked against bionic and lists Android system
  libraries such as `libziparchive.so`, which the loader does not find. Its libc exports also carry glibc symbol
  versions (`tools/b2/10-string.kotoba`, `20-printf.kotoba`).
- **What is open:** the engine on the 7735HS needs an Android path in route B2. That path must find Android's system
  libraries and give bionic's libc names. This is engineering work, not a fleet step, and it is open.

## The fleet

The fleet was read before and after the probe with the router's `/health` and yamata's `verify-stability.mts`.

- **Before:** 8 of 8 expected qwen4 lanes ready (minimum 6), and the 7735HS lane `qwen3-8b-q4_k_m` ready.
- **After:** all 9 peers ready, the 7735HS among them.
- **Nothing on the fleet changed:** no router configuration, no `llama-server` process and no tunnel was touched.

No OS was flashed. `SHA256SUMS` covers `raw/`.
