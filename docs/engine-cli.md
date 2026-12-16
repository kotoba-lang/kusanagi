# The kusanagi command line (s-cli)

Migration step `s-cli` of [positioning-gap.md](positioning-gap.md), requirement `r-mm-cli`. `kusanagi` manages and
runs local models with Ollama's commands: `serve`, `run`, `pull`, `list` (`ls`), `ps`, `rm`, `show`, `stop`. The
reference is the Ollama v0.40.22 CLI ([docs/cli.mdx](https://github.com/ollama/ollama/blob/v0.40.22/docs/cli.mdx)).

Like the engine, the CLI is a Kotoba program compiled by Amu selfhost (`engine/cli.kotoba`, `engine/src/kusanagi/cli/`).
No Node, TypeScript, C, Python or third-party runtime is on its path (KOTOBA-262): the binary links only
`/usr/lib/libSystem.B.dylib` and reaches everything else through `dlsym` with the boot function of the
`amu-program-metal` profile (amu ADR 0405), as `kusanagi-serve` does for sockets and Metal. Downloads use
CFNetwork, an OS framework loaded the same way.

## Build

On an Apple Silicon Mac with an `amu` checkout:

```
$AMU/bin/amu compile engine/serve.kotoba --source-path engine/src --runtime-profile amu-program-metal -o kusanagi-serve
$AMU/bin/amu compile engine/cli.kotoba --source-path engine/src --runtime-profile amu-program-metal -o kusanagi
```

Keep the two binaries in the same directory: `kusanagi run` and `kusanagi serve` start the `kusanagi-serve` next to
`kusanagi` (or the file `$KUSANAGI_SERVE` names, which must be called `kusanagi-serve`).

## Commands

```
kusanagi pull qwen3.5:4b
kusanagi run qwen3.5:4b "Why is the sky blue?"
kusanagi list
kusanagi ps
kusanagi stop qwen3.5:4b
kusanagi rm qwen3.5:4b
```

| Command | What it does | Compared with Ollama v0.40.22 |
| --- | --- | --- |
| `kusanagi pull MODEL` | Looks MODEL (`name[:tag]`, tag default `latest`) up in the library, downloads the file over HTTPS into `blobs/sha256-<hex>-partial`, checks its SHA-256 against the library's pin and only then moves it to `blobs/sha256-<hex>` and writes the manifest. A file with another digest is deleted and the pull fails. A blob already in the store is verified, not downloaded again. Prints `pulling manifest`, `pulling <id>: <size>`, `verifying sha256 digest`, `writing manifest`, `success`. | Same steps and messages. No registry protocol, layers or resume of a partial download. |
| `kusanagi run MODEL [PROMPT]` | Pulls MODEL if it is missing, makes sure a `kusanagi-serve` serves it on `127.0.0.1:$KUSANAGI_PORT` (it starts one, detached, when nothing listens, and replaces one it started for another model), then streams the reply of `/v1/chat/completions`. With a PROMPT it answers once; with input on stdin that input is the prompt; on a terminal it is interactive (`>>> `, `"""` for multiline input, `/clear`, `/bye`, `/?`), keeping the conversation. | Same. Flags: `--think[=true\|false]` (default: the model's, on for Qwen3.5), `--hidethinking`, `--verbose` (prompt and eval counts, durations and rates), `--nowordwrap` (accepted; output is not wrapped). Thinking prints as `Thinking...` / `...done thinking.` before the answer. Not supported: images, `--format`, `--keepalive`, `--ask`, `--voice`, embeddings models. |
| `kusanagi serve [MODEL]` | Runs `kusanagi-serve` in the foreground (this process becomes it) for MODEL, on `127.0.0.1:$KUSANAGI_PORT`. MODEL may be omitted when exactly one model is pulled. | Ollama's `serve` takes no model and loads models on demand; `kusanagi-serve` loads one model per process, so `serve` names it. A port in use fails with `listen tcp 127.0.0.1:PORT: bind: address already in use`. |
| `kusanagi list`, `kusanagi ls` | `NAME`, `ID` (first 12 hex digits of the blob's SHA-256), `SIZE`, `MODIFIED`. | Same columns, sizes and relative times. |
| `kusanagi ps` | The servers the CLI started that are alive and answer `/v1/models`: `NAME`, `ID`, `SIZE`, `PROCESSOR` (`100% GPU`), `CONTEXT` (512, the engine's context), `PORT`, `UNTIL` (`Forever`: there is no keep-alive timer). | Ollama's columns plus `PORT` (kusanagi runs one server process per model). |
| `kusanagi stop MODEL` | Sends SIGTERM (then SIGKILL after 20 s) to the `kusanagi-serve` the CLI started for MODEL. Not running: `Error: couldn't find model "MODEL" to stop`. | Same message. |
| `kusanagi rm MODEL...` | Stops MODEL if it runs, deletes its manifest and its blob unless another tag uses the same blob, prints `deleted 'MODEL'`. Missing: `Error: model 'MODEL' not found`. | Same. |
| `kusanagi show MODEL` | From the GGUF header: architecture, parameters (sum of the tensor element counts), context length, embedding length, quantization; capabilities (`completion`, and `thinking` when the chat template has `<think>`); then the engine's context and the digest. | Same `Model` and `Capabilities` blocks, plus `Engine`. `--modelfile`, `--parameters`, `--template`, `--system`, `--license` arrive with `s-model-store` (`r-mm-config`). |

Errors are printed as `Error: ...` on stderr with exit status 1, as Ollama does. `kusanagi --version` prints
`kusanagi version is 0.1.0`. Not implemented: `create`, `cp`, `push`, `signin`, `signout`, `launch` (they need the
model file and the library of `s-model-store`, or an account service the engine does not have).

## Where things live

| Path | Content |
| --- | --- |
| `$KUSANAGI_HOME` | default `~/.kusanagi` |
| `$KUSANAGI_MODELS` | default `$KUSANAGI_HOME/models` |
| `models/blobs/sha256-<hex>` | a model file, named by its SHA-256 |
| `models/manifests/<name>/<tag>` | line 1 the blob's SHA-256 (so it is the `--digest` file `kusanagi-serve` checks before it reads the model), then `model`, `url`, `size`, `pulled` lines |
| `run/<port>` | the `kusanagi-serve` the CLI started on that port: `pid`, `model`, `digest`, `started` |
| `logs/serve-<port>.log` | that server's output |

The CLI signals a process only when `run/<port>` names it and its executable (`proc_pidpath`) is a file called
`kusanagi-serve`, so a reused pid and other servers (the fleet, Ollama, llama.cpp) are never touched. It connects to
127.0.0.1 only; there is no host setting. `$KUSANAGI_PORT` defaults to 18434 (`kusanagi-serve`'s default), and the
fleet's ports (8788, 18230, 18236, 18237, 18497) are refused.

## The library and the seam for s-model-store

The library is a list of entries `name:tag https-url sha256 size`. Today it is the built-in table in
`engine/src/kusanagi/cli/store.kotoba` (`builtin-library`): `qwen3.5:4b` and `qwen3.5:latest`, both
`unsloth/Qwen3.5-4B-GGUF` at commit `e87f176479d0855a907a41277aca2f8ee7a09523`, `Qwen3.5-4B-Q4_K_M.gguf`, sha256
`00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`, the only model the engine runs. An entry is
used only when its URL is `https://` and its digest is 64 lowercase hex characters; the download is refused when a
redirect leaves https.

`$KUSANAGI_LIBRARY` may name a file with more entries in the same format. A built-in name cannot be redefined
there (the first match wins). Step `s-model-store` replaces `library-text`, the one function every lookup goes
through, with the digest-pinned library manifest and adds the Kotoba model file (`kusanagi create`, `show
--modelfile`); the store layout, `pull`'s verification and the other commands stay as they are.

## Verification

`engine/tools/cli-check.mts` (a test client, not on the engine path) builds `kusanagi` and `kusanagi-serve`, then
runs every command of the Amu-built `kusanagi` in a fresh `KUSANAGI_HOME` on loopback port 18444:

1. help, version, unknown commands and flags, `list` and `ps` on an empty store;
2. `pull` of a digest-pinned public HTTPS file through `$KUSANAGI_LIBRARY`, `list`, `show`, `rm`; a tampered digest
   and an `http://` entry are refused and leave no blob;
3. the acceptance, `pull -> run -> rm` on `qwen3.5:4b`: `show` reads the GGUF header; `run` starts
   `kusanagi-serve`, answers, and equals the non-streamed `/v1` reply for the same prompt; `ps` lists it; a second
   `run` reuses the server and prints the same tokens; a prompt on stdin with `--verbose`; thinking on; `stop`;
4. `serve` in the foreground, a second `serve` refused, `kusanagi stop` ends it;
5. `rm`, then `list` is empty; `otool -L` of `kusanagi`.

```
node engine/tools/cli-check.mts --amu $AMU --out bench/results/DATE-s-cli [--seed-blob Qwen3.5-4B-Q4_K_M.gguf]
```

`--seed-blob` clones an already downloaded model file into the fresh store, so `pull` takes its verify-only path.
`engine/tools/cli-contract.test.mts` runs in CI (job `engine` in `.awai/ci.json`, on gad) without a Mac: it checks
the commands, messages, loopback-only connect, https and digest pins, refused ports, the store layout and the seam,
and that the latest `bench/results/*-s-cli` record passed and matches its SHA256SUMS.

Record: [bench/results/2026-12-16-s-cli](../bench/results/2026-12-16-s-cli/README.md).

## Limits

- macOS on Apple Silicon only, as the engine (Metal). A CI host without a Mac checks the contract, not the binary;
  running `pull -> run -> rm` on gad needs the CPU backend (`s-cpu`) and a Linux build of the CLI.
- One model per `kusanagi-serve` process and one request at a time; context 512; greedy decoding (docs/engine-serve.md).
- No resume of a partial download; a failed pull starts again.
