# 2026-12-16 · s-cpu: the engine on the CPU alone

Migration step `s-cpu`, requirement `r-hw-cpu`: "The engine passes the oracle gate CPU-only on aarch64-macos and
x86_64-linux." This record runs the CPU backend ([docs/engine-cpu.md](../../../docs/engine-cpu.md)) on both hosts:
- the gate program on the 7 cases of the E4 record;
- the CPU server's `/v1` on all 7 cases on gad and 2 on the Mac.

Both are compared with the engine oracle and llama.cpp's prompt ids recorded in
[2026-12-16-e4-serve](../2026-12-16-e4-serve/README.md).

## Setup

- **aarch64-macos:** 21mbp, MacBook Pro, Apple M1 Max (10 cores), 32 GB, macOS 26.4. The host was shared with other
  work, and the gate processes ran at nice 5. Load averages were 119–126 at the start of the gate and 43–61 at its end
  (`raw/gate/aarch64-macos/gate.json`), and 57–71 and 22–26 around the server run
  (`raw/serve/aarch64-macos/serve.json`).
- **x86_64-linux:** gad, bare metal, AMD Ryzen AI MAX+ 395 (32 threads), 96 GB, Ubuntu 24.04.2, kernel
  7.0.0-38-generic. The host was otherwise idle: load average 2.6 at the start, 6.1 at the end. Every run was in a
  network namespace with only loopback: `unshare -n` for the gate, and `unshare -rn` plus `ip link set lo up` for
  the server.
