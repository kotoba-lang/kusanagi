# kusanagi 草薙

**An inference engine for one machine.** kusanagi loads a model and serves it on a local OpenAI-compatible `/v1`
API, the way you use Ollama. The engine is a Kotoba program compiled by Amu selfhost. Nothing else is on the engine
path: no Node, TypeScript, C, Python or third-party engine. The serving process is the Amu-built binary alone, linked
only to `/usr/lib/libSystem.B.dylib`. It aims to run on every hardware backend Amu supports, and as Wasm emitted by
Amu in the browser, under WASI and in the Awai OS WebView. Today it runs on Apple Silicon through Metal, and on one CPU
core on aarch64-macos and x86_64-linux ([the CPU backend](docs/engine-cpu.md); on Linux a static ELF with no libc).

The name: 草薙剣 (Kusanagi) is the blade from the same legend as murakumo (the network) and yamata (the router).

## Quick start

On an Apple Silicon Mac, with a [kotoba-lang/amu](https://github.com/kotoba-lang/amu) checkout at `$AMU` (records
pin the build they used) and the pinned model, `unsloth/Qwen3.5-4B-GGUF` @ `e87f176`, `Qwen3.5-4B-Q4_K_M.gguf`:

```
# build the engine server with Amu selfhost
$AMU/bin/amu compile engine/serve.kotoba --source-path engine/src --runtime-profile amu-program-metal -o kusanagi-serve

# serve the model on 127.0.0.1:18434; it is refused unless its sha256 equals the digest file
printf %s 00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4 > model.sha256
./kusanagi-serve --model Qwen3.5-4B-Q4_K_M.gguf --digest model.sha256
```

Then call it like any OpenAI-compatible server:

```
curl http://127.0.0.1:18434/v1/models

curl -N http://127.0.0.1:18434/v1/chat/completions \
  -d '{"messages":[{"role":"user","content":"Hello"}],"stream":true}'
```

The server binds `127.0.0.1` only. It serves `GET /v1/models`, `POST /v1/chat/completions` (SSE streaming),
`POST /v1/completions` and `GET /health`. Today it decodes greedily, with a 512-token context, one model
(Qwen3.5-4B) and one request at a time. Details and limits: [docs/engine-serve.md](docs/engine-serve.md). The
`kusanagi` CLI (`pull`, `run`, `list`, `ps`, `rm`) and a model library are the next steps (`s-cli`,
`s-model-store` in [the plan](docs/positioning-gap.md)).

## What is here

| Path | What |
| --- | --- |
| [`engine/`](engine/) | The engine: Kotoba sources (`engine/src/kusanagi/engine/`, namespace `kusanagi.engine.*`), the server entries `engine/serve.kotoba` (Metal) and `engine/serve-cpu.kotoba` (CPU), the platform modules of the CPU build (`engine/plat/`), and test tools |
| [`bench/`](bench/) | Benchmark runs (`results/`), published records with raw data and sha256 (`published/`), oracles, and the hand-written MSL kernels the engine still loads until E7 (`kernels/`) |
| [`osdk/`](osdk/) | Ontologies: the [target positioning and its gap](docs/positioning-gap.md) and the [engine comparison](docs/engine-comparison.md). The docs are generated from them |
| [`docs/`](docs/) | [The plan](docs/engine-plan.md), [engine profiles](docs/engine-profiles.md), [the server](docs/engine-serve.md), [the CPU backend](docs/engine-cpu.md), [how we measure](docs/benchmarks.md), [the roadmap](docs/inference-roadmap.md) |

Speed numbers appear only as published benchmarks, with reproduction steps, raw data and hashes (AWAI-18):
[bench/published/](bench/published/).

## Where it came from

Until 2026-12-16 this engine lived in [kotoba-lang/murakumo](https://github.com/kotoba-lang/murakumo) as "Murakumo
the engine". It moved here with its git history (`git log -- engine/`). That day Murakumo was split into three
products:

| Product | Namesake | What it is | Repositories |
| --- | --- | --- | --- |
| **kusanagi** | 草薙剣 | The inference engine (this repository) | kotoba-lang/kusanagi |
| **murakumo** | 天叢雲剣 | The network: murakumo.cloud, api.murakumo.cloud `/v1`, fleet control plane, node CLI, fleet ontology | [kotoba-lang/murakumo](https://github.com/kotoba-lang/murakumo), [network-awai/cloud-murakumo](https://github.com/network-awai/cloud-murakumo), [network-awai/app-murakumo](https://github.com/network-awai/app-murakumo) |
| **yamata** | 八岐大蛇 | The fleet router | [network-awai/app-itonami-yamata](https://github.com/network-awai/app-itonami-yamata) |

kusanagi does not depend on murakumo or yamata. Fleet nodes may run kusanagi as one backend among others. Records
and benchmark files written before the split say "murakumo" for this engine. They are kept as they were, because
their hashes are published.

## CI

CI runs on Awai, not GitHub Actions. The jobs are listed in [`.awai/ci.json`](.awai/ci.json). Each job reports its
result as an `awai-vm/<job>` commit status:

- `policy`: `scripts/ci/policy.mts` enforces the repository policy. There are no `.sh` or `.mjs` files except the
  frozen list of bench/kernels gate drivers, which may only shrink. Reserved ports and excluded hosts are refused.
- `engine`: the static contracts of `kusanagi-serve` (`engine/tools/serve-contract.test.mts`), the CLI
  (`engine/tools/cli-contract.test.mts`) and the CPU backend with its x86_64-linux bundler
  (`engine/tools/cpu-contract.test.mts`). The live checks write benchmark records: `engine/tools/serve-check.mts`
  needs an Apple Silicon Mac; `engine/tools/cpu-check.mts` runs on aarch64-macos or x86_64-linux.
- `osdk`: both ontologies compile, and the generated docs match them.

## License

Apache-2.0, see [LICENSE](LICENSE).
