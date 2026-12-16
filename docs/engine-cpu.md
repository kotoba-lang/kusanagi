# The CPU backend (s-cpu)

Migration step `s-cpu` of [positioning-gap.md](positioning-gap.md), requirement `r-hw-cpu`: the engine runs the
model on the CPU alone, on aarch64-macos and x86_64-linux. The CPU backend is Kotoba compiled by Amu selfhost, like
the rest of the engine; no Node, TypeScript, C, Python or third-party engine is on its path (KOTOBA-262). It computes
the same forward pass as the Metal route (`qwen35` profile, Qwen3.5-4B) on one core, and the same server
(`srv/serve.kotoba`) answers `/v1` with it.

## Build and run

The pinned model is the one of [engine-serve.md](engine-serve.md) (`unsloth/Qwen3.5-4B-GGUF` @ `e87f176`,
`Qwen3.5-4B-Q4_K_M.gguf`, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`). It is refused
unless its SHA-256 equals the digest file, checked in Kotoba before any other read.

**aarch64-macos** (an Apple Silicon Mac, with an `amu` checkout):

```
$AMU/bin/amu compile engine/serve-cpu.kotoba --source-path engine/src --source-path engine/plat/macos --runtime-profile amu-program-metal -o kusanagi-serve-cpu
$AMU/bin/amu compile engine/cpu-gate.kotoba --source-path engine/src --source-path engine/plat/macos --runtime-profile amu-program-metal -o kusanagi-cpu-gate
```

The `amu-program-metal` profile is the route by which an Amu-built Mach-O reaches libSystem (amu ADR 0405); the CPU
backend sends Metal nothing.

**x86_64-linux** (any x86_64 Linux host, with Amu's Linux compiler `bin/x86_64-linux/amu`):

```
node engine/tools/bundle.mts --entry engine/serve-cpu.kotoba --root engine/src --root engine/plat/linux --out serve-cpu.kotoba
KEXE_CAP_RESOURCES_35=$PWD $AMU/bin/x86_64-linux/amu compile $PWD/serve-cpu.kotoba --target x86_64-linux --output $PWD/kusanagi-serve-cpu --format b2
```

and the same two commands with `engine/cpu-gate.kotoba` for `kusanagi-cpu-gate`. Amu's x86_64-linux compiler
takes several modules only in its integer-only closed-project format (`kx64-v1`); the route-B2 image format
(`--format b2`, amu seed/98) and floating-point arithmetic take one source. `engine/tools/bundle.mts` writes that one
source: every module's top-level names get a prefix of their own and `alias/name` references are rewritten, so
nothing can be captured or collide (its tests are in `engine/tools/cpu-contract.test.mts`). It is a build step on the
build host, not part of the program; the program that runs is the Amu-built static ELF alone, with no loader and no
libc. Removing the step needs Amu to take several modules in `--format b2` (gap `amu-b2-modules` in the OaC).

**wasm32-wasi** (s-wasm-wasi; any host with Amu's full compiler, then any WASI preview 1 runtime): the gate only,
since WASI preview 1 has no sockets.

```
node engine/tools/bundle.mts --entry engine/cpu-gate.kotoba --root engine/src --root engine/plat/wasi --out cpu-gate.kotoba
$AMU/seed/bootstrap/aarch64-macos/amu-full-root.macho compile cpu-gate.kotoba --target wasm32-wasi --output kusanagi-cpu-gate.wasm 3<.
```

(on x86_64-linux: `KEXE_CAP_RESOURCES_35=$PWD $AMU/bin/x86_64-linux/amu compile $PWD/cpu-gate.kotoba --target
wasm32-wasi --output $PWD/kusanagi-cpu-gate.wasm`). `--target wasm32-wasi` (amu ADR 0414) links Amu's wasm32 runtime
over `wasi_snapshot_preview1`; `engine/plat/wasi` gives the engine's boot function over that runtime's `kxrt-w-` API
(raw memory, argv, read-only files under the first preopened directory, write, the monotonic clock). The module's only
host is the WASI runtime, and it reads only the directory given to it:

```
mkdir root && ln Qwen3.5-4B-Q4_K_M.gguf root/model.gguf && cp model.sha256 root/
wasmtime run --dir root::. kusanagi-cpu-gate.wasm --model model.gguf --digest model.sha256 --ids 760,6511,314 --steps 8
```

The whole weight file is read into the module's linear memory (2.7 GB of the 4 GiB a wasm32 module can address).

Run (aarch64-macos and x86_64-linux):

```
printf %s 00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4 > model.sha256
./kusanagi-cpu-gate --model Qwen3.5-4B-Q4_K_M.gguf --digest model.sha256 --ids 760,6511,314 --steps 8
./kusanagi-serve-cpu --model Qwen3.5-4B-Q4_K_M.gguf --digest model.sha256 [--port 18434] [--name qwen3.5-4b]
```

`kusanagi-cpu-gate` prints `greedy ...` (the plain greedy decode of the prompt ids) and `cpu-ns ...` (prompt and
decode nanoseconds) on stderr. `kusanagi-serve-cpu` is the server of [engine-serve.md](engine-serve.md) with the CPU
backend: the same routes, limits, loopback-only bind and default port.

## How it is built

```
engine/cpu-gate.kotoba, engine/serve-cpu.kotoba   entries (gate program, server)
engine/plat/macos/kusanagi/engine/plat.kotoba     the boot function: Amu wire 42 in amu-program-metal (dlsym)
engine/plat/linux/kusanagi/engine/plat.kotoba     the boot function on route B2: kxrt-b- loads, stores, system calls
engine/src/kusanagi/engine/cpu/
  fmath.kotoba   f16, exp, log, pow, sin, cos (f64, rounded once to f32), SiLU, sigmoid
  mv.kotoba      Q8_0 / Q4_K / Q5_K / Q6_K matvec over up to 16 tokens, embedding rows
  ops.kotoba     RMSNorm, SwiGLU, the Gated DeltaNet step, gated attention with RoPE, argmax
  qwen35.kotoba  load (digest first), the forward pass, plain greedy decode, the server's backend function
  cli.kotoba     arguments
```

**One engine library, two platforms.** The engine's host code (`base.kotoba`: SHA-256, GGUF index; `profile.kotoba`;
the server) is written against the boot function of amu ADR 0405, `boot(op, a, b)`: load, store, store byte, call a C
function, scratch. On macOS that is libSystem through `dlsym`. On Linux, `engine/plat/linux` gives the same function
over route B2: its `dlsym` answers a fixed table of the names the engine looks up (open, pread, lseek, malloc, write,
sockets, clocks, `_NSGetArgc` / `_NSGetArgv`) and serves each with Linux system calls, translating the macOS layouts
the engine reads (struct stat, sockaddr_in, socket option numbers). Files are opened read-only; a name outside the
table is refused.

**Numerics.** Activations and states are f32, kept as their bit patterns in one Kotoba vector (the arena, about
22.5 M words); weights are read 8 bytes at a time from memory. Norms, the delta rule, attention and SwiGLU follow the
f32 arithmetic of the Metal kernel each stands for (kernels/*.kotoba); the transcendental functions the kernels take
from `precise::` are computed in f64 and rounded once (within one f32 ulp).

A matvec is exact integer arithmetic plus one rounding per row. Each token's input is written in block fixed point:
per 256 values one exponent E (the largest f32 exponent among them) and 30-bit integers m with x = m 2^(E-156),
rounded to nearest, so each value is within 2^-30 of its block's largest. The row's quantized integers are multiplied
with m and summed in i64, the 6-bit / int8 sub-block scales and mins are applied in i64 too, the f16 super-block
scales in f64 once per 256 values, and the row's f64 sum is rounded to f32 once. That is closer to the exact dot
product than Metal's f32 sums, so logits can differ from Metal's in the last bits; the gate is the greedy tokens.

A pass of more than 2 tokens takes its weights rounded to f16, because Metal's does: it multiplies such a pass with
simdgroup matrices (`kernels/quant.kotoba` `mm`) whose weight tile is `half`. The CPU forms each weight as `deq32`
forms it in f32 (Q4_K / Q5_K `d sc q - dm m` fused, Q6_K `(d s) (q - 32)`, Q8_0 `d q`), rounds it to f16 with integer
operations, and multiplies the f16 values with the fixed-point input in i64. Without this the prompt's states differ
from the oracle's by the f16 rounding of every weight, which was enough to change the 5th token of the `code` case.

The reason is cost: Amu's native code guards the rounding mode of every float operation (on x86_64 an MXCSR save, load
and restore around each one), which makes an f32 add or multiply about 5.5 ns on gad against under 1 ns for an
integer one (bench record, `raw/microbench-x86_64-linux.txt`). An earlier build with f32 sub-block sums gave the same
tokens about 10x slower (`raw/f32-build-*`).

**Passes.** The prompt goes through in passes of up to 16 tokens; a matvec walks each weight row once for all tokens
of the pass while the row stays in cache (in a pass of more than 2 tokens each sub-block is rounded to f16 once and
used for every token). The delta-rule state and the KV cache are then updated token by token. Decoding is
one token per pass. The context is 512 positions, as on Metal.

## Limits, as they are today

- One core: Amu has no threads yet on either route (one context and one fuel word per image).
- Scalar: no SIMD in Amu's native code generators. Decode is about 9 s per token on gad (see the bench record);
  speed is step `s-cpu-fast` in the OaC.
- Qwen3.5-4B only (the `qwen35` profile), as on Metal. Greedy decoding only.
- The x86_64-linux build needs the bundling step above.

## The gate

`engine/tools/cpu-check.mts` (a test client, not on the engine path) builds nothing and runs the binaries on the host
it runs on, for every case of the E4 record (`bench/results/2026-12-16-e4-serve/raw/results.json`):

```
node engine/tools/cpu-check.mts gate --bin ./kusanagi-cpu-gate --model Qwen3.5-4B-Q4_K_M.gguf --out DIR --jobs 7
node engine/tools/cpu-check.mts serve --bin ./kusanagi-serve-cpu --model Qwen3.5-4B-Q4_K_M.gguf --out DIR --stream gate-chat,capital,completion
```

`gate` compares the CPU's plain greedy decode of each case's prompt ids with the engine oracle of that record (the
Metal E2 gate program on the same ids). `serve` sends each case to the CPU server's `/v1` and compares the prompt ids
the server logs with llama.cpp's, its tokens with the oracle and its text with the E4 reply. On Linux run it with
loopback only: `unshare -rn sh -c "ip link set lo up && exec node engine/tools/cpu-check.mts serve ..."`. The record
of the runs is [bench/results/2026-12-16-s-cpu](../bench/results/2026-12-16-s-cpu/README.md).
For wasm32-wasi, add `--bin WASMTIME --wasm kusanagi-cpu-gate.wasm` to `gate`; that record is
[bench/results/2026-12-17-s-wasm-wasi](../bench/results/2026-12-17-s-wasm-wasi/README.md) (all 7 cases equal the oracle under
wasmtime on gad).
