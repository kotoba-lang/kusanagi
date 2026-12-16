# Model store, library manifest and model file (s-model-store)

Migration step `s-model-store` of [positioning-gap.md](positioning-gap.md), requirements `r-mm-library` and
`r-mm-config`. It builds on the CLI of `s-cli` ([engine-cli.md](engine-cli.md)): `kusanagi pull` takes models from a
digest-pinned **library manifest**, and `kusanagi create -f` builds a model from a **Kotoba model file**, the
counterpart of Ollama's Modelfile. The reference is Ollama v0.40.22: the Modelfile
([docs/modelfile.mdx](https://github.com/ollama/ollama/blob/v0.40.22/docs/modelfile.mdx)), `ollama create` and
`ollama show --modelfile` ([docs/cli.mdx](https://github.com/ollama/ollama/blob/v0.40.22/docs/cli.mdx)) and the
library ([docs/api.md](https://github.com/ollama/ollama/blob/v0.40.22/docs/api.md#pull-a-model)).

Everything on the CLI path stays Kotoba compiled by Amu selfhost (KOTOBA-262): the manifest and model file reader
(`engine/src/kusanagi/cli/sform.kotoba`), the model file (`modelfile.kotoba`), the store (`store.kotoba`) and the
commands (`cmd.kotoba`). The `.mts` files under `engine/tools/` are test clients and a generator, not on that path.

## The library manifest

[`engine/library.kotoba`](../engine/library.kotoba) is Kotoba S-form data, one `(model ...)` per `name:tag`:

```
(library "kusanagi.library.v1"
  (model "qwen2.5:0.5b"
    :url "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db.../qwen2.5-0.5b-instruct-q4_k_m.gguf"
    :sha256 "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
    :size 491400032
    :format "gguf"
    :quantization "Q4_K_M"
    :license "apache-2.0"
    :license-url "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db.../LICENSE"
    :license-sha256 "832dd9e0..."
    :runs false))
```

| Model | Source (pinned commit) | File | sha256 | Size | License | kusanagi-serve runs it |
| --- | --- | --- | --- | --- | --- | --- |
| `qwen3.5:4b`, `qwen3.5:latest` | `unsloth/Qwen3.5-4B-GGUF` @ `e87f176` | `Qwen3.5-4B-Q4_K_M.gguf` | `00fe7986…a4` | 2,740,937,888 | Apache-2.0 (`Qwen/Qwen3.5-4B` @ `851bf6e` LICENSE) | yes |
| `qwen2.5:0.5b` | `Qwen/Qwen2.5-0.5B-Instruct-GGUF` @ `9217f5d` | `qwen2.5-0.5b-instruct-q4_k_m.gguf` | `74a4da8c…db` | 491,400,032 | Apache-2.0 (same commit's LICENSE) | not yet (s-families) |
| `qwen2.5:0.5b-instruct-q8_0` | same | `qwen2.5-0.5b-instruct-q8_0.gguf` | `ca59ca7f…4e` | 675,710,816 | Apache-2.0 | not yet |

Only models with a license-verified public HTTPS source are listed. Each entry is checked against its source by
[`engine/tools/library-check.mts`](../engine/tools/library-check.mts), without downloading the weights: the pinned
URL redirects to HTTPS and its `X-Linked-Etag` equals `:sha256` and `X-Linked-Size` equals `:size`; the license file
at the pinned commit has `:license-sha256` and is the Apache License 2.0 text; the model card at the pinned commit
declares `apache-2.0`. The manifest is recorded in the OaC as `LibraryModel` objects
([osdk/positioning-gap](../osdk/positioning-gap/data.mts)), and the OaC test checks that the two agree entry by entry
and that the recorded manifest SHA-256 is the file's.

The CLI embeds the manifest: [`engine/tools/gen-library.mts`](../engine/tools/gen-library.mts) writes it into
`engine/src/kusanagi/cli/library.kotoba` as a string with its SHA-256 (`--check` fails when that file is stale; CI
runs the same comparison). At run time `kusanagi` reads it with its Kotoba S-form reader and uses an entry only when
`:url` and `:license-url` are `https://`, `:sha256` is 64 lowercase hex digits, `:size` is a number and `:license` is
set. `$KUSANAGI_LIBRARY` may name a file with more `(model ...)` entries in the same form; the built-in manifest is
read first, so it cannot be redefined there.

`kusanagi pull` is unchanged from `s-cli`: it downloads into `blobs/sha256-<hex>-partial`, checks the SHA-256 against
the pin, deletes a file with another digest and fails, and only then writes the manifest. A blob already in the
store is verified again, not trusted: a tampered blob is deleted and the pull fails. The manifest of a pulled model
also records `license` and `license-url`.

## The model file

A kusanagi model file is one Kotoba S-form, not Modelfile text:

```
;; the pinned Qwen3.5-4B with short answers
(model
  (from "Qwen3.5-4B-Q4_K_M.gguf")
  (parameter :num_predict 16)
  (parameter :think false)
  (system "You are a concise assistant. Answer in as few words as possible.")
  (license "Apache-2.0"))
```

```
kusanagi create concise -f concise.kotoba
kusanagi show concise
kusanagi run concise "What is the capital of France?"
kusanagi show concise --modelfile
```

| Ollama Modelfile | kusanagi model file | Notes |
| --- | --- | --- |
| `FROM ./model.gguf` | `(from "./model.gguf")` | A path (absolute, `./`, `../`, `~/`, or a name ending in `.gguf`) is relative to the model file, as in Ollama. `create` copies the file into the store (a copy-on-write clone on APFS), hashes the copy and names the blob by that digest, so the blob is what was hashed; a file that does not start with the GGUF magic is refused. |
| `FROM llama3.2` | `(from "qwen3.5:4b")` | A model name: pulled from the library when it is missing; the new model inherits its parameters, system message and license. |
| `PARAMETER num_predict 42` | `(parameter :num_predict 42)` | Sent as `max_tokens`. |
| — | `(parameter :think false)` | kusanagi's own: the default of `run --think` (Ollama sets thinking per request). |
| `PARAMETER temperature`, `top_k`, `top_p`, `min_p`, `seed`, `repeat_penalty`, `repeat_last_n` | refused | kusanagi-serve decodes greedily; a parameter it cannot apply is an error, not ignored. |
| `PARAMETER num_ctx`, `stop` | refused | The context is fixed at 512 tokens; there are no stop sequences yet. |
| `SYSTEM """..."""` | `(system "...")` | Sent as the first, system message of every `run` request. |
| `LICENSE """..."""` | `(license "...")` | `show --license` prints it; without one, the library license of the from model. |
| `TEMPLATE` | refused | kusanagi-serve applies the GGUF's own chat template; `show --template` prints it. |
| `ADAPTER`, `MESSAGE`, `REQUIRES`, `CAPABILITY` | refused | No LoRA adapters, no message history, no version gate. |

Strings take the escapes `\"`, `\\`, `\n`, `\t`; `;` starts a comment. Errors name the line and column:
`Error: invalid model file concise.kotoba: line 4, column 3: parameter :temperature is not supported: kusanagi-serve decodes greedily`.

`create` prints Ollama's steps (`gathering model components`, `copying file sha256:<hex> 100%`, `parsing GGUF`,
`using existing layer sha256:<hex>`, `creating new layer sha256:<hex>`, `writing manifest`, `success`). It stores
the model file in its canonical form as a blob of its own (`config` in the manifest), with `from` naming the weights
by digest (`sha256:<hex>`). The model's manifest keeps line 1 the weights' SHA-256, so `kusanagi-serve --digest`
checks the weights of a created model exactly as for a pulled one.

## show

| Command | Prints | Ollama v0.40.22 |
| --- | --- | --- |
| `kusanagi show MODEL` | `Model`, `Capabilities`, then `Parameters`, `System` and `License` when the model has them, then `Engine` | same blocks |
| `show --modelfile` | the canonical model file with `from` the blob's path, under the header `;; Model file generated by kusanagi show` and the hint to replace the from line with `(from "MODEL")`; `kusanagi create` builds the same model from it (same config digest) | `show --modelfile` |
| `show --parameters` | `num_predict` and `think`, name padded to 31 columns | `show --parameters` |
| `show --system` | the system message | `show --system` |
| `show --template` | the GGUF's `tokenizer.chat_template` | `show --template` |
| `show --license` | the model file's license, else the library's license id and URL | `show --license` |

`rm` deletes a model's config blob with its last model, and its weights blob only when no other model uses it.

## Verification

[`engine/tools/store-check.mts`](../engine/tools/store-check.mts) (a test client) builds `kusanagi` and
`kusanagi-serve` with `bin/amu` and runs, in a fresh `KUSANAGI_HOME` on loopback port 18445: the library check; the
`r-mm-library` acceptance (`pull qwen2.5:0.5b` over HTTPS from the embedded manifest, a tampered blob in the store
refused and deleted, `$KUSANAGI_LIBRARY` refusals and the built-in pin winning over a redefinition); the
`r-mm-config` acceptance (`create -f` from the pinned Qwen3.5-4B file, every `show` flag, `show --modelfile`
rebuilt by `create`, `run` with the system message and `:num_predict` applied and equal to the `/v1` reply for the
same request, a model file from a library name inheriting its license, refused model files, `rm`).

```
node engine/tools/store-check.mts --amu $AMU --out bench/results/DATE-s-model-store --gguf Qwen3.5-4B-Q4_K_M.gguf [--work DIR]
```

[`engine/tools/store-contract.test.mts`](../engine/tools/store-contract.test.mts) runs in CI (job `engine` in
`.awai/ci.json`, on gad) without a Mac or the network: the manifest's pins and licenses, the generated file, the
model file instructions and refusals, the show flags, and that the latest `bench/results/*-s-model-store` record
passed with this manifest and matches its SHA256SUMS.

Record: [bench/results/2026-12-16-s-model-store](../bench/results/2026-12-16-s-model-store/README.md).

## Limits

- `kusanagi-serve` runs the qwen35 profile only, so `qwen2.5:0.5b` can be pulled, listed, shown and used as a
  model file's `from`, but `run` needs `s-families`.
- The model file applies in `kusanagi run`. `kusanagi serve MODEL` serves the weights under the model's name; a
  `/v1` client sends its own system message and `max_tokens`.
- No `cp`, `push` or registry protocol; a library update is a commit to `engine/library.kotoba`.
