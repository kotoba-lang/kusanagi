# s-model-store: library manifest, pull qwen2.5:0.5b, Kotoba model file (2026-12-16)

Migration step `s-model-store`, requirements `r-mm-library` and `r-mm-config`
([docs/engine-model-store.md](../../../docs/engine-model-store.md)). The Amu-built `kusanagi` ran in a fresh
`KUSANAGI_HOME` (on an external APFS disk) on loopback port 18445, driven by `engine/tools/store-check.mts` (a test
client, not on the engine path). **34 of 34 records (127 checks) passed.**

- Host: Apple M1 Max, 10 cores, 32 GiB, heavily loaded during the run (load average about 90 to 130, other workers'
  engine gates). The durations show contention, not engine speed; no speed claim is made from this record (AWAI-18).
- Compiler: kotoba-lang/amu `017ed41f3ee23c419534dc7f4383ea98f27acc0a`,
  `bin/amu compile engine/cli.kotoba --source-path engine/src --runtime-profile amu-program-metal`.
- `kusanagi` sha256 `d5eb8940a50992f813ec65c22ae961267e5041b7eb00a48449ebce6b71674121`; `otool -L` lists only
  `/usr/lib/libSystem.B.dylib`.
- Library manifest `engine/library.kotoba` sha256 `6174a3d7a850b2e169090cd551c347d68c9e5edd8d153ead12761b40a3ada2a7`.

```
node engine/tools/store-check.mts --amu $AMU --out bench/results/2026-12-16-s-model-store --gguf Qwen3.5-4B-Q4_K_M.gguf --work <external disk>
```

`--gguf` was a copy of the pinned `Qwen3.5-4B-Q4_K_M.gguf` (sha256 `00fe7986…a4`, the file pulled by s-cli), checked
against the pin before use; it is the model file's `from` and seeds `qwen3.5:4b`, so the 2.7 GB file was not
downloaded again. `qwen2.5:0.5b` was downloaded from Hugging Face by `kusanagi pull`.

| Step | Checked |
| --- | --- |
| library-check | each of the 4 entries: the pinned URL redirects to https, `X-Linked-Etag` = `:sha256`, `X-Linked-Size` = `:size`, the LICENSE at the pinned commit has `:license-sha256` and is the Apache License 2.0, the model card at the pinned commit says `apache-2.0` ([raw/library-check.json](raw/library-check.json)) |
| `pull qwen2.5:0.5b` | **r-mm-library**: 491,400,032 bytes over HTTPS from the embedded manifest, Ollama's steps, the blob's SHA-256 is the pin, the manifest records url, license and license-url |
| `show qwen2.5:0.5b`, `--license`, `--template` | `qwen2`, `Q4_K_M`, the License block (id and URL), the ChatML template |
| `pull qwen2.5:0.5b` with a tampered blob | one byte of the stored blob changed and the manifest removed: `digest mismatch, file must be downloaded again`, exit 1, the blob deleted, no manifest; with the original restored, the verify-only pull succeeds |
| `$KUSANAGI_LIBRARY` | S-form entries: a wrong digest (`digest mismatch`, no blob left), an `http://` URL and an entry without a license (not in the library), a good entry (pull, rm), and a redefinition of `qwen3.5:4b` that loses to the built-in pin |
| `create concise -f concise.kotoba` | **r-mm-config**: a Kotoba model file with `from` the GGUF path, `:num_predict 16`, `:think false`, a system message and a license; the GGUF copied (clone), hashed, named by digest; the model file stored as a config blob |
| `show concise` and `--parameters`, `--system`, `--template`, `--modelfile` | Parameters, System and License blocks; `--modelfile` prints the canonical S-form with `from` the blob path |
| `create concise:again -f (show --modelfile)` | the same weights and the same config digest |
| `create child -f` with `(from "qwen3.5:4b")` | the library model's weights, and its license inherited |
| refused model files | `template`, `:temperature`, no `from`, Modelfile text (not S-form), an unbalanced form, a `from` that is not GGUF: exit 1, no model, no blob left |
| `run concise "What is the capital of France?"` | started `kusanagi-serve`, answered `Paris`, equal to `/v1/chat/completions` with the same system message and `max_tokens` |
| `run concise --verbose "Count from 1 to 100, …"` | output `1,2,3,4,5,6,7,8,`: equal to `/v1` with `max_tokens 16`, which reports `completion_tokens 16` and `finish_reason length` |
| `stop`, `rm`, `list` | the weights stay while another model uses them; the last `rm` leaves no blob; the list is empty |

The `--verbose` eval count is the server's `predicted_n` timing (15 for 16 completion tokens: it leaves out the
token that prefill yields); the cap is checked against `usage.completion_tokens`.

Files: [summary.json](summary.json) (checks, exit codes, durations, source and binary digests), [raw/records.json](raw/records.json)
(every command's stdout and stderr), [raw/library-check.json](raw/library-check.json), [raw/console.txt](raw/console.txt),
[SHA256SUMS](SHA256SUMS). CI (`engine/tools/store-contract.test.mts`, job `engine` on gad) checks that this record
passed with the current manifest and matches its sums.
