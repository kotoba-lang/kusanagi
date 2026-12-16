# 2026-12-16 · serve-check before and after the kusanagi rename

The engine's identifiers were renamed on 2026-12-16 (`rp-rename-ids` in [the plan](../../../docs/positioning-gap.md)):
response ids `chatcmpl-murakumo-N` / `cmpl-murakumo-N` became `chatcmpl-kusanagi-N` / `cmpl-kusanagi-N`, and the Kotoba
namespace `murakumo.engine.*` became `kusanagi.engine.*` (sources at `engine/src/kusanagi/engine/`). This record runs
the E4 serve-check ([2026-12-16-e4-serve](../2026-12-16-e4-serve/README.md)) on the same host, model and compiler
once before the rename and once after it, and compares the two.

## Setup

- MacBook Pro, Apple M1 Max, 32 GB, macOS 26. The host was shared with other work. Load averages are recorded
  per round in each `raw/results.json` (`bench.*[].loadavg`). Before: about 5–28 (engine) and 9–22 (llama.cpp).
  After: about 18–78 (engine) and 22–26 (llama.cpp).
- Model: `unsloth/Qwen3.5-4B-GGUF` @ `e87f176479d0855a907a41277aca2f8ee7a09523`, `Qwen3.5-4B-Q4_K_M.gguf`,
  2,740,937,888 bytes, sha256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4` (the harness refuses
  any other file).
- Compiler: kotoba-lang/amu `017ed41f3ee23c419534dc7f4383ea98f27acc0a`, `bin/amu compile engine/serve.kotoba
  --source-path engine/src --runtime-profile amu-program-metal`.
- Comparison: llama.cpp `0.7.0 (build 11669, commit 620d2225c)`, Homebrew, `llama-server` on `127.0.0.1:18435`,
  used only as a reference (engine-plan D4).

| Run | Directory | Engine sources | Harness `engine/tools/serve-check.mts` sha256 | Finished (UTC) |
| --- | --- | --- | --- | --- |
| before | [`pre-rename/`](pre-rename/) | kotoba-lang/kusanagi `442a795` (the import branch of kusanagi#2), `murakumo.engine.*` | `42c4b8e05600914022a3b4cb928d5848677581a02710e7dc0c316c5b6846c454` | 2026-12-16T08:45:24Z |
| after | [`post-rename/`](post-rename/) | kotoba-lang/kusanagi `2b3822b` + the rename in this commit, `kusanagi.engine.*` | `52f0e54682687fc6f3b19a56a21f91c8437ec084a1b3ce5477c7b91088c35d45` | 2026-12-16T09:58:27Z |

The "after" harness is the "before" harness plus one check: it records each response's `id` and exits 0 only if every
id is `chatcmpl-kusanagi-N` on `/v1/chat/completions` and `cmpl-kusanagi-N` on `/v1/completions` (`allIdsKusanagi`).

## Reproduce

```
node engine/tools/serve-check.mts --amu $AMU --model Qwen3.5-4B-Q4_K_M.gguf --out OUT
```

The harness exits 0 only if every case equals the engine's greedy oracle, every stream equals its non-streamed answer,
every prompt's ids equal llama.cpp's and (after) every id has the kusanagi prefix. Both runs exited 0.

## Correctness

Each prompt is sent twice, once streamed (SSE) and once not streamed. The oracle is the E2 gate program
(`bench/kernels/qwen35-metal/qwen35_metal.kotoba.in`, plain greedy decode) built separately and run on the prompt ids
the server logged.

| Case | Route | Prompt tokens | Reply tokens | Finish | Stream = non-stream | = engine oracle | Prompt ids = llama.cpp | llama.cpp token prefix | Id after the rename |
| --- | --- | ---: | ---: | --- | --- | --- | --- | ---: | --- |
| gate-chat | chat | 34 | 32 | length | yes / yes | **yes / yes** | yes / yes | 13/32 | `chatcmpl-kusanagi-1`, `-2` |
| capital | chat | 24 | 2 | stop | yes / yes | **yes / yes** | yes / yes | 2/2 | `chatcmpl-kusanagi-3`, `-4` |
| system-ja | chat | 38 | 7 | stop | yes / yes | **yes / yes** | yes / yes | 7/7 | `chatcmpl-kusanagi-5`, `-6` |
| code | chat | 26 | 48 | length | yes / yes | **yes / yes** | yes / yes | 48/48 | `chatcmpl-kusanagi-7`, `-8` |
| multi-turn | chat | 41 | 8 | stop | yes / yes | **yes / yes** | yes / yes | 8/8 | `chatcmpl-kusanagi-9`, `-10` |
| thinking | chat (thinking on) | 19 | 48 | length | yes / yes | **yes / yes** | yes / yes | 48/48 | `chatcmpl-kusanagi-11`, `-12` |
| completion | `/v1/completions` | 7 | 24 | length | yes / yes | **yes / yes** | yes / yes | 24/24 | `cmpl-kusanagi-13`, `-14` |

"yes / yes" is before / after. Streams ended with `[DONE]` and `text/event-stream` in both runs. Ids are streamed,
then non-streamed. Before the rename the non-streamed ids were `chatcmpl-murakumo-2` … `cmpl-murakumo-14`.

Before and after are token-identical: for all seven cases the logged prompt ids, the greedy tokens and the
non-streamed `choices[0]` are equal between `pre-rename/raw/results.json` and `post-rename/raw/results.json`. The rename
changed names only.

Unchanged in both runs: `/v1/models` lists `qwen3.5-4b` with `owned_by` `kusanagi`; the error replies are 400 (invalid
JSON), 404 (wrong model), 400 (empty `messages`), 400 (prompt over the 512-token context), 404 (unknown path); `ps` shows
`kusanagi-serve` with no child processes and `otool -L` lists only `/usr/lib/libSystem.B.dylib`. The built binary of
the "after" run contains no `murakumo` bytes.

## Latency (small benchmark, loaded host)

The gate-chat prompt (34 tokens, thinking off), 128 tokens, streamed, three rounds per server, both servers one after
the other in the same run. Time to first token is measured on the client; prompt time is the server's own
`timings.prompt_ms`; decode rate is computed from the stream.

| Run | Round | Engine TTFT ms | Engine prompt ms | Engine decode tok/s | llama-server TTFT ms | llama-server prompt ms | llama-server decode tok/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| before | 1 | 509.5 | 498.3 | 14.00 | 156.8 | 84.1 | 19.94 |
| before | 2 | 375.8 | 371.3 | 15.70 | 129.8 | 104.7 | 16.56 |
| before | 3 | 300.1 | 290.2 | 18.80 | 114.5 | 107.9 | 16.27 |
| after | 1 | 309.6 | 292.8 | 18.04 | 630.0 | 341.9 | 15.70 |
| after | 2 | 323.3 | 295.7 | 17.90 | 406.7 | 199.0 | 15.94 |
| after | 3 | 318.9 | 311.8 | 17.05 | 99.1 | 93.7 | 16.32 |

The host was busy in both runs, with different loads. These numbers say the rename did not break serving; they are
not either engine's speed. On a quieter host on 2026-11-16 the engine's plain decode of this model measured 41.6–45.8
tok/s and llama.cpp 38.6 ([record](../2026-11-16-qwen35-decode-3/README.md)).

## Raw data

`SHA256SUMS` (sha256 `b799a53c239e269e2ecc8efdd457a5f222509dd19e9d887c0a2733c8a3359e55`) lists every file of both runs
except this README; each run directory also keeps the `SHA256SUMS` its harness wrote:

```
88a6447130d06c70daba8c0ef28a2474fc15412b129259fea2342931c383e462  post-rename/SHA256SUMS
ec1405da4dd244400b88cdad609089871222e161c1c5354c0f38e92e8c8cbc50  post-rename/raw/llama-server.stderr.txt
5ec790ad08aa2c1665db4f2088d2ee3fb921a7760d15cb833f77f9b1c88c3242  post-rename/raw/results.json
260d86ddf8d2c5358eb2c18212d74d47a1ed6ee083a1dc6d536b05d9a78c038a  post-rename/raw/serve.stderr.txt
56aac652ffd7cfc6d8ed0768c3fea7b99469eb1a033b523b8e1e9374d1f59263  post-rename/summary.json
5073ec2415c1b7f1f4f47716f4881f860207df8775866b637c1777eac8043ac2  pre-rename/SHA256SUMS
62aff15ef49870557808a4c74dc84891ee7ab613a2eb136bbfab8e3678d54bf9  pre-rename/raw/llama-server.stderr.txt
3d63bb12f98a9eba65dace740f4cfafe020742c7c2c80ecd15b756313c29c500  pre-rename/raw/results.json
82ca112ddc3892d0d9dd39ce879a28dba57ed0c93dfd903d5cdcaf86c7ca35d9  pre-rename/raw/serve.stderr.txt
652599897a8c8064220e1b547d504e20f6ee6c0fd088f07d09b2134f2d49c182  pre-rename/summary.json
```

Raw files:


- `*/raw/results.json`: every request and reply, the server's logged prompt ids and tokens, the oracle's output,
  llama.cpp's template, ids and tokens, the process tree, and the benchmark rounds with load averages.
- `*/raw/serve.stderr.txt`: the server's log, one record per request (`serve-req`, `prompt-ids`, `greedy`).
- `*/raw/llama-server.stderr.txt`: llama-server's log.
- `*/summary.json`: the verdict table and the benchmark rounds.