- **Model:** `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`, 2,740,937,888 bytes, sha256
  `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. Both binaries refuse it unless the digest
  matches, and check that before any other read.
- **Compiler:** kotoba-lang/amu `658080844b9aceb3f7b9cc295e11680669367376`.
  - On the Mac: `bin/amu`.
  - On gad: `bin/x86_64-linux/amu`, sha256 `7419ad0046eee6509800fde90ac1867f7d23830b67a2a1c74e63b9beba4a1bb7`.
- **Builds:** run from this commit's `engine/`; the commands are in [docs/engine-cpu.md](../../../docs/engine-cpu.md).

  | Binary | Platform | sha256 |
  | --- | --- | --- |
  | `kusanagi-cpu-gate` | aarch64-macos | `d85ec7edd04546ea368c0e633f088950537312f2557a46c6c9d62aec8f735ad6` |
  | `kusanagi-cpu-gate` | x86_64-linux | `b84157cc6a5df3e51c58c4101d86b66a6f87a032ef2856362a22e6674754f25d` (bundle `828bd718bcef…`) |
  | `kusanagi-serve-cpu` | aarch64-macos | `69e424682f32703b0186fdb20dcafd1ab2f813d9a1498cfc9b84b90c44f52e6f` |
  | `kusanagi-serve-cpu` | x86_64-linux | `16866650d3cc6263e010c8829bfb6bad5b69421f4f5b6708fe66312463598fe8` (bundle `74a9b3f35a61…`) |

  The x86_64-linux bundles (`engine/tools/bundle.mts`) are byte-identical when rebuilt from the merged tree.
- **Harness:** `engine/tools/cpu-check.mts`, a test client that is not on the engine path.

## Reproduce

```
node engine/tools/cpu-check.mts gate --bin ./kusanagi-cpu-gate --model Qwen3.5-4B-Q4_K_M.gguf --out OUT --jobs 7
node engine/tools/cpu-check.mts serve --bin ./kusanagi-serve-cpu --model Qwen3.5-4B-Q4_K_M.gguf --out OUT --stream gate-chat,capital,completion
```

On gad the jobs flag was `--jobs 7`, and on the Mac `--jobs 4`. The Mac serve run used
`--cases capital,completion --stream capital,completion --port 18436`. The harness exits 0 only when every case
equals the oracle and every prompt's ids equal llama.cpp's. For the server it also requires that every streamed
answer equals the non-streamed one.

## Gate: plain greedy decode of each case's prompt ids

Each case runs for as many steps as the oracle has tokens. The oracle is the Metal E2 gate program on the same ids,
taken from the E4 record.

| Case | Prompt tokens | Tokens | aarch64-macos = oracle | x86_64-linux = oracle | Prompt ids = llama.cpp |
| --- | ---: | ---: | --- | --- | --- |
| gate-chat | 34 | 32 | **yes** | **yes** | yes |
| capital | 24 | 2 | **yes** | **yes** | yes |
| system-ja | 38 | 7 | **yes** | **yes** | yes |
| code | 26 | 48 | **yes** | **yes** | yes |
| multi-turn | 41 | 8 | **yes** | **yes** | yes |
| thinking | 19 | 48 | **yes** | **yes** | yes |
| completion | 7 | 24 | **yes** | **yes** | yes |

## /v1 on the CPU server

On gad, all 7 cases were sent non-streamed, and gate-chat, capital and completion were also sent streamed. On the
Mac, capital and completion were sent both ways.

The checks for each request:
- the prompt ids the server logged against llama.cpp's `/apply-template` + `/tokenize` ids from the E4 record;
- the tokens it logged against the oracle;
- the reply text against the Metal server's E4 reply.

| Case | Route | x86_64-linux: prompt ids = llama.cpp | tokens = oracle | text = E4 | stream = non-stream | aarch64-macos: all four |
| --- | --- | --- | --- | --- | --- | --- |
| gate-chat | chat | yes | **yes** | yes | yes | not run |
| capital | chat | yes | **yes** | yes | yes | yes |
| system-ja | chat | yes | **yes** | yes | not run | not run |
| code | chat | yes | **yes** | yes | not run | not run |
| multi-turn | chat | yes | **yes** | yes | not run | not run |
| thinking | chat (thinking on) | yes | **yes** | yes | not run | not run |
| completion | `/v1/completions` | yes | **yes** | yes | yes | yes |

`/v1/models` answers `qwen3.5-4b`, `owned_by` `kusanagi`. The x86_64-linux server is a static ELF that Amu wrote,
with no dynamic loader and no libc. It reaches files, sockets and clocks only through system calls (`engine/plat/linux`).

## Time

These are measurements of one scalar core. The Mac numbers were taken under heavy load and are not that machine's
speed.

| Case | x86_64-linux prompt s | x86_64-linux decode s/token | aarch64-macos prompt s | aarch64-macos decode s/token |
| --- | ---: | ---: | ---: | ---: |
| gate-chat | 592.5 | 10.56 | 2948.7 | 67.07 |
| capital | 481.1 | 10.85 | 2068.8 | 84.92 |
| system-ja | 742.7 | 10.64 | 3622.4 | 90.37 |
| code | 506.4 | 10.35 | 2220.2 | 64.45 |
| multi-turn | 778.9 | 10.66 | 2776.5 | 19.02 |
| thinking | 421.6 | 10.58 | 1073.4 | 18.57 |
| completion | 181.9 | 10.72 | 387.8 | 20.98 |

On gad the 7 gates ran at the same time, so they shared memory bandwidth. The server ran on its own, with one
request at a time: its logged decode time was 9.0–9.2 s/token on the replies of 24 tokens or more, and 10.5–18.3 s/token on the shorter ones, where the fixed cost of a reply weighs more (`serve.stderr.txt`, `serve-req` lines).

Why the speed is what it is (`raw/microbench-x86_64-linux.txt`, sources `raw/microbench-*.kotoba`):
- An f32 or f64 add or multiply in Amu's x86_64 code costs about 5.5 ns on gad, because each one is wrapped in an
  MXCSR save, load and restore.
- An integer operation costs 0.4–1 ns.
- The matvecs therefore use integer arithmetic.
- An earlier build with f32 sub-block sums produced the same first tokens, 4350 488 1118 1380 on gate-chat. It took
  1,585 s for the 34-token prompt and 93 s per decode token (`raw/f32-build-*`).

## The code case, and why passes of 3 or more tokens use f16 weights

The first full gate on gad used exact weights in the prompt passes. It matched the oracle on 6 cases. On `code` it
chose 15336 at the 5th token, where the oracle (and llama.cpp) chose 53277.

At that position the CPU's logits were 23.010690 for 15336 and 23.009808 for 53277, a gap of 0.0009
(`raw/logit-debug-code-step4-x86_64-linux.txt`). Metal multiplies every pass of more than 2 tokens with `mm`, whose
weight tile is `half`, so the oracle's prompt states come from f16-rounded weights. The backend now rounds the
weights of such passes to f16 in the same way. With that change all 7 cases equal the oracle on both platforms.

## Raw data

- `raw/gate/<platform>/gate.json`: host, binary sha256, load averages, and per case the tokens and times.
- `raw/gate/<platform>/gate-<case>.stderr.txt`: each gate program's own output (`greedy ...`, `cpu-ns ...`).
- `raw/serve/<platform>/serve.json`: every request's raw reply (SSE text for streamed ones), the server's logged
  record, and the comparison rows.
- `raw/serve/<platform>/serve.stderr.txt`: the server's log, with `serve-req`, `prompt-ids` and `greedy` per request.
- `raw/f32-build-*`, `raw/logit-debug-*`, `raw/microbench-*`: the earlier build, the logit check and the per-operation
  costs described above.

`SHA256SUMS` covers every file under this directory except itself.
