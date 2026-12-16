# s-cli: the kusanagi command line, pull -> run -> rm (2026-12-16)

Migration step `s-cli`, requirement `r-mm-cli` ([docs/engine-cli.md](../../../docs/engine-cli.md)). The Amu-built
`kusanagi` ran every command in a fresh `KUSANAGI_HOME` on loopback port 18444, driven by
`engine/tools/cli-check.mts` (a test client, not on the engine path). **27 of 27 checks passed.**

- Host: Apple M1 Max, 10 cores, 32 GiB. The host was heavily loaded during the run (load average 60 to 120, including
  another worker's CPU-backend gate), so the durations below show contention, not engine speed. No speed claim is
  made from this record (AWAI-18).
- Compiler: kotoba-lang/amu `017ed41f3ee23c419534dc7f4383ea98f27acc0a`,
  `bin/amu compile engine/cli.kotoba --source-path engine/src --runtime-profile amu-program-metal`.
- `kusanagi` sha256 `dcda8bec725ab8ba3984d3ae2de7cc5887c8c7ff9aae33ec3f6bbedc50aadd95`; `otool -L` lists only
  `/usr/lib/libSystem.B.dylib`.
- Model: `qwen3.5:4b` = `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`, sha256
  `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`.

```
node engine/tools/cli-check.mts --amu $AMU --out bench/results/2026-12-16-s-cli --seed-blob <the file pulled before>
```

The model file was first pulled by the same `kusanagi` from the pinned HTTPS URL (2,740,937,888 bytes, Hugging Face
redirect to its CDN, digest verified, 342 s wall time, exit 0). This run seeded the store with a copy-on-write
clone of that file, so `pull` took its verify-only path (SHA-256 recomputed in Kotoba and compared with the pin).

| Command | Checked |
| --- | --- |
| `kusanagi`, `--version`, unknown command, unknown flag | usage lists the eight commands; `Error: ...` and exit 1 |
| `list`, `ps` on an empty store | headers only (`NAME ID SIZE MODIFIED`; `NAME ID SIZE PROCESSOR CONTEXT PORT UNTIL`) |
| `pull tiny:tampered` | a public HTTPS file whose pin is wrong: `digest mismatch`, exit 1, no blob left |
| `pull tiny:plain` | an `http://` entry is never used: exit 1, no blob left |
| `pull tiny:ok`, `ls`, `show`, `rm` | a pinned entry from `$KUSANAGI_LIBRARY` (the s-model-store seam): Ollama's pull steps, listed with its 12-hex id, `show` says not GGUF, `deleted 'tiny:ok'` and the blob is gone |
| `pull qwen3.5:4b` | `$KUSANAGI_LIBRARY` also tried to redefine `qwen3.5:4b` with another URL; the built-in pin won |
| `show qwen3.5:4b` | from the GGUF header: `qwen35`, 4.2B parameters, context 262144, embedding 2560, `Q4_K_M`, capabilities completion and thinking, the digest |
| `run qwen3.5:4b "What is the capital of France? Answer in one word." --think=false` | started `kusanagi-serve` (detached, own session), answered `Paris`, and the text equals the non-streamed `/v1/chat/completions` reply for the same prompt |
| `ps` | `qwen3.5:4b 00fe7986ff5f 2.7 GB 100% GPU 512 18444 Forever` |
| `run` again, then with the prompt on stdin and `--verbose` | reused the server, the same output byte for byte; `--verbose` printed eval counts and rates |
| `run qwen3.5:4b "Say hello."` | thinking on by default: `Thinking...` first |
| `stop`, `ps`, `stop` again | SIGTERM to that server; `ps` empty; `Error: couldn't find model "qwen3.5:4b" to stop` |
| `serve qwen3.5:4b` | foreground, `listening on http://127.0.0.1:18444`, listed by `ps`, a second `serve` fails with `bind: address already in use`, `kusanagi stop` ends it (SIGTERM) |
| `rm qwen3.5:4b`, `list` | `deleted 'qwen3.5:4b'`, the 2.7 GB blob is gone, the list is empty |

Files: [summary.json](summary.json) (checks, exit codes, durations, source and binary digests), [raw/records.json](raw/records.json)
(every command's stdout and stderr), [raw/console.txt](raw/console.txt), [SHA256SUMS](SHA256SUMS).
CI (`engine/tools/cli-contract.test.mts`, job `engine` on gad) checks that this record passed and matches its sums.
