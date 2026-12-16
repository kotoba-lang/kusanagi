# 2026-12-17 · s-wasm-wasi: the CPU engine as a wasm32-wasi module under wasmtime

Migration step `s-wasm-wasi`, requirement `r-wasm-wasi`. This record runs the CPU backend's gate program
([docs/engine-cpu.md](../../../docs/engine-cpu.md)) as an Amu `--target wasm32-wasi` module (amu ADR 0414) under
wasmtime on gad, on the 7 cases of the E4 record. Its greedy tokens are compared with the engine oracle, and its prompt
ids with llama.cpp's, both from [2026-12-16-e4-serve](../2026-12-16-e4-serve/README.md).

The module is a WASI preview 1 core module, not a component. Its only host is the WASI runtime, and the only directory
it can read is the one given with `--dir`. There are no sockets in preview 1, so only the gate runs, not the server.

## Setup

- **Host:** gad, bare metal, AMD Ryzen AI MAX+ 395 (32 threads), 96 GB, Ubuntu 24.04.2, kernel 7.0.0-38-generic.
  The host was otherwise idle: load average 2.56 at the start and 2.98 at the end (`raw/gate/wasm32-wasi/gate.json`).
  The run was in a network namespace with only loopback (`unshare -n`).
- **WASI runtime:** wasmtime 42.0.1 (`6844a83b5`), the official release `wasmtime-v42.0.1-x86_64-linux.tar.xz`.
  - Tarball sha256 `dd5253f3cb521bb094f9951c3d2c45c746b31e5723b07ce56f162ec9bab44d59` (equal to the release's
    published digest).
  - Binary sha256 `21f8e8f994a96d2267afe4a4c06a6302e78aca20e9438afbf01dd443fe32108b` (`host.binSha256`).
- **Model:** `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`, 2,740,937,888 bytes, sha256
  `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. The module refuses it unless the digest
  matches, and checks that before any other read. The preopened directory held a hard link to the model and the
  digest file, and was removed after the run.
- **Engine source:** kotoba-lang/kusanagi `642074d` (branch `claude/s-wasm-wasi-plat`), bundled with
  `engine/tools/bundle.mts` (roots `engine/src` and `engine/plat/wasi`): `cpu-gate.kotoba` sha256
  `53c4c98a21f8f26388aec5e222c88571866ba2fb523c5bbfc20aa4c95533af0b`.
- **Compiler:** kotoba-lang/amu `c37bfd2a559bf0a93d0d34342d50315f1758cc4c` (amu#1946 merged, `--target wasm32-wasi`;
  the same tree as its head `3045d0661`),
  `seed/bootstrap/aarch64-macos/amu-full-root.macho` sha256
  `1f38c8a3de5cea083d6134e1872bbe1d516924a48fe8a956eb85f872e629d390`, on 21mbp.
- **Module:** `kusanagi-cpu-gate.wasm`, 140,594 bytes, 395 functions, sha256
  `8e88f72648cf82360add645b06af2e49c3662916bee41ea619c824abf66e5392` (`host.wasmSha256`). Rebuilding from the source and
  compiler above gives the same bytes.
- **Harness:** `engine/tools/cpu-check.mts --wasm`, a test client that is not on the engine path.

## Reproduce

```
node engine/tools/bundle.mts --entry engine/cpu-gate.kotoba --root engine/src --root engine/plat/wasi --out cpu-gate.kotoba
$AMU/seed/bootstrap/aarch64-macos/amu-full-root.macho compile cpu-gate.kotoba --target wasm32-wasi --output kusanagi-cpu-gate.wasm 3<.
unshare -n node engine/tools/cpu-check.mts gate --bin wasmtime --wasm kusanagi-cpu-gate.wasm --model Qwen3.5-4B-Q4_K_M.gguf --out OUT --jobs 7
```

The harness runs each case as `wasmtime run --dir OUT/wasm32-wasi/root::. kusanagi-cpu-gate.wasm --model model.gguf
--digest model.sha256 --ids ... --steps N`. It exits 0 only when every case equals the oracle and every prompt's ids
equal llama.cpp's. This record's run checked every case. Its exit was 1, because the sums step then tried to read the
2.7 GB model link under OUT. The harness now removes the preopened directory before it writes the sums, and
`SHA256SUMS` here was written with `cpu-check.mts sums`.

## Gate: plain greedy decode of each case's prompt ids

Each case runs for as many steps as the oracle has tokens. The oracle is the Metal E2 gate program on the same ids,
taken from the E4 record.

| Case | Prompt tokens | Tokens | wasm32-wasi = oracle | Prompt ids = llama.cpp |
| --- | ---: | ---: | --- | --- |
| gate-chat | 34 | 32 | **yes** | yes |
| capital | 24 | 2 | **yes** | yes |
| system-ja | 38 | 7 | **yes** | yes |
| code | 26 | 48 | **yes** | yes |
| multi-turn | 41 | 8 | **yes** | yes |
| thinking | 19 | 48 | **yes** | yes |
| completion | 7 | 24 | **yes** | yes |

## Time

The 7 cases ran at the same time, one wasmtime process each, as in the x86_64-linux run of
[2026-12-16-s-cpu](../2026-12-16-s-cpu/README.md). The engine is scalar and single-threaded in both. The whole run
took 4,299 s.

| Case | wasm32-wasi prompt s | wasm32-wasi decode s/token | x86_64-linux native prompt s (s-cpu) | x86_64-linux native decode s/token (s-cpu) |
| --- | ---: | ---: | ---: | ---: |
| gate-chat | 2778.7 | 35.03 | 592.5 | 10.56 |
| capital | 2194.8 | 37.32 | 481.1 | 10.85 |
| system-ja | 3404.4 | 35.28 | 742.7 | 10.64 |
| code | 2327.2 | 34.85 | 506.4 | 10.35 |
| multi-turn | 3599.5 | 32.92 | 778.9 | 10.66 |
| thinking | 1847.8 | 36.18 | 421.6 | 10.58 |
| completion | 756.8 | 37.23 | 181.9 | 10.72 |

The times come from the module's own `cpu-ns` line, which reads WASI's monotonic clock. Across these cases the
wasm32-wasi build took 4.2–4.7 times as long as the native build for the prompt, and 3.1–3.5 times as long per decode
token. This record does not measure why. One wasmtime process with the whole model in linear memory used about 3.0 GB
of resident memory in a separate 3-token run (`/usr/bin/time`, maxrss 3,008,612 KB).

## Platform notes

- `engine/plat/wasi` reads with `kxrt-w-pread` in a loop until the request is filled. wasmtime answers at most 64 KiB
  per `fd_pread`, where Linux fills a regular file's read in one call.
- Its symbol lookup reads the name table in place. A first version allocated a vector per lookup and used up the
  runtime's vector items (32M) before the weight arena was allocated.

## Raw data

- `raw/gate/wasm32-wasi/gate.json`: host, wasmtime and module sha256, load averages, and per case the tokens and times.
- `raw/gate/wasm32-wasi/gate-<case>.stderr.txt`: each module's own output (`greedy ...`, `cpu-ns ...`).
- `raw/gate/wasm32-wasi/model.sha256`: the digest file given to the module.

`SHA256SUMS` covers every file under this directory except itself.
