# kusanagi

kusanagi is an inference engine for one machine. You use it the way you use Ollama: pull a model, run it, and serve it
on a local OpenAI-compatible API. The engine is written in Kotoba and compiled by Amu selfhost. Nothing else runs
on the engine path: no Node, TypeScript, C, Python or third-party engine. It aims to run on every hardware backend
Amu supports, and as Wasm emitted by Amu in the browser, under WASI and in the Awai OS WebView.

Until 2026-12-16 this engine lived in [kotoba-lang/murakumo](https://github.com/kotoba-lang/murakumo) as "Murakumo
the engine". That day Murakumo was split into three products:

| Product | Namesake | What it is | Repositories |
| --- | --- | --- | --- |
| **kusanagi** | 草薙剣 | The inference engine (this repository) | kotoba-lang/kusanagi |
| **murakumo** | 天叢雲剣 | The network: murakumo.cloud, api.murakumo.cloud `/v1`, fleet control plane, node CLI, fleet ontology | [kotoba-lang/murakumo](https://github.com/kotoba-lang/murakumo), [network-awai/cloud-murakumo](https://github.com/network-awai/cloud-murakumo), [network-awai/app-murakumo](https://github.com/network-awai/app-murakumo) |
| **yamata** | 八岐大蛇 | The fleet router | [network-awai/app-itonami-yamata](https://github.com/network-awai/app-itonami-yamata) |

The names come from one legend. 天叢雲剣 (Ame-no-Murakumo, "heavenly gathering clouds") was found in the tail of the
eight-headed serpent 八岐大蛇 (Yamata no Orochi). The same sword was later called 草薙剣 (Kusanagi, "grass-cutter").
murakumo is the cloud of nodes. yamata is the router: one body with many heads. kusanagi is the blade, the part
that runs the model. kusanagi does not depend on murakumo or yamata. Fleet nodes run kusanagi as one backend
among others.

## Status

This repository is being set up. The engine (`engine/`), its benchmarks (`bench/`), the engine docs and the
positioning and engine-comparison ontologies (`osdk/`) move here from kotoba-lang/murakumo with their git history.
That happens once the open E4 work (streaming `/v1` from the engine binary) has merged there. Until then the
sources are at [kotoba-lang/murakumo `engine/`](https://github.com/kotoba-lang/murakumo/tree/main/engine).

The target, the current gap and the repository plan are generated from an ontology:
[docs/positioning-gap.md](https://github.com/kotoba-lang/murakumo/blob/main/docs/positioning-gap.md). It will be
`docs/positioning-gap.md` here after the move. Speed numbers appear only as published benchmarks, with reproduction
steps, raw data and hashes (AWAI-18).

## CI

CI runs on Awai, not GitHub Actions. The jobs are listed in [`.awai/ci.json`](.awai/ci.json). Each job reports
its result as an `awai-vm/<job>` commit status. `scripts/ci/policy.mts` enforces the repository policy: no `.sh` or
`.mjs` files, and none of the reserved ports or excluded hosts it lists.

## License

Apache-2.0, see [LICENSE](LICENSE).
