/**
 * Ontology objects: the target positioning the owner set on 2026-12-16, the
 * current state of kusanagi (the engine) and Amu, the gap between them, and
 * the split of Murakumo into kusanagi (engine), murakumo (network) and yamata
 * (router), with its repository plan and the decisions behind it.
 *
 * Every fact carries an evidence reference, an evidence kind, observedAt and an
 * observed | hypothesis status. Effort estimates are hypotheses by definition.
 * No speed claim appears here; speed lives only in published benchmarks
 * (AWAI-18), see osdk/engine-comparison and bench/published/.
 *
 * Read on 2026-12-16 unless a fact says otherwise.
 */
import type {
  Component,
  CurrentStateFact,
  EvidenceKind,
  EvidenceStatus,
  ExecutionTarget,
  GapAssessment,
  GapStatus,
  LibraryModel,
  MigrationStep,
  PositioningData,
  PositioningRequirement,
  Product,
  ReferenceFeature,
  RepoDecision,
  RepoPlanStep,
  TargetPositioning,
} from "./types.mts";
import { GAP_SCORE } from "./gap-score.mts";

export const AS_OF = "2026-12-16T12:20:00Z";
const T = AS_OF;

const MK = "https://github.com/kotoba-lang/murakumo/blob/b03c2d8a";
const AMU = "https://github.com/kotoba-lang/amu/blob/f2ff59a2e";
const AMU_C = (sha: string) => `https://github.com/kotoba-lang/amu/commit/${sha}`;
const OL = "https://github.com/ollama/ollama/blob/v0.40.22";
const EC = `${MK}/docs/engine-comparison.md`;

// ---------------------------------------------------------------- positioning

const SPLIT_DIRECTIVE =
  "owner decision 2026-12-16 (codex:murakumo-kusanagi-split, item 1185, final): split Murakumo into three named parts after 天叢雲剣 / 草薙剣 / 八岐大蛇 — kusanagi = the inference engine, murakumo = the network, yamata = the router";

export const positioning: TargetPositioning[] = [
  {
    positioningId: "kusanagi-2026-12",
    name: "kusanagi: an Ollama-like inference engine in Kotoba, built by Amu selfhost",
    statement:
      "kusanagi is first an inference engine for one machine, close to Ollama in use: pull a model, run it, serve it on a local OpenAI-compatible API, manage the models on disk. Its engine is Kotoba compiled by Amu selfhost, with no Node, TypeScript, C, Python or third-party engine on the engine path. It runs on every hardware backend Amu supports, and as Wasm emitted by Amu in the browser, under WASI and in the Awai OS WebView. Until 2026-12-16 this was called Murakumo the engine (kotoba-lang/murakumo#726); murakumo is now the network and yamata the router.",
    referenceProduct: "Ollama",
    referenceVersion: "v0.40.22 (2026-12-05)",
    ownerDirectiveRef:
      "owner direction 2026-12-16 (codex:murakumo-positioning-gap, item 1175): 'murakumo のポジショニングを改めて整理して, 基本的には 推論 engine, ollama に近い立場で, kotoba, amu selfhost が望ましい, また実行環境が amu 対応 hw に加えて amu 経由からの wasm も対応'; renamed to kusanagi by " +
      SPLIT_DIRECTIVE,
    decidedAt: T,
    fleetPlacement:
      "The fleet is not part of kusanagi. The network (murakumo: murakumo.cloud, api.murakumo.cloud /v1, fleet control plane, node CLI and enrollment, fleet ontology) stays in kotoba-lang/murakumo, network-awai/cloud-murakumo and network-awai/app-murakumo; the router (yamata: fleet router, dan-lan supervisor, backend profiles) moves to network-awai/app-itonami-yamata. Fleet nodes run kusanagi as one backend among others; kusanagi never depends on murakumo or yamata.",
    fleetPlacementStatus: "accepted",
  },
];

// ---------------------------------------------------------------- Ollama (reference product)

const ref = (featureId: string, name: string, behavior: string, docRef: string): ReferenceFeature => ({
  featureId,
  product: "Ollama",
  name,
  behavior,
  docRef,
  observedAt: T,
  status: "observed",
});

export const referenceFeatures: ReferenceFeature[] = [
  ref("ol-cli", "CLI pull / run / serve / ls / ps / rm / stop / create", "One binary: `ollama pull gemma4`, `ollama run gemma4`, `ollama serve`, `ollama ls`, `ollama ps`, `ollama rm`, `ollama stop`, `ollama create -f Modelfile`.", `${OL}/docs/cli.mdx`),
  ref("ol-modelfile", "Modelfile", "Declarative model config: FROM (model, GGUF file or Safetensors dir), PARAMETER, TEMPLATE, SYSTEM, ADAPTER, LICENSE, MESSAGE.", `${OL}/docs/modelfile.mdx`),
  ref("ol-library", "Model library", "Models are pulled by name:tag from the ollama.com library and pushed back with `ollama push`; digests identify layers.", `${OL}/docs/api.md#pull-a-model`),
  ref("ol-api", "Native /api", "/api/generate, /api/chat, /api/embed, /api/tags, /api/show, /api/pull, /api/push, /api/create, /api/copy, /api/delete, /api/ps, /api/version on localhost:11434, streaming NDJSON.", `${OL}/docs/api.md`),
  ref("ol-openai", "OpenAI-compatible /v1", "/v1/chat/completions, /v1/completions, /v1/models, /v1/embeddings and /v1/responses on the same local server.", `${OL}/docs/api/openai-compatibility.mdx`),
  ref("ol-gguf", "GGUF and Safetensors import", "`FROM ./model.gguf` imports a single-file GGUF without re-quantizing; Safetensors directories import too.", `${OL}/docs/import.mdx`),
  ref("ol-offload", "Automatic GPU offload", "The scheduler fits layers to free GPU memory and spills the rest to CPU; `ollama ps` shows the split (for example 100% GPU or 48%/52% CPU/GPU).", `${OL}/docs/faq.mdx#how-can-i-tell-if-my-model-was-loaded-onto-the-gpu`),
  ref("ol-backends", "GPU backends", "NVIDIA CUDA, AMD ROCm, Vulkan (enabled by default on Linux/Windows), Apple Metal; README names llama.cpp as the supported backend.", `${OL}/docs/gpu.mdx; ${OL}/README.md#supported-backends`),
  ref("ol-install", "One-step install, local server", "Installers for macOS, Windows, Linux (curl | sh) and Docker; the server listens on 127.0.0.1:11434 by default.", `${OL}/README.md#download; ${OL}/docs/faq.mdx`),
  ref("ol-release", "Versioned releases", "Tagged GitHub releases with per-platform artifacts (latest v0.40.22, 2026-12-05).", "https://github.com/ollama/ollama/releases/tag/v0.40.22"),
];

// ---------------------------------------------------------------- requirements

const req = (
  requirementId: string,
  area: PositioningRequirement["area"],
  title: string,
  ideal: string,
  acceptanceCriterion: string,
  weight: number,
  critical: boolean,
  referenceFeatureIds: string[] = [],
): PositioningRequirement => ({
  requirementId,
  positioningId: "kusanagi-2026-12",
  area,
  title,
  ideal,
  acceptanceCriterion,
  weight,
  critical,
  referenceFeatureIds,
});

export const requirements: PositioningRequirement[] = [
  // role
  req("r-role-engine", "role", "Engine first", "kusanagi is a single-node inference engine; running a model locally is the first thing it does.", "The README lead and Quick start install the engine and run a model with no external model server and no fleet enrollment.", 3, true, ["ol-install"]),
  req("r-role-fleet-layer", "role", "Fleet is a separate layer", "Fleet routing, control plane, enrollment and economy live outside the engine repository and the engine never imports them.", "kotoba-lang/kusanagi contains no fleet router, control plane or node CLI; murakumo (kotoba-lang/murakumo, network-awai/cloud-murakumo) and yamata (network-awai/app-itonami-yamata) hold them.", 2, false),
  // api
  req("r-api-openai", "api", "OpenAI-compatible /v1 from the engine", "The engine binary itself serves /v1/chat/completions (streaming), /v1/completions, /v1/models and /v1/embeddings on localhost.", "curl localhost:<port>/v1/chat/completions with stream=true against the engine binary returns tokens equal to the engine's greedy oracle.", 3, true, ["ol-openai"]),
  req("r-api-native", "api", "Ollama-style native API", "The engine serves /api/generate, /api/chat, /api/tags, /api/show, /api/ps and /api/pull with NDJSON streaming.", "An Ollama client (for example the ollama Python library) pointed at the engine lists models and completes a chat.", 1, false, ["ol-api"]),
  // model management
  req("r-mm-cli", "model-mgmt", "pull / run / serve / list / ps / rm CLI", "`kusanagi pull`, `run`, `serve`, `list`, `ps`, `rm`, `show`, `stop` manage and run local models.", "Each subcommand exists in the engine CLI and a CI test runs pull -> run -> rm on a small model.", 2, true, ["ol-cli"]),
  req("r-mm-config", "model-mgmt", "Modelfile-like model config", "A declarative Kotoba model file names the weights (by digest), parameters, chat template and system prompt.", "`kusanagi create -f <file>` builds a runnable model from a GGUF and the parameters show in `kusanagi show`.", 1, false, ["ol-modelfile"]),
  req("r-mm-library", "model-mgmt", "Digest-pinned model library", "Models are pulled by name:tag from a library manifest; every blob is sha256-checked before use.", "`kusanagi pull qwen2.5:0.5b` downloads, verifies the digest and refuses a tampered blob.", 2, false, ["ol-library"]),
  req("r-mm-gguf", "model-mgmt", "GGUF weights", "The engine reads GGUF directly, at least Q8_0 and Q4_K_M.", "The engine loads a Q8_0 and a Q4_K_M GGUF and its greedy tokens equal a pinned oracle.", 2, false, ["ol-gguf"]),
  req("r-mm-families", "model-mgmt", "Model families", "The engine runs the families people pull from a library: Qwen, Llama, Gemma, Mistral, plus MoE.", "At least four families pass the oracle gate, one of them MoE.", 1, false),
  req("r-mm-offload", "model-mgmt", "Automatic GPU offload", "The engine measures free GPU memory, puts what fits on the GPU and runs the rest on CPU; `ps` shows the split.", "A model larger than GPU memory runs with a reported CPU/GPU split and the same tokens as the all-GPU run.", 2, false, ["ol-offload"]),
  // language
  req("r-lang-kotoba", "language", "Engine written in Kotoba", "Every engine source file, kernels included, is Kotoba; GPU code is emitted from Kotoba, not hand-written in MSL/GLSL/CUDA.", "The engine path has only .kotoba sources; no hand-written shader text is loaded at run time.", 2, true),
  req("r-lang-no-ext-runtime", "language", "No external runtime on the engine path", "Serving a request touches no Node, TypeScript, C, Python, Hermes or third-party engine (KOTOBA-262).", "Process tree of a serving engine contains only the Amu-built binary; no Splash, llama-server, node or python.", 3, true),
  // toolchain
  req("r-tc-amu-selfhost", "toolchain", "Built by Amu selfhost", "bin/amu (selfhost) builds the engine from source, reproducibly.", "Two clean builds with the pinned bin/amu give the same engine digest.", 3, true),
  req("r-tc-kernels-amu", "toolchain", "GPU kernels from Amu", "Amu emits every GPU kernel (MSL, SPIR-V, WGSL, CUDA) from KIR v2.", "No file under bench/kernels/ is read by the engine; each kernel's bytes come from bin/amu.", 2, false),
  // hw targets
  req("r-hw-metal", "hw-target", "Apple Metal", "macOS arm64 GPU through Metal.", "The engine passes the oracle gate on an owned Apple-silicon Mac.", 2, true, ["ol-backends"]),
  req("r-hw-vulkan", "hw-target", "Vulkan (AMD / Intel / ARM)", "Linux GPU through Vulkan/SPIR-V, including the owned 7735HS and gad nodes.", "The engine passes the oracle gate on 7735HS (RADV) through an Amu-built executor.", 2, false, ["ol-backends"]),
  req("r-hw-cuda", "hw-target", "NVIDIA CUDA", "NVIDIA GPUs through an Amu-emitted kernel route.", "The engine passes the oracle gate on an NVIDIA GPU.", 1, false, ["ol-backends"]),
  req("r-hw-cpu", "hw-target", "CPU (aarch64, x86_64)", "A CPU path on every Amu native target, used alone or as the offload spill.", "The engine passes the oracle gate CPU-only on aarch64-macos and x86_64-linux.", 2, false),
  req("r-hw-android", "hw-target", "Awai OS (Android)", "The engine runs natively on Awai OS (Android 17 Cuttlefish) as an Amu-built Bionic program.", "The engine passes the oracle gate inside the Awai OS VM on gad.", 1, false),
  // wasm targets
  req("r-wasm-browser", "wasm-target", "Browser Wasm + WebGPU", "Amu compiles the engine to wasm32 with WGSL kernels and it runs in a browser.", "A page loads the Amu-built .wasm, runs Qwen2.5-0.5B on WebGPU and matches the oracle tokens.", 2, false),
  req("r-wasm-wasi", "wasm-target", "WASI component", "Amu emits the engine as a WASI component that runs CPU-only under wasmtime.", "wasmtime runs the component and its tokens equal the oracle.", 1, false),
  req("r-wasm-webview", "wasm-target", "Awai OS WebView", "The browser build runs inside the Awai OS WebView 157.", "The browser build passes the oracle gate in WebView 157 inside the Awai OS VM.", 1, false),
  // ops
  req("r-ops-install", "ops", "One-step install, local server", "One installer puts the engine binary on PATH; `kusanagi serve` listens on a loopback port with no cloud account.", "On a clean Mac and a clean Linux box, install + `kusanagi run <model>` works with no other process.", 2, false, ["ol-install"]),
  req("r-ops-bench", "ops", "Speed only as published benchmarks", "Every speed number has reproduction steps, raw data and a sha256 (AWAI-18).", "bench/published/index.json lists every number the README shows.", 1, false),
  req("r-ops-policy", "ops", "Repository policy: zero .sh / .mjs", "The engine repository holds no .sh or .mjs files.", "git ls-files '*.sh' '*.mjs' prints nothing.", 1, false),
  // packaging
  req("r-pkg-release", "packaging", "Versioned, signed releases per target", "Tagged releases ship a signed engine for macOS arm64, Linux x86_64, Android and Wasm.", "A GitHub release exists with one artifact per target and its signature verifies.", 2, false, ["ol-release"]),
  req("r-pkg-engine-artifact", "packaging", "Engine is its own artifact", "The engine binary is packaged apart from any fleet/control-plane CLI.", "The release's engine artifact contains no fleet or control-plane code.", 1, false),
];

// ---------------------------------------------------------------- current state

const fact = (factId: string, subject: string, observedValue: string, evidenceKind: EvidenceKind, evidenceRef: string, status: EvidenceStatus = "observed"): CurrentStateFact => ({
  factId,
  subject,
  observedValue,
  status,
  evidenceKind,
  evidenceRef,
  observedAt: T,
});

export const facts: CurrentStateFact[] = [
  fact("f-readme-lead", "README lead", "Opens with 'The Kotoba inference engine ... compiled by Amu selfhost ... runs on the Mac's GPU through Metal', then a Quick start that joins the network with 'a model server you already run' (murakumo node init / doctor --local-url :11434).", "repo-history", `${MK}/README.md`),
  fact("f-live-path", "What serves traffic today", "Orca gateway -> yamata fleet router on dan-lan -> Splash 1.7.8 on Mac mini M4 nodes; the Kotoba engine serves none of it.", "live-probe", `${EC}#current-state`),
  fact("f-engine-serve-v1", "Engine /v1", "The Amu-built engine binary (kusanagi-serve) serves /v1/chat/completions (SSE streaming), /v1/completions, /v1/models and /health on 127.0.0.1 with its own Kotoba tokenizer and Qwen3.5 chat template; on 7 prompts streamed and not streamed its tokens equal the engine's greedy oracle and its prompt ids equal llama.cpp's. Greedy only, context 512, one request at a time, no /v1/embeddings.", "live-probe", "kotoba-lang/kusanagi:docs/engine-serve.md ; kotoba-lang/kusanagi:bench/results/2026-12-16-e4-serve/README.md"),
  fact("f-engine-serve-process", "Engine serving process", "The serving process is the Amu-built Mach-O alone: no child processes, and otool -L lists only /usr/lib/libSystem.B.dylib; sockets and Metal are reached through dlsym (amu ADR 0405).", "live-probe", `${MK}/bench/results/2026-12-16-e4-serve/raw/results.json (processTree)`),
  fact("f-split-moved", "Engine repository", "engine/, bench/, osdk/ and the engine docs (engine-plan, engine-profiles, engine-serve, inference-roadmap, benchmarks, media-generation-roadmap, positioning-gap and engine-comparison .md/.json, README poster SVGs) are in kotoba-lang/kusanagi with their history: the import of kotoba-lang/murakumo@d621dcf4 kept 123 commits (12 on engine/, the last the E4 commit e377b37) and 2,101 files, 31 of them frozen .sh/.mjs under bench/kernels. kusanagi-serve built there with amu 017ed41f is byte-identical to the build from murakumo main (sha256 3a3dcf08c0b8…, only libSystem linked).", "repo-history", "kotoba-lang/kusanagi#2 (merge commit 21282d5d, not squashed) ; git log -- engine/ in kotoba-lang/kusanagi ; kotoba-lang/murakumo#737 (2ca99456) removed the paths there and left pointers"),
  fact("f-engine-renamed", "Engine identifiers", "The engine's own names say kusanagi: response ids chatcmpl-kusanagi-N (/v1/chat/completions) and cmpl-kusanagi-N (/v1/completions), Kotoba namespaces kusanagi.engine.* and kusanagi.serve-main (sources at engine/src/kusanagi/engine/), bench harness namespaces kusanagi.*, and the two ontologies lang.kotoba.kusanagi.{positioninggap,enginecomparison}.ontology (authority kotoba-lang/kusanagi). The built kusanagi-serve holds no 'murakumo' bytes. A git grep of main in kotoba-lang/murakumo, network-awai/app-itonami-yamata (incl. orca-gateway), cloud-murakumo, cloud-murakumo-{api,app,site,cli,installer,ipfs-gateway,market-intel,market-analyst} and app-murakumo found no code that parses the old id prefix or imports the old namespace, so no dual-name window was kept.", "repo-history", "kotoba-lang/kusanagi:engine/tools/serve-contract.test.mts ; kotoba-lang/kusanagi:bench/results/2026-12-16-serve-check/README.md"),
  fact("f-engine-serve-check", "Engine serve-check after the rename", "After the rename (engine sources kusanagi.engine.*, amu 017ed41f, the pinned Qwen3.5-4B Q4_K_M) the full serve-check passed: on the 7 cases streamed and not streamed the tokens equal the engine's greedy oracle, every stream equals its non-streamed answer, the prompt ids equal llama.cpp's, and every response id is chatcmpl-kusanagi-N or cmpl-kusanagi-N; prompt ids, tokens and replies are identical to the run before the rename.", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-16-serve-check/README.md (SHA256SUMS sha256 b799a53c239e269e2ecc8efdd457a5f222509dd19e9d887c0a2733c8a3359e55)"),
  fact("f-engine-src", "Engine sources", "engine/src/kusanagi/engine/ (namespace kusanagi.engine.*, renamed from murakumo.engine.* on 2026-12-16, f-engine-renamed) is 17 .kotoba files (base, metal, profile, ucd, kernels/{attn,head,norm,quant,dflash,deltanet}, model/qwen35, srv/{buf,json,tok,chat,serve}); kernels on the path are hand-written MSL until E7.", "repo-history", `kotoba-lang/kusanagi:engine/src/kusanagi/engine/ (was ${MK}/engine/src/murakumo/engine/) ; ${MK}/docs/engine-plan.md (E7)`),
  fact("f-engine-gguf", "Engine weights", "The engine reads GGUF Q8_0 (Qwen2.5-0.5B) and Q4_K_M (Qwen3.5-4B) and its greedy tokens equal a pinned oracle.", "repo-history", `${MK}/README.md#benchmarks ; bench/published/index.json`),
  fact("f-engine-families", "Engine model families", "Two model files on the path: Qwen2.5 (dense) and Qwen3.5 (gated DeltaNet); no Llama, Gemma, Mistral or MoE yet (E6 open).", "repo-history", `${MK}/engine/src/murakumo/engine/model/ ; docs/engine-plan.md (E6)`),
  fact("f-engine-metal-only", "Engine backends", "Metal (engine/src/kusanagi/engine/metal.kotoba), since s-cpu the CPU on aarch64-macos and x86_64-linux (f-engine-cpu), and since s-vulkan a Vulkan route on Linux (kusanagi-run-vk on the command line and kusanagi-serve-vk on /v1, f-engine-vulkan-gad); no CUDA or Wasm path in engine/.", "repo-history", "kotoba-lang/kusanagi:engine/src/kusanagi/engine/ ; kotoba-lang/kusanagi:docs/engine-cpu.md"),
  fact("f-engine-cpu", "Engine CPU backend", "engine/src/kusanagi/engine/cpu/ (Kotoba, compiled by Amu selfhost) runs Qwen3.5-4B Q4_K_M on one CPU core: on the 7 cases of the E4 record its greedy tokens equal the engine oracle and its prompt ids equal llama.cpp's on aarch64-macos (21mbp, M1 Max) and x86_64-linux (gad, loopback-only network namespace), and kusanagi-serve-cpu answers /v1 with the same server as Metal. Matvecs are integer dot products over 30-bit block fixed-point activations, rounded once per row; a pass of more than 2 tokens takes its weights rounded to f16, as Metal's simdgroup matmul does (without it the code case left the oracle at its 5th token, a top-2 gap of 0.0009). Decode is about 10.5 s per token on gad with 7 gates in parallel; scalar, one thread.", "live-probe", "kotoba-lang/kusanagi:docs/engine-cpu.md ; kotoba-lang/kusanagi:bench/results/2026-12-16-s-cpu/README.md"),
  fact("f-engine-built-by-amu", "Engine toolchain", "The engine is a Kotoba program compiled by Amu selfhost (bin/amu); benchmark records pin the compiler build.", "repo-history", `${MK}/README.md ; bench/results/2026-11-15-e2-decode/README.md`),
  fact("f-engine-oracle-gate", "Engine correctness gate", "Every build passes a gate with must-fail mutants and digest / wrong-model refusals; the GGUF is digest-checked before load.", "repo-history", `${MK}/README.md#benchmarks ; docs/engine-plan.md (E1)`),
  fact("f-engine-cli", "Engine CLI", "kusanagi, an Amu-built Kotoba CLI (engine/cli.kotoba, engine/src/kusanagi/cli/; only libSystem linked, CFNetwork for HTTPS through dlsym), has serve, run, pull, list (ls), ps, rm, show and stop with Ollama v0.40.22's names, columns and messages. On a Mac, engine/tools/cli-check.mts passed 27 checks: pull of the pinned Qwen3.5-4B Q4_K_M (HTTPS download of 2.7 GB in 342 s, digest verified; a tampered digest and an http:// entry refused, no blob left) -> run (starts kusanagi-serve, answers 'Paris', equals the /v1 reply) -> ps -> stop -> serve -> rm. The library was a built-in table of one model until s-model-store replaced it with the manifest (f-model-store).", "live-probe", "kotoba-lang/kusanagi:docs/engine-cli.md ; kotoba-lang/kusanagi:bench/results/2026-12-16-s-cli/summary.json"),
  fact("f-engine-cli-ci", "Engine CLI on CI", "The awai-vm engine job on gad runs engine/tools/cli-contract.test.mts (commands, messages, loopback-only, https + digest pins, refused fleet ports, store layout, and the passing Mac record with its SHA256SUMS); it cannot run the Mach-O binary: the CLI is macOS-only (Metal engine, CFNetwork HTTPS, _NSGet*, proc_pidpath) and gad runs Linux with no network.", "repo-history", "kotoba-lang/kusanagi:.awai/ci.json ; engine/tools/cli-contract.test.mts"),
  fact("f-model-store", "Model store, library manifest and model file", "kusanagi pull takes models from the digest-pinned library manifest engine/library.kotoba (Kotoba S-form data embedded in the CLI by engine/tools/gen-library.mts, read by the CLI's own Kotoba S-form reader; 4 entries: qwen3.5:4b, qwen3.5:latest, qwen2.5:0.5b, qwen2.5:0.5b-instruct-q8_0; each a public Hugging Face file pinned to a commit with its SHA-256, size and Apache-2.0 LICENSE at a pinned commit, checked against the source by library-check.mts). kusanagi create -f reads a Kotoba model file (from a GGUF path or a library name; parameter :num_predict and :think; system; license; TEMPLATE, ADAPTER, MESSAGE and sampling parameters refused with the reason) and show prints Parameters, System and License, with --modelfile, --parameters, --system, --template, --license. On a Mac engine/tools/store-check.mts passed 34 of 34 records (127 checks): pull qwen2.5:0.5b over HTTPS (76426 ms, digest verified), a tampered blob in the store refused and deleted, $KUSANAGI_LIBRARY refusals (wrong digest, http://, no license) and the built-in pin winning; create -f from the pinned Qwen3.5-4B GGUF, show and every flag, show --modelfile rebuilt by create with the same config digest, run with the system message and :num_predict applied (equal to the /v1 reply; usage.completion_tokens 16 = :num_predict, finish_reason length), from a library name inheriting its license, refused model files, rm.", "live-probe", "kotoba-lang/kusanagi:docs/engine-model-store.md ; kotoba-lang/kusanagi:bench/results/2026-12-16-s-model-store/summary.json"),
  fact("f-model-store-ci", "Model store on CI", "The awai-vm engine job on gad runs engine/tools/gen-library.mts --check (the embedded manifest is current) and engine/tools/store-contract.test.mts (manifest pins and licenses, model file instructions and refusals, show flags, run applying the model file, and the passing Mac record taken with this manifest and its SHA256SUMS); the positioning-gap OaC test checks that the LibraryModel objects equal the manifest.", "repo-history", "kotoba-lang/kusanagi:.awai/ci.json ; engine/tools/store-contract.test.mts ; osdk/positioning-gap/osdk.test.mts"),
  fact("f-no-model-cli", "Model CLI", "The installed `murakumo` CLI is the cljk node/control-plane CLI (node init, doctor, join); there is no pull/run/serve/list/ps/rm for local models.", "repo-history", `${MK}/README.md#quick-start ; src/murakumo/`),
  fact("f-no-native-api", "Native /api", "No component serves /api/generate or /api/chat; the fleet router only probes backends' /api/tags as a health path.", "repo-history", `${MK}/tools/fleet-router/router.mts`),
  fact("f-infer-registry", "Model registry", "infer.edn is a distributed-inference registry (shard plans, head/worker memory policy) for the fleet, not a per-user model config or library.", "repo-history", `${MK}/infer.edn ; README.md`),
  fact("f-no-offload", "GPU/CPU split", "The engine puts the whole model on the Metal GPU; there is no memory probe, CPU spill or split report.", "repo-history", `${MK}/engine/src/murakumo/engine/metal.kotoba`, "hypothesis"),
  fact("f-fleet-in-repo", "Fleet code in the engine repo", "kotoba-lang/murakumo holds 228 src/ files of cljk control plane (fleet, cloud, enroll, economy, artifact, kekkai), hermes/ profiles, and macos-client/ (Swift + .mjs + Python mlx-engine.py).", "repo-history", `${MK}/src/murakumo/ ; ${MK}/hermes/ ; ${MK}/macos-client/`),
  fact("f-cloud-has-gateway", "cloud-murakumo", "network-awai/cloud-murakumo already runs the public fleet gateway (packages/api fleet_gateway_origin.js, api.murakumo.cloud).", "repo-history", `network-awai/cloud-murakumo#374 ; ${EC}#implementation-variants`),
  fact("f-yamata-live", "Fleet router as its own app", "The fleet router, Kekkai gate, 7735HS node profile, dan-lan supervisor, telemetry bridge and Orca gateway are the Itonami app network-awai/app-itonami-yamata (history from tools/fleet-router; tools/fleet-router is a pointer here). dan-lan runs the yamata main build (5029b40): deployed.mts verify 7/7 and orca-gateway install.mts verify 5/5 match by sha256; after a restart with a rollback copy (backups-pre-yamata-20261216) the router listens on 18230, 8/8 qwen4 lanes are ready and a request through :18236 is served. Tests run on the Awai VM CI plane (gad, status awai-vm/yamata), not GitHub Actions.", "live-probe", "https://github.com/network-awai/app-itonami-yamata/pull/1 ; https://github.com/network-awai/awai-os/pull/1190"),
  fact("f-sh-mjs", "Repository policy", "81 tracked .sh / .mjs files in kotoba-lang/murakumo (scripts/, test/, macos-client/, release/).", "repo-history", "git ls-files '*.sh' '*.mjs' | wc -l at b03c2d8a"),
  fact("f-no-release", "Releases", "kotoba-lang/murakumo has no GitHub release; install.sh installs the node CLI from murakumo.cloud.", "repo-history", `${EC}#rows`),
  fact("f-published-bench", "Benchmarks", "Every README speed number links a bench/published record with raw-data sha256 (AWAI-18).", "repo-history", `${MK}/bench/published/index.json`),
  fact("f-cloud-consumes-murakumo", "cloud-murakumo consumes the control plane", "network-awai/cloud-murakumo deps.edn and packages/api/deps.edn depend on io.github.kotoba-lang/murakumo by :local/root ../../kotoba-lang/murakumo (its :mirror alias overrides the same coordinate), and its node-CLI release runbook and murakumo.cloud install.sh install the node CLI from kotoba-lang/murakumo.", "repo-history", "network-awai/cloud-murakumo:deps.edn ; packages/api/deps.edn ; docs/runbook-node-cli-economy-release.md (main, read 2026-12-16)"),
  fact("f-engine-small", "Engine size", "engine/ is 11 .kotoba files (168 KB, 11 commits); bench/ is 2,028 files (35 MB: results, published records, kernels, oracle); the control plane is src/ + test/ + kotoba/ (608 files, 6 MB).", "repo-history", "du / git log -- engine at 6da6f5ae"),
  fact("f-splash-dependency", "Splash", "The serving path depends on Splash (Inco AI, Apache-2.0), a third-party engine, on every M4 node.", "live-probe", `${EC}#rows`),
  // Amu
  fact("f-amu-native-hosts", "Amu native hosts", "bin/amu is a self-rebuilt native macOS ARM64 executable; bin/x86_64-linux/amu is the Linux x86_64 entry (loaderless static ELF64); omitted --target means the host target (ADR 0396).", "repo-history", `${AMU}/README.md ; ${AMU}/native-product.json`),
  fact("f-amu-linux-b2-single", "Amu x86_64-linux multi-module builds", "bin/x86_64-linux/amu takes several modules only in the closed-project format kx64-v1, which is integer-only; route B2 (--format b2, seed/98) and f32/f64 take one source, so the engine's Linux build joins its modules first (engine/tools/bundle.mts, a build-host step).", "live-probe", `${AMU}/seed/98-x86_64-project.kotoba ; ${AMU}/seed/98-x86_64-b2.kotoba ; kotoba-lang/kusanagi:engine/tools/bundle.mts`),
  fact("f-amu-x86-float-cost", "Amu x86_64 float cost", "Each f32/f64 operation in Amu's x86_64 code is bracketed by stmxcsr / ldmxcsr 0x1f80 / ldmxcsr (ADR 0391 semantics, round to nearest): about 5.5 ns per add or mul on gad against 0.4-1 ns for an integer op or vector-at; an Amu closure call is about 7 ns.", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-16-s-cpu/raw/microbench-x86_64-linux.txt"),
  fact("f-amu-aarch64-linux", "Amu aarch64-linux", "aarch64-linux-static stays on the nbb route, labelled bootstrap (ADR 0367 option D, proposed).", "repo-history", `${AMU}/docs/adr/0367-seed-targets-linux-and-aiueos.md`),
  fact("f-amu-metal", "Amu Metal route", "ADR 0405: an Amu-built Mach-O reaches Metal through dyld (profile amu-program-metal); first slice implemented, one kernel on one host.", "repo-history", `${AMU}/docs/adr/0405-macos-programs-reach-metal-through-dyld.md`),
  fact("f-amu-spirv", "Amu SPIR-V kernels", "KIR v2 emits the decode kernels as SPIR-V from Amu selfhost; 105 modules pass spirv-val and the Kotoba checker, byte-identical to glslang on RADV and ANV (historical runs).", "repo-history", `${AMU}/docs/adr/0372-gpu-kernels-compile-through-amu-selfhost.md ; 0374`),
  fact("f-amu-vulkan-exec", "Amu Vulkan executor", "ADR 0375 route B2 runs on gad RADV (Radeon 8060S, GFX1151): an Amu-built x86_64-linux --format b2 image maps the system libvulkan and the RADV ICD's 31-object closure through the Kotoba loader (slice 2: physical-device properties equal the system loader's), and runs the KIR v2 module dot_rows, built in the same process, once: module bytes 8d932ea4... and output bytes e4aec1b6... equal ADR 0374's provider receipt on the same GPU (slice 3). --format platform-linked stays refused (#1510); no engine kernel runs this way yet.", "repo-history", "https://github.com/kotoba-lang/amu/pull/1940 ; https://github.com/kotoba-lang/amu/pull/1942 ; kotoba-lang/amu:docs/evidence/b2-slice3-radv-20261216/NOTES.md"),
  fact("f-7735hs-live", "7735HS is a live fleet node", "The AMD 7735HS (Radeon 680M, RDNA2) is a yamata backend node (node-7735hs.mts, AWAI-4366) serving fleet traffic (router peer 7735hs-mq-220, agent-batch lane). The r-hw-vulkan check on 2026-12-17 ran beside it without draining it: the router had 9 of 9 peers ready before and after, the node's lane idle, and verify-stability returned ok afterwards (2026-12-17-r-hw-vulkan-7735hs-run raw/fleet.json). gad (Radeon 8060S, RDNA3.5) is a different GPU, so a gad run does not stand for the 7735HS.", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-r-hw-vulkan-7735hs-run/README.md ; https://github.com/network-awai/app-itonami-yamata/blob/main/node-7735hs.mts"),
  fact("f-7735hs-android", "7735HS runs Awai OS (Android); route B2 loads its Vulkan", "The 7735HS (inventory row 7735hs-mq) is an Android 17 device (LineageOS Generic x86_64 awai, SELinux enforcing) reached over adb from gad; its Vulkan is Android's libvulkan with the HAL /vendor/lib64/hw/vulkan.radeon.so (Mesa RADV). On 2026-12-15 Amu's route B2 found no libvulkan.so.1 there (2026-12-17c-r-hw-vulkan-7735hs-probe). Since kotoba-lang/amu#1949 route B2 loads Android's bionic closure (APS2 packed relocations, RELR, bionic version names bound only to reviewed same-ABI exports, bionic-only ABI exports in tools/b2/81-bionic-x86_64) and binds dlopen(\"libvulkan.so.1\") to the vendor HAL chosen by the DRM driver (tools/b2/55-android): the x86_64 Linux route B2 images run there unchanged as the shell user, with no Android build, nothing flashed or installed, and the device identity (serial sha256, ABI, vbmeta digest, page size) checked against the inventory first (engine/tools/vulkan-android.mts). The images are static route B2 programs, not Bionic programs linked through linker64 (r-hw-android).", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-r-hw-vulkan-7735hs-run/README.md ; kotoba-lang/kusanagi:bench/results/2026-12-17-r-hw-vulkan-7735hs-serve/README.md ; kotoba-lang/kusanagi:bench/results/2026-12-17c-r-hw-vulkan-7735hs-probe/README.md"),
  fact("f-engine-vulkan-7735hs", "Engine on Vulkan (7735HS, Awai OS)", "On the 7735HS (Radeon 680M, RADV REMBRANDT through the Android HAL), kusanagi-run-vk on the E4 record's 7 cases: 6 equal the Metal greedy oracle on every token, code departs at the same near-tie as on gad (tokens 15336 and 53277, 0.00088 apart); gate-chat prompt median 739.1 ms for 34 tokens (passes of 16), decode median 142.65 ms per token (2026-12-17-r-hw-vulkan-7735hs-run). kusanagi-serve-vk on the device's loopback (reached through adb forward): the same 7 cases streamed and non-streamed with prompt ids equal to E4's, the same results, streams equal to replies, error statuses equal to E4's, no child processes and no glibc, ld-linux, bionic libc.so or linker64 mapped; TTFT median 857.7 ms, decode median 142.93 ms per token (2026-12-17-r-hw-vulkan-7735hs-serve). Built by Amu route B2 (amu#1949).", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-r-hw-vulkan-7735hs-run/README.md ; kotoba-lang/kusanagi:bench/results/2026-12-17-r-hw-vulkan-7735hs-serve/README.md"),
  fact("f-engine-kernel-abi", "Engine kernel ABI vs KIR v2 modules", "The engine's 36 kernels (engine/src/kusanagi/engine/kernels.kotoba) take (W bytes, A floats, P sixteen uints) as hand MSL. Amu's KIR v2 now builds the 15 single-token modules with that ABI (kir2-eng-*: mv and mv2 for Q8_0/Q4_K/Q5_K/Q6_K/BF16, emb, rms1, swiglu, dnf, qkr, attd, argmax; written by tools/b2/93-engine-dispatch modules): on gad RADV through route B2, 44 synthetic stages and a 19-stage slice of the real model (blk.0's DeltaNet, the Q6_K head, argmax) match an f64 reference within the recorded bounds. The multi-token kernels (mm, dnfn, qkn, attb, cpy) have no KIR v2 module yet.", "repo-history", "https://github.com/kotoba-lang/amu/pull/1945 ; kotoba-lang/amu:docs/evidence/b2-engine-kernels-radv-20261216/NOTES.md"),
  fact("f-amu-b2-project", "Amu route B2 for multi-module programs", "tools/b2/95-flatten turns a Kotoba project (--source-path roots, aliases, ADR 0405's wire 42) into one x86_64-linux --format b2 unit whose boot function is 85-boot's (loads, stores, C calls, dlsym); a test project reaches vkCreateInstance on gad RADV with no libc.so.6 or ld-linux mapped, and five malformed projects are refused by name.", "repo-history", "https://github.com/kotoba-lang/amu/pull/1944"),
  fact("f-engine-vulkan-gad", "Engine on Vulkan (gad)", "kusanagi-run-vk (engine/run-vk.kotoba, vk.kotoba, model/q35vk.kotoba; built by Amu route B2, flattened by 95-flatten; SPIR-V from KIR v2) decodes the pinned Qwen3.5-4B Q4_K_M on gad RADV (Radeon 8060S, GFX1151): on the E4 record's 7 cases, on the same prompt ids, 6 cases equal the Metal engine's greedy oracle on every token; on code the first 4 tokens are equal and the 5th pick is a near-tie (the two largest logits 0.0009 apart, the two routes pick different ones) (engine/tools/vulkan-check.mts). Since 2026-12-17 kusanagi-serve-vk (engine/serve-vk.kotoba: the shared srv/serve.kotoba with q35vk's backend, on the platform module engine/plat/linux-vk) serves /v1 on gad over loopback: on the same 7 cases, streamed and non-streamed, the prompt ids equal E4's, 6 replies equal the oracle and code is the same near-tie, the streams equal the non-streamed replies, the error statuses equal E4's, and the process maps no glibc or ld.so (engine/tools/vulkan-serve-check.mts; gate-chat decode median 27.76 ms per token, TTFT median 825 ms for 34 prompt tokens, one prompt token per pass). Since 2026-12-17 the prompt runs in passes of up to 16 tokens (Amu mm 21-24 and dnfn 26, amu #1947): on one image, gate-chat's 34-token prompt took a median of 173.5 ms against 779.7 ms with one token per pass, both with 6 cases equal and code the same near-tie (2026-12-17c-s-vulkan-batched, -pass1); kusanagi-serve-vk passes with a TTFT median of 168.8 ms (2026-12-17c-s-vulkan-serve-batched). The one-off SIGILL of a run-vk attempt was a refusal of the stat stamp check: another workspace hard-linked the model file during its hash, which changed its change time (2026-12-17-s-vulkan-loop: 40 of 40 runs equal without a link; 2026-12-17c-s-vulkan-link: 3 of 3 refuse with a link). The 7735HS is not part of these runs.", "live-probe", "kotoba-lang/kusanagi:docs/engine-vulkan.md ; kotoba-lang/kusanagi:bench/results/2026-12-17c-s-vulkan-batched/README.md ; kotoba-lang/kusanagi:bench/results/2026-12-17c-s-vulkan-serve-batched/README.md ; kotoba-lang/kusanagi:bench/results/2026-12-17c-s-vulkan-link/README.md"),
  fact("f-amu-cuda", "Amu CUDA", "cuda-v1 kernel text is emitted by the accelerator pipeline on the hosted nbb route (ADR 0355); no selfhost CUDA emission and no executor.", "repo-history", `${AMU}/docs/adr/0355-gpu-vendor-target-dispatch.md ; 0372`),
  fact("f-amu-wgsl", "Amu WGSL", "ADR 0379: WGSL translated from the verified SPIR-V in Kotoba (tools/spirv_to_wgsl.kotoba). Since kotoba-lang/amu#1948 (ADR step 1) every engine kernel id (mv Q8_0/Q4_K/Q5_K/Q6_K/BF16, emb, rms1, swiglu, dnf, qkr, attd, argmax: 0-13, 18) translates inside the B2 image that builds the SPIR-V (tools/b2/93-engine-dispatch `image wgsl DIR`); in headless Chrome 159 on gad RADV each compiles with no messages and 20 of 20 cases leave an arena bit-identical to the SPIR-V's on Vulkan (scripts/seed/wgsl-engine-gate.mts). The other kernels of tools/gpu_kernels_v2 (h2, subgroup, Float16) are not translated. The translator is not in the full compiler, so it uses no MM-FN-CAP room (f-amu-fn-cap).", "live-probe", "https://github.com/kotoba-lang/amu/pull/1948 ; kotoba-lang/amu:docs/evidence/wgsl-engine-gate-20261217/README.md"),
  fact("f-amu-wasm", "Amu Wasm", "The full product (seed/FULL-MANIFEST) includes browser Wasm/JS ESM; WASI component providers (clock, log, http, storage, llm) are qualified under wasmtime (ADR 0036, 0094, 0269).", "repo-history", `${AMU}/README.md ; ${AMU}/docs/adr/0036-component-model-first-wasi-capabilities.md`),
  fact("f-amu-wasm-float", "Amu Wasm floating point", "Since amu 8f8ccef3a (kotoba-lang/amu#1943, ADR 0413) both wasm32 emitters (seed/81: --target wasm32 and --target wasm32-browser) lower floating-point SIR to Wasm f32/f64 instructions; f64/f32 -> i64 traps outside [-2^63, 2^63) as on aarch64 (JUN-846). scripts/seed/wasm32-float.test.mts gives the native result for every float op over an edge-value grid, 55/55 on aarch64-macos (wasmtime) and on x86_64-linux gad (Node WebAssembly), in Amu's .awai/ci.json job wasm32. Before it both emitters refused float SIR with E7101.", "repo-history", "https://github.com/kotoba-lang/amu/blob/8f8ccef3a/docs/adr/0413-wasm32-lowers-floating-point-sir.md ; https://github.com/kotoba-lang/amu/pull/1943"),
  fact("f-amu-x86-f2i-saturates", "Amu x86_64-linux f64 -> i64", "The x86_64-linux static route (seed/70) saturates f64-to-i64-truncating (NaN gives 0, out-of-range values INT64_MIN / INT64_MAX), while aarch64 and the wasm32 routes trap there (JUN-846) and x86_64-linux traps for f32-to-i64-truncating. The engine's CPU path on x86_64-linux therefore differs from aarch64 and Wasm on out-of-range conversions (observed 2026-12-16 on gad with bin/x86_64-linux/amu at amu 8f8ccef3a).", "repo-history", "https://github.com/kotoba-lang/amu/pull/1943"),
  fact("f-amu-wasm-project", "Amu Wasm several modules", "`--target wasm32-browser` refuses --source-path and mapped source locks with E7107 (the locked project linker is not implemented), and the standalone `--target wasm32` takes one source with scalar functions only (no vectors or strings). The engine is 20+ modules; a build needs one bundled source (as the x86_64-linux B2 build of s-cpu does) or an Amu project linker for wasm32.", "repo-history", "https://github.com/kotoba-lang/amu/blob/658080844/seed/81-wasm32.kotoba"),
  fact("f-amu-wasm-host", "Amu Wasm host interface", "`--target wasm32-wasi` (amu ADR 0414, kotoba-lang/amu#1946, c37bfd2a5) emits the wasm32-browser module with the 10 wasi_snapshot_preview1 imports (fd_write, fd_read, fd_pread, path_open, fd_close, args_sizes_get, args_get, clock_time_get, proc_exit, fd_filestat_get) in place of kotoba:host, and exports memory and _start. A guest may call the runtime's kxrt-w- functions (raw memory, a state page, alloc, argv, read-only open / ranged pread / size / close under the first preopened directory, write, the monotonic clock, exit) and no other runtime function (E7101). scripts/seed/wasm32-wasi.test.mts runs it under wasmtime (aarch64-macos) and node:wasi (x86_64-linux, Amu's .awai/ci.json job wasm32). The module is a preview 1 core module, not a component.", "repo-history", "https://github.com/kotoba-lang/amu/pull/1946 ; https://github.com/kotoba-lang/amu/blob/c37bfd2a5/docs/adr/0414-wasm32-wasi-target.md"),
  fact("f-engine-wasm-wasi", "Engine as a wasm32-wasi module", "kusanagi-cpu-gate.wasm (the CPU backend with engine/plat/wasi, bundled and compiled by Amu --target wasm32-wasi; 140,594 bytes) runs under wasmtime 42.0.1 on gad with one preopened directory and no other host: on the 7 cases of the E4 record its greedy tokens equal the engine oracle and its prompt ids equal llama.cpp's. Scalar, one thread, the whole model in linear memory (about 3.0 GB resident); with 7 cases in parallel the prompt took 4.2-4.7 times and a decode token 3.1-3.5 times as long as the native x86_64-linux build (about 35 s per token). wasmtime answers at most 64 KiB per fd_pread, so the platform reads in a loop.", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-s-wasm-wasi/README.md ; kotoba-lang/kusanagi:engine/plat/wasi/kusanagi/engine/plat.kotoba"),
  fact("f-engine-wasm-browser", "Engine in a browser on WebGPU", "kusanagi-run-wg.wasm (engine/run-wg.kotoba: model/q35vk with the WebGPU route engine/gpu/webgpu and engine/plat/wasi, compiled by Amu --target wasm32-wasi) runs in Chrome headless shell 159 with WebGPU on gad RADV; engine/web/host.js gives WASI in a Worker and WebGPU as the file gpu (fd_read suspends with JSPI), the kernels are Amu's WGSL (f-amu-wgsl). On the E4 record's 7 cases, on the same prompt ids, 6 equal the Metal engine's greedy oracle on every token; on code the 5th pick is the same near-tie as on Vulkan (margin 0.0009) (engine/tools/browser-check.mts). One token per pass; WebGPU's 65535 workgroups per dimension split the head matvec into row spans.", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-s-wasm-browser/README.md ; kotoba-lang/kusanagi:docs/engine-browser.md"),
  fact("f-webview-no-webgpu", "WebView 157 in the gad Cuttlefish VM has no WebGPU adapter", "Android System WebView 157.0.8103.78 in the gad Cuttlefish VM (Android 17, 4 GB, gfxstream over RADV) loads engine/web over loopback (adb reverse) and runs the module's Worker, but navigator.gpu.requestAdapter() answers null on the page and in the Worker, also with WebView's debug command line (--enable-unsafe-webgpu --ignore-gpu-blocklist; Vulkan or the OpenGL ES compatibility adapter); the console says Failed to create WebGPU Context Provider (engine/tools/webview-check.mts). Two runs that read the 2.7 GB model there (the CPU build, and this module up to its digest check) returned no result (not diagnosed; the VM has 4 GB).", "live-probe", "kotoba-lang/kusanagi:bench/results/2026-12-17-s-wasm-browser/README.md"),
  fact("f-amu-fn-cap", "Amu compiler function table", "The full compiler's function table holds MM-FN-CAP 8192 entries (E101 region 6). The tightest build, Amu's source-vectors check (the full compiler plus 8 test functions, static aarch64-linux), had 1 free entry at the time of amu#1946, x86_64-linux 12-15; the wasm32-wasi route was written to add no compiler function. The next feature inside the full compiler (amu-wasm-component) needs a larger MM-FN-CAP or fewer functions first.", "live-probe", "https://github.com/kotoba-lang/amu/pull/1946"),
  fact("f-amu-android", "Amu Android", "ELF64 ET_DYN / PIC / PLT / GOT emitter and verifier for the Android Bionic linker64, then a live multi-module Bionic link (KOTOBA-1045, KOTOBA-1047); not a qualified public target yet.", "repo-history", `${AMU_C("3c429a746")} ; ${AMU_C("07d040a65")}`),
  fact("f-amu-rocm", "Amu ROCm/HIP", "No ROCm or HIP route; AMD GPUs go through SPIR-V/Vulkan or WGSL (ADR 0355 table).", "repo-history", `${AMU}/docs/adr/0355-gpu-vendor-target-dispatch.md`),
];

// ---------------------------------------------------------------- gap assessments

const gap = (requirementId: string, status: GapStatus, factIds: string[], blockingStepIds: string[], note: string, evidenceStatus: EvidenceStatus = "observed"): GapAssessment => ({
  assessmentId: `gap:${requirementId}`,
  requirementId,
  status,
  gapScore: GAP_SCORE[status],
  evidenceStatus,
  factIds,
  blockingStepIds,
  note,
});

export const assessments: GapAssessment[] = [
  gap("r-role-engine", "conflicting", ["f-readme-lead", "f-live-path", "f-engine-serve-v1", "f-engine-cli"], ["s-readme"], "The engine binary now serves /v1 itself and `kusanagi run` starts it with no other process, but the README's Quick start still enrolls a node in front of another model server, and live traffic is served by Splash."),
  gap("r-role-fleet-layer", "conflicting", ["f-fleet-in-repo", "f-cloud-has-gateway", "f-cloud-consumes-murakumo", "f-yamata-live"], ["s-move-router", "s-split-kusanagi"], "The fleet router has left for yamata; the cljk control plane stays in kotoba-lang/murakumo (the network), and the engine leaves for kotoba-lang/kusanagi instead."),
  gap("r-api-openai", "partial", ["f-engine-serve-v1", "f-engine-serve-process"], ["s-embeddings"], "The acceptance holds: a streamed /v1/chat/completions from the engine binary equals the greedy oracle. /v1/embeddings is missing; sampling fields are accepted and not applied; context is 512."),
  gap("r-api-native", "missing", ["f-no-native-api"], ["s-native-api"], "Ollama clients work against the fleet only because the backends are Ollama/llama-server."),
  gap("r-mm-cli", "partial", ["f-engine-cli", "f-engine-cli-ci"], ["s-cli-ci-host"], "Every subcommand exists and pull -> run -> rm passes on the pinned model on a Mac (record checked by CI); CI on gad checks the contract but cannot run the macOS binary, so the CI half of the acceptance waits for s-cli-ci-host."),
  gap("r-mm-config", "met", ["f-model-store", "f-model-store-ci"], [], "`kusanagi create -f` builds a runnable model from a GGUF with a Kotoba S-form model file and `kusanagi show` prints its parameters, system message and license (store-check on a Mac, checked by CI). The model file names the weights by digest; a custom chat template is refused, since kusanagi-serve applies the GGUF's own (show --template prints it)."),
  gap("r-mm-library", "met", ["f-model-store", "f-model-store-ci", "f-engine-oracle-gate"], [], "`kusanagi pull qwen2.5:0.5b` downloads from the digest-pinned library manifest over HTTPS, verifies the SHA-256 and deletes and refuses a tampered blob (store-check on a Mac, checked by CI). qwen2.5:0.5b is pulled, not yet run: kusanagi-serve runs the qwen35 profile only (s-families)."),
  gap("r-mm-gguf", "met", ["f-engine-gguf"], [], "Q8_0 and Q4_K_M GGUF load and match the oracle."),
  gap("r-mm-families", "partial", ["f-engine-families"], ["s-families"], "Two families (Qwen2.5, Qwen3.5); no MoE."),
  gap("r-mm-offload", "missing", ["f-no-offload", "f-engine-metal-only", "f-engine-cpu"], ["s-offload"], "A CPU path exists (s-cpu); nothing splits a model between it and the GPU.", "hypothesis"),
  gap("r-lang-kotoba", "partial", ["f-engine-src"], ["s-kernels-amu"], "Host code is Kotoba; kernels are hand-written MSL text."),
  gap("r-lang-no-ext-runtime", "conflicting", ["f-live-path", "f-splash-dependency", "f-fleet-in-repo", "f-engine-serve-process"], ["s-move-router", "s-retire-external"], "The engine itself has none, and serves /v1 as one Amu-built process, but Murakumo as shipped serves through Node + Splash, and the repo carries Hermes profiles and a Python MLX engine."),
  gap("r-tc-amu-selfhost", "met", ["f-engine-built-by-amu"], [], "Reproducible-digest check across two clean builds is not yet a CI job; listed under s-release."),
  gap("r-tc-kernels-amu", "partial", ["f-engine-src", "f-amu-spirv", "f-amu-metal"], ["amu-msl-kir2", "s-kernels-amu"], "Amu emits SPIR-V for the kernel set; MSL from KIR v2 for the engine's kernels is not there."),
  gap("r-hw-metal", "met", ["f-engine-gguf", "f-amu-metal"], [], "Token-exact on an owned M1 Max."),
  gap("r-hw-vulkan", "met", ["f-engine-vulkan-7735hs", "f-engine-vulkan-gad", "f-7735hs-android", "f-7735hs-live", "f-amu-b2-project", "f-engine-kernel-abi", "f-amu-vulkan-exec"], [], "The engine passes the oracle gate on the 7735HS (Radeon 680M, Awai OS) through Amu route B2, on the command line and on /v1: 6 of 7 cases equal the Metal oracle on every token, code departs at a measured near-tie (0.00088), the same as on gad RADV (f-engine-vulkan-7735hs, f-engine-vulkan-gad). Route B2 loads the Android Vulkan HAL since amu#1949 (f-7735hs-android); the node was not drained (f-7735hs-live)."),
  gap("r-hw-cuda", "missing", ["f-engine-metal-only", "f-amu-cuda"], ["amu-cuda", "s-cuda"], "Blocked by Amu: CUDA text only on the hosted route."),
  gap("r-hw-cpu", "met", ["f-engine-cpu", "f-amu-native-hosts", "f-amu-linux-b2-single", "f-amu-x86-float-cost"], [], "Oracle gate passed CPU-only on aarch64-macos and x86_64-linux; one core, scalar. aarch64-linux stays on Amu's bootstrap route (t-cpu-aarch64-linux)."),
  gap("r-hw-android", "missing", ["f-engine-metal-only", "f-amu-android", "f-7735hs-android"], ["amu-android", "s-android"], "Blocked by Amu: Bionic linking is in progress, not a qualified target. The Vulkan route's static route B2 images run on Awai OS on the 7735HS (f-7735hs-android), but they are not Bionic programs linked through linker64, and the acceptance is inside the Awai OS VM on gad."),
  gap("r-wasm-browser", "partial", ["f-engine-wasm-browser", "f-amu-wgsl", "f-amu-wasm-host", "f-amu-wasm-float"], ["s-families"], "The Amu-built module runs Qwen3.5-4B in a browser page on WebGPU and its tokens equal the oracle on the E4 cases, near-ties apart as on Vulkan (f-engine-wasm-browser). Open: the acceptance names Qwen2.5-0.5B, and the engine runs the qwen35 profile only (s-families)."),
  gap("r-wasm-wasi", "partial", ["f-engine-cpu", "f-amu-wasm", "f-amu-wasm-float", "f-amu-wasm-host", "f-engine-wasm-wasi", "f-amu-fn-cap"], ["amu-wasm-component", "s-wasm-component"], "The engine runs CPU-only under wasmtime and its tokens equal the oracle on all 7 cases (f-engine-wasm-wasi), as a WASI preview 1 core module. Open: the requirement asks for a component; Amu emits no component-model wrapper yet (amu-wasm-component)."),
  gap("r-wasm-webview", "missing", ["f-engine-wasm-browser", "f-webview-no-webgpu"], ["s-webview"], "The browser build runs in headless Chrome; in WebView 157 on the gad Cuttlefish VM the page and its Worker run but WebGPU gives no adapter (f-webview-no-webgpu). Next: a WebView whose GPU gives WebGPU an adapter (an Awai OS device or VM image with a WebGPU-capable GPU path, and the RAM and storage for the 2.7 GB model), then webview-check.mts gate."),
  gap("r-ops-install", "conflicting", ["f-readme-lead", "f-no-release", "f-engine-cli"], ["s-readme", "s-release"], "`kusanagi run` works with no other process once kusanagi and kusanagi-serve are built from source on a Mac, but there is no release to install and install.sh still installs the node CLI that needs a model server on :11434 and fleet enrollment."),
  gap("r-ops-bench", "met", ["f-published-bench"], [], "AWAI-18 holds for every README number."),
  gap("r-ops-policy", "conflicting", ["f-sh-mjs"], ["s-split-kusanagi", "s-retire-external"], "81 .sh/.mjs files in kotoba-lang/murakumo, most in the control plane, which stays there; kotoba-lang/kusanagi must start with none (bench/kernels/*/run.sh go with the hand kernels at E7)."),
  gap("r-pkg-release", "missing", ["f-no-release"], ["s-release"], "No release of any kind."),
  gap("r-pkg-engine-artifact", "missing", ["f-no-release", "f-fleet-in-repo"], ["s-split-kusanagi", "s-release"], "Nothing packages the engine on its own today."),
];

// ---------------------------------------------------------------- execution targets

const tgt = (x: Omit<ExecutionTarget, "status" | "observedAt"> & { status?: EvidenceStatus }): ExecutionTarget => ({
  status: "observed",
  observedAt: T,
  ...x,
});

export const targets: ExecutionTarget[] = [
  tgt({ targetId: "t-metal-macos-arm64", kind: "hw", name: "Apple silicon GPU (Metal)", isa: "aarch64-macos", gpuApi: "Metal", amuSupport: "partial", amuEvidenceRef: "f-amu-metal (ADR 0405 first slice)", engineSupport: "experimental", engineEvidenceRef: "f-engine-serve-v1 (token-exact, served on loopback /v1)", ownedDeviceVerification: "verified", ownedDevice: "MacBook Pro M1 Max 32 GB (bench records 2026-11-15..17)", ollamaSupport: "yes", requirementId: "r-hw-metal" }),
  tgt({ targetId: "t-metal-m4-fleet", kind: "hw", name: "Mac mini M4 fleet nodes (Metal)", isa: "aarch64-macos", gpuApi: "Metal", amuSupport: "partial", amuEvidenceRef: "f-amu-metal", engineSupport: "none", engineEvidenceRef: "f-live-path (nodes run Splash, not the engine)", ownedDeviceVerification: "not-verified", ownedDevice: "8 Mac mini M4 16 GB (dan-lan fleet)", ollamaSupport: "yes", requirementId: "r-hw-metal" }),
  tgt({ targetId: "t-cpu-aarch64-macos", kind: "hw", name: "CPU aarch64 macOS", isa: "aarch64-macos", gpuApi: "none", amuSupport: "shipped", amuEvidenceRef: "f-amu-native-hosts (bin/amu)", engineSupport: "experimental", engineEvidenceRef: "f-engine-cpu (oracle gate and /v1, one core)", ownedDeviceVerification: "verified", ownedDevice: "21mbp (MacBook Pro M1 Max 32 GB), bench record 2026-12-16-s-cpu", ollamaSupport: "yes", requirementId: "r-hw-cpu" }),
  tgt({ targetId: "t-cpu-x86_64-linux", kind: "hw", name: "CPU x86_64 Linux", isa: "x86_64-linux", gpuApi: "none", amuSupport: "shipped", amuEvidenceRef: "f-amu-native-hosts (bin/x86_64-linux/amu, loaderless static ELF64)", engineSupport: "experimental", engineEvidenceRef: "f-engine-cpu (oracle gate and /v1 in a loopback-only namespace, one core)", ownedDeviceVerification: "verified", ownedDevice: "gad (bare-metal KVM, AMD Ryzen AI MAX+ 395, 96 GB), bench record 2026-12-16-s-cpu; 7735HS not run", ollamaSupport: "yes", requirementId: "r-hw-cpu" }),
  tgt({ targetId: "t-cpu-aarch64-linux", kind: "hw", name: "CPU aarch64 Linux", isa: "aarch64-linux", gpuApi: "none", amuSupport: "partial", amuEvidenceRef: "f-amu-aarch64-linux (nbb bootstrap route, ADR 0367)", engineSupport: "none", engineEvidenceRef: "f-engine-metal-only", ownedDeviceVerification: "no-owned-device", ownedDevice: "none inventoried", ollamaSupport: "yes", requirementId: "r-hw-cpu" }),
  tgt({ targetId: "t-vulkan-linux", kind: "hw", name: "Vulkan on Linux (AMD RADV / Intel ANV)", isa: "x86_64-linux", gpuApi: "Vulkan / SPIR-V", amuSupport: "partial", amuEvidenceRef: "f-amu-spirv (kernels) + f-amu-vulkan-exec (route B2 executor) + f-amu-b2-project (multi-module programs) + f-engine-kernel-abi (the engine ABI modules)", engineSupport: "experimental", engineEvidenceRef: "f-engine-vulkan-gad", ownedDeviceVerification: "verified", ownedDevice: "gad (RADV GFX1151: the engine's Qwen3.5 decode equals the Metal oracle on 6 of 7 cases, the 7th departs at a 0.0009 near-tie, 2026-12-16; kusanagi-serve-vk serves /v1 with the same result, 2026-12-17); AMD 7735HS (Radeon 680M on Awai OS, through the Android HAL): the same result on the command line and on /v1, 2026-12-17 (f-engine-vulkan-7735hs)", ollamaSupport: "yes", requirementId: "r-hw-vulkan" }),
  tgt({ targetId: "t-cuda", kind: "hw", name: "NVIDIA CUDA", isa: "x86_64-linux", gpuApi: "CUDA", amuSupport: "proposed", amuEvidenceRef: "f-amu-cuda (hosted nbb text emitter only)", engineSupport: "none", engineEvidenceRef: "f-engine-metal-only", ownedDeviceVerification: "no-owned-device", ownedDevice: "none owned (rented Modal / RunPod only)", ollamaSupport: "yes", requirementId: "r-hw-cuda" }),
  tgt({ targetId: "t-rocm", kind: "hw", name: "AMD ROCm / HIP", isa: "x86_64-linux", gpuApi: "ROCm", amuSupport: "none", amuEvidenceRef: "f-amu-rocm (AMD goes through Vulkan/WGSL)", engineSupport: "none", engineEvidenceRef: "f-engine-metal-only", ownedDeviceVerification: "no-owned-device", ownedDevice: "n/a (covered by Vulkan row)", ollamaSupport: "yes", requirementId: "r-hw-vulkan" }),
  tgt({ targetId: "t-android-awai", kind: "hw", name: "Awai OS (Android 17 Cuttlefish, Bionic)", isa: "x86_64-android / aarch64-android", gpuApi: "Vulkan (virtio-gpu)", amuSupport: "partial", amuEvidenceRef: "f-amu-android (ET_DYN/PLT/GOT for linker64, in progress)", engineSupport: "none", engineEvidenceRef: "f-engine-metal-only", ownedDeviceVerification: "not-verified", ownedDevice: "Awai OS VM on gad", ollamaSupport: "no", requirementId: "r-hw-android" }),
  tgt({ targetId: "t-wasm-browser", kind: "wasm", name: "Browser wasm32 + WebGPU", isa: "wasm32", gpuApi: "WebGPU / WGSL", amuSupport: "partial", amuEvidenceRef: "f-amu-wasm-host (--target wasm32-wasi) + f-amu-wgsl (the engine's kernel ids)", engineSupport: "experimental", engineEvidenceRef: "f-engine-wasm-browser (oracle gate in headless Chrome, near-ties apart)", ownedDeviceVerification: "verified", ownedDevice: "gad, Chrome headless shell 159 on RADV, bench record 2026-12-17-s-wasm-browser", ollamaSupport: "no", requirementId: "r-wasm-browser" }),
  tgt({ targetId: "t-wasm-wasi", kind: "wasm", name: "WASI component (wasmtime, CPU)", isa: "wasm32-wasi", gpuApi: "none", amuSupport: "partial", amuEvidenceRef: "f-amu-wasm-host (--target wasm32-wasi, preview 1 core module; no component)", engineSupport: "experimental", engineEvidenceRef: "f-engine-wasm-wasi (oracle gate under wasmtime, one core)", ownedDeviceVerification: "verified", ownedDevice: "gad wasmtime 42.0.1, bench record 2026-12-17-s-wasm-wasi", ollamaSupport: "no", requirementId: "r-wasm-wasi" }),
  tgt({ targetId: "t-wasm-webview", kind: "wasm", name: "Awai OS WebView 157", isa: "wasm32", gpuApi: "WebGPU / WGSL", amuSupport: "partial", amuEvidenceRef: "f-amu-wasm-host + f-amu-wgsl", engineSupport: "none", engineEvidenceRef: "f-webview-no-webgpu (no WebGPU adapter in the gad Cuttlefish WebView)", ownedDeviceVerification: "not-verified", ownedDevice: "Awai OS VM on gad (Cuttlefish, WebView 157.0.8103.78)", ollamaSupport: "no", requirementId: "r-wasm-webview" }),
];

// ---------------------------------------------------------------- components

const MKP = "kotoba-lang/murakumo";
const KUS = "kotoba-lang/kusanagi";
const YAM = "network-awai/app-itonami-yamata";

export const components: Component[] = [
  // kusanagi: the engine
  { componentId: "c-kotoba-engine", productId: "kusanagi", name: "Kotoba Metal engine", repoPath: `${KUS}:engine/ (was ${MKP}:engine/)`, languageRuntime: "Kotoba (Amu selfhost)", disposition: "move", destination: `${KUS}:engine/ (moved with history, f-split-moved)`, reason: "It is the engine the positioning is about; kusanagi is its name now.", migrationStepId: "s-split-kusanagi" },
  { componentId: "c-bench", productId: "kusanagi", name: "Engine benchmarks, published records and oracle", repoPath: `${KUS}:bench/ (results/, published/, oracle/, summarize.py, poster.py; was ${MKP}:bench/)`, languageRuntime: "records + Python tools", disposition: "move", destination: `${KUS}:bench/ (moved with history, f-split-moved)`, reason: "Every number is a measurement of the engine (AWAI-18 records); the README poster is drawn from them.", migrationStepId: "s-split-kusanagi" },
  { componentId: "c-hand-msl", productId: "kusanagi", name: "Hand-written MSL kernels", repoPath: `${KUS}:bench/kernels/ (was ${MKP}:bench/kernels/)`, languageRuntime: "MSL text + .sh gates", disposition: "retire", destination: `moved to ${KUS}:bench/kernels/ with bench/ (31 .sh/.mjs frozen); replaced by Amu KIR v2 emission (E7)`, reason: "The engine path must be Kotoba-only; until E7 the engine build still reads them, so they move with the engine.", migrationStepId: "s-kernels-amu" },
  { componentId: "c-engine-docs", productId: "kusanagi", name: "Engine docs", repoPath: `${KUS}:docs/{engine-plan,engine-profiles,engine-serve,inference-roadmap,benchmarks,media-generation-roadmap}.md, docs/assets/header-{light,dark}.svg (was ${MKP}:docs/)`, languageRuntime: "Markdown + SVG", disposition: "move", destination: `${KUS}:docs/ (same paths, moved with history)`, reason: "They plan and measure the engine; paths are kept so links resolve after one repo swap.", migrationStepId: "s-split-kusanagi" },
  { componentId: "c-osdk-ontologies", productId: "kusanagi", name: "Engine comparison and positioning ontologies (with this split)", repoPath: `${KUS}:osdk/ + docs/{positioning-gap,engine-comparison}.{md,json} (was ${MKP}:osdk/)`, languageRuntime: "TypeScript (@osdk/maker) + Kotoba OaC", disposition: "move", destination: `${KUS}:osdk/ (moved with history; generated here, CI job awai-vm/osdk)`, reason: "They describe the engine and its gap; murakumo keeps a pointer to the split tables.", migrationStepId: "s-split-kusanagi" },
  { componentId: "c-macos-client", productId: "kusanagi", name: "macOS menu-bar client and MLX engine", repoPath: `${MKP}:macos-client/`, languageRuntime: "Swift + .mjs + Python (mlx-engine.py)", disposition: "retire", destination: "none (the kusanagi CLI replaces it); stays in kotoba-lang/murakumo until retired", reason: "Python/MLX is an external runtime; .mjs violates repository policy; not moved into kusanagi so the new repo starts clean.", migrationStepId: "s-retire-external" },
  // murakumo: the network
  { componentId: "c-cljk-control-plane", productId: "murakumo", name: "cljk control plane and node CLI", repoPath: `${MKP}:src/murakumo/ (+ test/)`, languageRuntime: "cljk (kbb)", disposition: "keep", destination: `${MKP} (murakumo's node CLI and network library)`, reason: "Decision d-control-plane-home: cloud-murakumo consumes it as a library by :local/root and install.sh ships it from this repo, so it stays; separation from the engine comes from the engine leaving.", migrationStepId: "s-move-control-plane" },
  { componentId: "c-decision-oracles", productId: "murakumo", name: "Kotoba decision-core oracles", repoPath: `${MKP}:kotoba/*_core.kotoba`, languageRuntime: "Kotoba", disposition: "keep", destination: `${MKP} (with the control plane they check)`, reason: "They are oracles for fleet decisions, not for the engine.", migrationStepId: "s-move-control-plane" },
  { componentId: "c-infer-edn", productId: "murakumo", name: "infer.edn distributed registry", repoPath: `${MKP}:infer.edn`, languageRuntime: "EDN", disposition: "keep", destination: `${MKP}; kusanagi gets its own Kotoba model file (s-model-store)`, reason: "Shard plans are fleet data.", migrationStepId: "s-move-control-plane" },
  { componentId: "c-adrs", productId: "murakumo", name: "ADRs", repoPath: `${MKP}:docs/adr/ (297 files)`, languageRuntime: "Markdown", disposition: "keep", destination: `${MKP}:docs/adr/, keyed repo:path, never renumbered; kusanagi starts ${KUS}:docs/adr/`, reason: "Every ADR there records a control-plane, fleet or economy decision (decision d-adr-keys).", migrationStepId: "s-move-control-plane" },
  { componentId: "c-network-docs", productId: "murakumo", name: "Fleet and network docs", repoPath: `${MKP}:docs/ (fleet-*, node-*, cell-*, lease-*, capacity-plan, ...)`, languageRuntime: "Markdown", disposition: "keep", destination: MKP, reason: "They describe the network, its nodes and its jobs.", migrationStepId: "s-move-control-plane" },
  { componentId: "c-economy-devnet", productId: "murakumo", name: "Economy devnet and witness canary slashing", repoPath: `${MKP}:tools/economy-devnet/`, languageRuntime: "TypeScript .mts on Node", disposition: "keep", destination: MKP, reason: "Network economy (AWAI-4481); not on the engine path.", migrationStepId: "s-move-control-plane" },
  { componentId: "c-gpu-ops-tools", productId: "murakumo", name: "Cloud GPU and fleet ops tools", repoPath: `${MKP}:tools/{modal-*,runpod-serverless-bench,hyperstack-bench,hwmetrics-report,infer-prewarm,qa,claude-murakumo}/`, languageRuntime: "mixed", disposition: "keep", destination: MKP, reason: "Rented-GPU and fleet operations; not engine code. Revisit one by one under r-ops-policy.", migrationStepId: "s-retire-external" },
  { componentId: "c-hermes", productId: "murakumo", name: "Hermes bot profiles", repoPath: `${MKP}:hermes/`, languageRuntime: "Hermes profiles", disposition: "retire", destination: "none", reason: "Owner decision: never depend on, fork or track Hermes (KOTOBA-262).", migrationStepId: "s-retire-external" },
  { componentId: "c-cloud-murakumo-packages", productId: "murakumo", name: "cloud-murakumo packages (api, installer, site)", repoPath: "network-awai/cloud-murakumo:packages/", languageRuntime: "JS/TS/cljk", disposition: "keep", destination: "network-awai/cloud-murakumo", reason: "murakumo.cloud and the public api.murakumo.cloud /v1 front door.", migrationStepId: "s-move-router" },
  { componentId: "c-cloud-fleet-ontology", productId: "murakumo", name: "Fleet ontology (MurakumoFleetNode)", repoPath: "network-awai/cloud-murakumo:osdk/ontology.mts", languageRuntime: "TypeScript (@osdk/maker)", disposition: "keep", destination: "network-awai/cloud-murakumo (canonical)", reason: "Fleet node identity is canonical there; app-murakumo binds to it by nodeId.", migrationStepId: "s-move-router" },
  { componentId: "c-cloud-api", productId: "murakumo", name: "cloud-murakumo-api Worker", repoPath: "network-awai/cloud-murakumo-api:/", languageRuntime: "ClojureScript -> JS Worker", disposition: "keep", destination: "network-awai/cloud-murakumo-api", reason: "Public API layer; stays where it is.", migrationStepId: "s-move-router" },
  { componentId: "c-app-osdk", productId: "murakumo", name: "app-murakumo cluster-ops ontology", repoPath: "network-awai/app-murakumo:osdk/", languageRuntime: "TypeScript (@osdk/maker) + Kotoba OaC", disposition: "keep", destination: "network-awai/app-murakumo", reason: "Fleet operations ontology of the network.", migrationStepId: "s-move-router" },
  { componentId: "c-readme", productId: "murakumo", name: "README positioning", repoPath: `${MKP}:README.md`, languageRuntime: "Markdown", disposition: "keep", destination: `${MKP} (rewritten network-first, pointing at kusanagi); ${KUS}:README.md is engine-first`, reason: "murakumo stays the network's name; the engine README moves to kusanagi.", migrationStepId: "s-readme" },
  // yamata: the router
  { componentId: "c-orca-gateway", productId: "yamata", name: "Orca gateway murakumo-qwen4-mcp", repoPath: "network-awai/app-itonami-yamata:orca-gateway/ (was network-awai/cloud-murakumo:packages/api/tools/orca-local-gateway/, cloud-murakumo#375, #378)", languageRuntime: "TypeScript .mts on Node 24", disposition: "move", destination: "network-awai/app-itonami-yamata (client adapter of the router)", reason: "Its primary path is the router's private origin contract (ssh forward to :18230, origin token by path, /health); api.murakumo.cloud is only its failover URL, so it changes with the router. Moved with unchanged bytes; the live :18236 gateway was not restarted and install.mts verify matches 5/5.", migrationStepId: "s-move-router" },
  { componentId: "c-llamacpp-ollama-backends", productId: "yamata", name: "llama-server / Ollama backend profiles", repoPath: "network-awai/app-itonami-yamata:node-7735hs.mts (was kotoba-lang/murakumo:tools/fleet-router/node-7735hs.mts)", languageRuntime: "TypeScript", disposition: "move", destination: "network-awai/app-itonami-yamata", reason: "Backends of the fleet, not of the engine.", migrationStepId: "s-move-router" },
  { componentId: "c-splash", productId: "yamata", name: "Splash dependency", repoPath: "dan-lan fleet nodes: /opt/homebrew/Cellar/splash", languageRuntime: "third-party engine (Apache-2.0)", disposition: "move", destination: "network-awai/app-itonami-yamata backend list (an external backend by role, outside the engine)", reason: "A third-party engine cannot be on kusanagi's engine path (KOTOBA-262); the fleet may keep it as a backend until kusanagi is benchmarked on M4.", migrationStepId: "s-move-router" },
  { componentId: "c-dan-supervisor", productId: "yamata", name: "dan-lan fleet supervisor and deployed-file manifest", repoPath: "network-awai/app-itonami-yamata:dan-fleet-supervisor.mts, deployed.mts (was kotoba-lang/murakumo:tools/fleet-router/, #727)", languageRuntime: "TypeScript .mts on Node", disposition: "move", destination: "network-awai/app-itonami-yamata (with the router)", reason: "It imports router-service.mts, so it moved with the router; dan-lan was redeployed from yamata main and deployed.mts verify matches 7/7. CI runs on the Awai VM plane (awai-vm/yamata), so no billing-blocked job is involved.", migrationStepId: "s-move-router" },
  { componentId: "c-ts-router", productId: "yamata", name: "TypeScript fleet router (yamata)", repoPath: "network-awai/app-itonami-yamata:/ (was kotoba-lang/murakumo:tools/fleet-router/)", languageRuntime: "TypeScript .mts on Node", disposition: "move", destination: "network-awai/app-itonami-yamata (Itonami app, owner decision 2026-12-16)", reason: "Fleet routing is a layer above the engine; it serves live traffic, so it moved rather than retired. yamata is engine-neutral and knows backends by role.", migrationStepId: "s-move-router" },
];

// ---------------------------------------------------------------- migration steps

let ord = 0;
const step = (stepId: string, title: string, repo: string, dependsOn: string[], effortDays: number, acceptance: string, status: MigrationStep["status"] = "not-started", requiresOwner = false): MigrationStep => ({
  stepId,
  ordinal: ++ord,
  title,
  repo,
  dependsOn,
  effortDays,
  effortStatus: "hypothesis",
  status,
  requiresOwner,
  acceptance,
});

export const steps: MigrationStep[] = [
  step("s-record", "Record the target positioning, the fleet placement and this gap as an ontology", "kotoba-lang/murakumo", [], 1, "docs/positioning-gap.md and .json are generated by CI from osdk/positioning-gap.", "done"),
  step("s-split-kusanagi", "Create kotoba-lang/kusanagi and move engine/, bench/, engine docs and these ontologies there with history", "kotoba-lang/kusanagi", ["s-record"], 1, "kotoba-lang/kusanagi holds engine/ and bench/ with their git history; kotoba-lang/murakumo keeps only pointers to them (repo plan rp-*).", "done"),
  step("amu-msl-kir2", "Amu emits MSL from KIR v2 for the engine's kernel set", "kotoba-lang/amu", [], 8, "bin/amu writes each engine kernel as MSL; output equals the hand kernel's on the oracle prompt."),
  step("amu-vulkan-exec", "Amu route B: an Amu-built program reaches Vulkan on Linux (ADR 0375)", "kotoba-lang/amu", [], 20, "An Amu-built x86_64-linux program runs a KIR v2 SPIR-V module on RADV with the byte-identical result recorded in ADR 0374.", "done"),
  step("amu-vulkan-profile", "Amu: an x86_64-linux --format b2 runtime profile whose boot functions (dlopen, dlsym, C calls, memory) are the Kotoba loader of tools/b2, for a multi-namespace program", "kotoba-lang/amu", ["amu-vulkan-exec"], 8, "A program built like the engine (--source-path, a boot function) reaches vkCreateInstance on gad through the profile, with no ld.so or glibc mapped.", "done"),
  step("amu-spirv-engine-abi", "Amu: KIR v2 SPIR-V for the engine's kernel set with its ABI (W bytes, A floats, P sixteen uints)", "kotoba-lang/amu", ["amu-vulkan-exec"], 12, "Every kernel id the Qwen3.5 decode plan uses has a KIR v2 module that passes spirv-val and the Kotoba checker and matches an f64 reference on gad RADV through route B2.", "done"),
  step("amu-wgsl", "Amu SPIR-V -> WGSL translator covers the engine's kernels (ADR 0379)", "kotoba-lang/amu", [], 12, "Every engine kernel translates and runs on WebGPU with the SPIR-V result (kotoba-lang/amu#1948: 15 kernel ids, 20 of 20 gate cases bit-identical in headless Chrome).", "done"),
  step("amu-wasm-float", "Amu wasm32 emitters lower floating-point SIR to Wasm f32/f64 instructions", "kotoba-lang/amu", [], 3, "f32 and f64 programs compiled with --target wasm32 and --target wasm32-browser give the same results under wasmtime as the native build (f-amu-wasm-float closed).", "done"),
  step("amu-wasm-wasi", "Amu wasm32-wasi target: WASI imports and a platform route for the engine's boot function", "kotoba-lang/amu", ["amu-wasm-float"], 6, "An Amu-built wasm32-wasi module reads argv, a preopened file by range and writes stdout under wasmtime with no host other than wasmtime (f-amu-wasm-host closed).", "done"),
  step("amu-android", "Amu qualifies an Android Bionic program target", "kotoba-lang/amu", [], 10, "An Amu-built program runs inside the Awai OS VM through linker64 under the native CDCI gate."),
  step("amu-cuda", "Amu selfhost CUDA route (PTX emission + executor)", "kotoba-lang/amu", ["amu-vulkan-exec"], 25, "An Amu-built program runs a KIR v2 kernel on an NVIDIA GPU."),
  step("s-serve-v1", "E4: tokenizer, chat template and streaming /v1 served by the engine binary (started in kotoba-lang/murakumo engine/, item 1182)", "kotoba-lang/kusanagi", ["s-record"], 10, "r-api-openai acceptance on Metal.", "done"),
  step("s-embeddings", "/v1/embeddings on the engine server", "kotoba-lang/kusanagi", ["s-serve-v1"], 3, "r-api-openai fully met: /v1/embeddings answers from the engine binary and equals llama.cpp's embedding for the same GGUF within a recorded tolerance."),
  step("s-native-api", "Ollama-style /api/* on the engine server", "kotoba-lang/kusanagi", ["s-serve-v1"], 4, "r-api-native acceptance."),
  step("s-cli", "Engine CLI in Kotoba: serve, run, pull, list, ps, rm, show, stop", "kotoba-lang/kusanagi", ["s-serve-v1"], 5, "Every subcommand in the Amu-built CLI; pull -> run -> rm passes on a Mac (engine/tools/cli-check.mts) and CI checks the contract and that record.", "done"),
  step("s-model-store", "Model store, digest-pinned library manifest and Kotoba model file", "kotoba-lang/kusanagi", ["s-cli"], 6, "r-mm-library and r-mm-config met: engine/library.kotoba with license-verified pinned entries (recorded as LibraryModel), kusanagi pull qwen2.5:0.5b with a tampered blob refused, kusanagi create -f with a Kotoba model file and show printing its parameters (engine/tools/store-check.mts on a Mac; CI checks the contract and that record).", "done"),
  step("s-move-router", "Move the TS fleet router, Orca gateway and supervisor out of the engine repo (to the Itonami app yamata)", "network-awai/app-itonami-yamata", ["s-record"], 4, "Live traffic answers from the yamata build (sha256 equal to yamata main); tools/fleet-router is gone from this repo.", "done"),
  step("s-move-control-plane", "Decide the control plane's home: it stays in kotoba-lang/murakumo as murakumo's node CLI and network library (decision d-control-plane-home)", "kotoba-lang/murakumo", ["s-record"], 0, "The decision and its evidence are recorded in this ontology; no cljk control-plane code moves.", "done"),
  step("s-retire-external", "Retire macos-client (Python/MLX, .mjs), Hermes profiles and remaining .sh/.mjs", "kotoba-lang/murakumo", ["s-split-kusanagi"], 2, "r-ops-policy acceptance in kotoba-lang/kusanagi; macos-client and Hermes profiles gone from kotoba-lang/murakumo."),
  step("s-kernels-amu", "E7: the engine loads Amu-emitted kernels only", "kotoba-lang/kusanagi", ["s-serve-v1", "amu-msl-kir2"], 10, "r-tc-kernels-amu acceptance; bench/kernels/ unused."),
  step("s-cpu", "CPU backend (aarch64, x86_64) in Kotoba", "kotoba-lang/kusanagi", ["s-serve-v1"], 12, "r-hw-cpu acceptance.", "done"),
  step("s-cli-ci-host", "Run kusanagi pull -> run -> rm on the gad CI host (a Linux CLI build: HTTPS without CFNetwork, the CPU engine)", "kotoba-lang/kusanagi", ["s-cli", "s-cpu"], 4, "r-mm-cli fully met: the awai-vm engine job on gad runs pull -> run -> rm on a small model with the Amu-built x86_64-linux kusanagi."),
  step("amu-b2-modules", "Amu x86_64-linux takes several modules in --format b2 (with f32/f64)", "kotoba-lang/amu", [], 3, "bin/x86_64-linux/amu builds the engine's CPU entries from --source-path roots, so engine/tools/bundle.mts can go."),
  step("s-cpu-fast", "CPU backend speed: threads and SIMD once Amu has them", "kotoba-lang/kusanagi", ["s-cpu"], 8, "A recorded decode speed on gad and 21mbp at least 4x the s-cpu record, with the oracle gate still passing."),
  step("s-families", "More families: Llama, Gemma, Mistral and one MoE", "kotoba-lang/kusanagi", ["s-kernels-amu"], 15, "r-mm-families acceptance."),
  step("s-vulkan", "Vulkan backend on 7735HS / gad", "kotoba-lang/kusanagi", ["amu-vulkan-exec", "amu-vulkan-profile", "amu-spirv-engine-abi", "s-kernels-amu"], 10, "r-hw-vulkan acceptance.", "done"),
  step("s-offload", "Automatic GPU/CPU offload with a ps split report", "kotoba-lang/kusanagi", ["s-cpu", "s-vulkan"], 6, "r-mm-offload acceptance."),
  step("s-android", "Engine on Awai OS (CPU first)", "kotoba-lang/kusanagi", ["amu-android", "s-cpu"], 6, "r-hw-android acceptance on gad."),
  step("s-cuda", "CUDA backend", "kotoba-lang/kusanagi", ["amu-cuda", "s-kernels-amu"], 10, "r-hw-cuda acceptance."),
  step("s-wasm-wasi", "WASI build (CPU): the engine as a wasm32-wasi module", "kotoba-lang/kusanagi", ["s-cpu", "amu-wasm-float", "amu-wasm-wasi"], 5, "wasmtime runs the Amu-built module on the E4 cases and its tokens equal the oracle (bench record 2026-12-17-s-wasm-wasi).", "done"),
  step("amu-wasm-component", "Amu wraps a wasm32-wasi module as a WASI component", "kotoba-lang/amu", ["amu-wasm-wasi"], 5, "An Amu-emitted component (preview 1 imports adapted to WASI 0.2 interfaces, in Kotoba) runs under wasmtime with the core module's output; needs room in MM-FN-CAP (f-amu-fn-cap)."),
  step("s-wasm-component", "WASI component build (CPU)", "kotoba-lang/kusanagi", ["s-wasm-wasi", "amu-wasm-component"], 2, "r-wasm-wasi acceptance."),
  step("s-wasm-browser", "Browser build: wasm32 + WebGPU", "kotoba-lang/kusanagi", ["amu-wasm-float", "amu-wasm-wasi", "amu-wgsl", "amu-spirv-engine-abi", "s-vulkan"], 10, "A page runs the Amu-built module on WebGPU on the E4 cases and its tokens equal the oracle, near-ties apart as on Vulkan (bench record 2026-12-17-s-wasm-browser); Qwen2.5-0.5B waits for s-families.", "done"),
  step("s-webview", "Verify the browser build in Awai OS WebView 157", "kotoba-lang/kusanagi", ["s-wasm-browser"], 3, "r-wasm-webview acceptance: engine/tools/webview-check.mts gate on an Awai OS WebView with a WebGPU adapter (the gad Cuttlefish WebView has none: f-webview-no-webgpu).", "in-progress"),
  step("s-readme", "Rewrite the kusanagi README engine-first (Quick start: install, kusanagi run)", "kotoba-lang/kusanagi", ["s-cli", "s-model-store", "s-split-kusanagi"], 1, "r-role-engine acceptance."),
  step("s-release", "Signed releases per target with a reproducible-digest CI job", "kotoba-lang/kusanagi", ["s-readme", "s-retire-external", "s-vulkan", "s-android", "s-wasm-browser"], 3, "r-pkg-release, r-pkg-engine-artifact and r-ops-install acceptance."),
];

// ---------------------------------------------------------------- product split (item 1185)

export const products: Product[] = [
  {
    productId: "kusanagi",
    name: "kusanagi — the inference engine",
    namesake: "草薙剣 (Kusanagi no Tsurugi)",
    namingOrigin: "The same sword as 天叢雲剣 under the name it took when it cut the grass: the blade itself, the thing that does the work. The engine is the part that runs the model.",
    role: "Ollama-like single-node inference engine: Kotoba compiled by Amu selfhost; CLI pull / run / serve, /v1 and /api, a model store; every Amu hardware target plus Amu-emitted Wasm.",
    repos: [KUS],
    surfaces: ["kusanagi CLI and local server (loopback)", "signed per-target releases (s-release)"],
    ownerDirectiveRef: SPLIT_DIRECTIVE,
    decidedAt: T,
    status: "accepted",
  },
  {
    productId: "murakumo",
    name: "murakumo — the network",
    namesake: "天叢雲剣 (Ame-no-Murakumo no Tsurugi)",
    namingOrigin: "The sword's first name, 'heavenly gathering clouds', found in the serpent's tail: the cloud the blade came out of. The network is the cloud of nodes the engine runs in.",
    role: "The network: murakumo.cloud, the public api.murakumo.cloud /v1, the fleet control plane, the node CLI and enrollment, the economy, and the fleet ontology (canonical MurakumoFleetNode).",
    repos: [MKP, "network-awai/cloud-murakumo", "network-awai/cloud-murakumo-api", "network-awai/app-murakumo"],
    surfaces: ["murakumo.cloud", "api.murakumo.cloud /v1", "murakumo node CLI"],
    ownerDirectiveRef: SPLIT_DIRECTIVE,
    decidedAt: T,
    status: "accepted",
  },
  {
    productId: "yamata",
    name: "yamata — the router",
    namesake: "八岐大蛇 (Yamata no Orochi)",
    namingOrigin: "The eight-headed, eight-tailed serpent in whose tail the sword was found: one body, many heads. The router is one front with many backends.",
    role: "The fleet router: request routing across backends (kusanagi, Splash, llama-server, Ollama), the dan-lan supervisor, the Kekkai admission gate and prefix-cache tiers, and the Orca gateway that fronts it on :18236.",
    repos: [YAM],
    surfaces: ["dan-lan router (private origin of api.murakumo.cloud)"],
    ownerDirectiveRef: `${SPLIT_DIRECTIVE}; repository created by item 1183`,
    decidedAt: T,
    status: "accepted",
  },
];

const KUS_URL = "https://github.com/kotoba-lang/kusanagi";

export const repoDecisions: RepoDecision[] = [
  {
    decisionId: "d-new-repo",
    subject: "Where the engine goes",
    chosen: "Create kotoba-lang/kusanagi and move engine/, bench/, the engine docs and osdk/ there with history (git filter-repo); kotoba-lang/murakumo stays as is under its name.",
    alternatives: [
      "Rename kotoba-lang/murakumo to kotoba-lang/kusanagi (GitHub redirects old URLs, but murakumo stays the network's name: the network code would sit under the engine's name, and the redirect breaks as soon as a repository named murakumo exists again)",
      "Keep the engine in kotoba-lang/murakumo under a kusanagi/ directory (no clean repo policy, release or CI of its own)",
    ],
    evidence: ["f-cloud-consumes-murakumo", "f-engine-small", "f-fleet-in-repo"],
    reason: "The engine is the small part (11 sources) and the network is the large, live part that other repositories pin by name; moving the small part keeps every murakumo link, pin and install path working.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-control-plane-home",
    subject: "Where the cljk control plane, node CLI, oracles and infer.edn go",
    chosen: "They stay in kotoba-lang/murakumo, which becomes murakumo's node CLI and network library.",
    alternatives: ["Move them to network-awai/cloud-murakumo (the #726 proposal, s-move-control-plane as first written)"],
    evidence: ["f-cloud-consumes-murakumo", "f-fleet-in-repo", "f-engine-small"],
    reason: "cloud-murakumo consumes this code as a library (:local/root in deps.edn and packages/api/deps.edn, overridden by its :mirror alias) and install.sh ships the node CLI from this repo; moving it would fold a library into its consumer and re-point every pin, for no gain once the engine has left.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-router-home",
    subject: "Where the fleet router goes",
    chosen: "network-awai/app-itonami-yamata, done by item 1183 (dispatch ctx_7b1d69ae2bec); this split does not touch tools/fleet-router.",
    alternatives: ["network-awai/cloud-murakumo (the #726 proposal)"],
    evidence: ["owner decision 2026-12-16 (item 1185): yamata = the router"],
    reason: "The router is its own product (yamata).",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-license",
    subject: "kotoba-lang/kusanagi license",
    chosen: "Apache-2.0, the same LICENSE text as kotoba-lang/murakumo.",
    alternatives: ["any other license (requiresOwner: true under owner-gates rule 14)"],
    evidence: ["kotoba-lang/murakumo:LICENSE (Apache-2.0)", "gh repo list kotoba-lang: 31 of 42 public repositories Apache-2.0 (2026-12-16)"],
    reason: "Owner-gate rule: an owned app takes the license of the public apps in its org.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-adr-keys",
    subject: "ADRs across the split",
    chosen: "ADRs stay at kotoba-lang/murakumo:docs/adr/ keyed repo:path and are never renumbered; kusanagi starts kotoba-lang/kusanagi:docs/adr/ and numbers its own.",
    alternatives: ["Move engine-related ADRs to kusanagi"],
    evidence: ["kotoba-lang/murakumo:docs/adr/ (297 files; the infer-engine ADRs are about the control plane's distributed-inference engine, not the Kotoba engine)"],
    reason: "Owner-gate rule: ADRs are keyed by repo:path and never renumbered; none of the existing ones is about the Kotoba engine.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-legacy-sh",
    subject: "The 31 .sh gate drivers under bench/kernels that move with the engine",
    chosen: "They move with history (the engine build still runs through them until E7), frozen: kusanagi CI fails on any .sh or .mjs outside the frozen list in scripts/ci/policy.mts, and the list may only shrink; each one is replaced by a .mts driver or retired with the hand kernels at s-kernels-amu.",
    alternatives: ["Drop them from the move (breaks the engine's only build and gate path)", "Port all 41 to .mts before the move (blocks the split on unrelated work)"],
    evidence: ["import dry run of kotoba-lang/murakumo@704ed798 into kusanagi: 31 .sh/.mjs files, all under bench/kernels (kotoba-lang/kusanagi#1); the import of d621dcf4 froze the same 31 (f-split-moved)", "f-engine-src"],
    reason: "Zero new .sh/.mjs is enforced from the first commit; the legacy set is visible, counted and only allowed to go down (r-ops-policy).",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-network-names",
    subject: "Which murakumo names stay after the engine took the name kusanagi",
    chosen: "Names that mean the murakumo network stay murakumo: x-murakumo-* headers of the gateway and fleet (x-murakumo-node, -job-id, -tier, -hardware-class, -sub, -owner-payout, -kekkai-gate, -input-tokens, -ttft-budget-ms, -cold-wait-ms, -caller-stream, -route-head, -affinity, -head, -required-context, -queue-ms), MURAKUMO_* fleet and node envs, com.murakumo.* and cloud.murakumo.{bootstrap,route,node} LaunchAgents, murakumo.cloud hosts, the murakumo.engine-comparison.probe.v1 and murakumo.kernel-bench.q8_0-matvec.v1 schemas of recorded raw data, and every record written before the split. Router-only names in yamata move to yamata names later (rp-router-names).",
    alternatives: ["Rename every murakumo string (would rename the network and break live headers, envs and LaunchAgents)", "Rename the router names now (the router is live on dan-lan; its owner moves them with a dual-name window)"],
    evidence: ["f-engine-renamed", "git grep of network-awai/app-itonami-yamata and kotoba-lang/murakumo main, 2026-12-16"],
    reason: "Owner naming 2026-12-16: kusanagi = engine, murakumo = network, yamata = router. Only the engine's own identifiers were the engine's.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
  {
    decisionId: "d-ci",
    subject: "CI of kotoba-lang/kusanagi",
    chosen: "Awai-side CI: .awai/ci.json in kusanagi and one line in network-awai/awai-os awai-repo-ci-watch.json (statuses awai-vm/<job>).",
    alternatives: ["GitHub Actions (not the fix: Actions billing)"],
    evidence: ["network-awai/awai-os:android/desktop/pc-ab-device/osdk/awai-repo-ci-watch.mts (owned orgs include kotoba-lang)"],
    reason: "Owner direction for this task; the watch list is repository-agnostic.",
    evidenceStatus: "observed",
    status: "accepted",
    decidedAt: T,
  },
];

let pord = 0;
const plan = (planStepId: string, title: string, repo: string, action: RepoPlanStep["action"], dependsOn: string[], reversibility: RepoPlanStep["reversibility"], rollback: string, gate: string, status: RepoPlanStep["status"], evidenceRef: string, requiresOwner = false): RepoPlanStep => ({
  planStepId,
  ordinal: ++pord,
  title,
  repo,
  action,
  dependsOn,
  reversibility,
  rollback,
  gate,
  requiresOwner,
  status,
  evidenceRef,
});

export const repoPlan: RepoPlanStep[] = [
  plan("rp-define", "Define the split in OaC: products, component -> product, decisions, this plan", MKP, "decide", [], "reversible", "git revert of the ontology PR", "none", "done", "kotoba-lang/murakumo:osdk/positioning-gap (this PR)"),
  plan("rp-linear", "Track the split in Kotoba Labs Linear", "Linear (Kotoba Labs)", "tracking", ["rp-define"], "reversible", "close or cancel the issue", "none", "done", "AWAI-4491 (https://linear.app/kotobalabs/issue/AWAI-4491), closed after rp-pointers"),
  plan("rp-create-kusanagi", "Create kotoba-lang/kusanagi (public, Apache-2.0) with README, LICENSE and .awai/ci.json", KUS, "create-repo", ["rp-define"], "reversible", "archive or delete the repository while nothing depends on it", "none", "done", KUS_URL),
  plan("rp-register-ci", "Register kotoba-lang/kusanagi in awai-repo-ci-watch.json", "network-awai/awai-os", "register-ci", ["rp-create-kusanagi"], "reversible", "remove the line and reinstall the watch agent (awai-repo-ci-watch.mts rollback)", "none", "done", "network-awai/awai-os#1193; watch agent installed from 547d16e2 (verify filesMatch); awai-vm/policy success on kusanagi main and kusanagi#1"),
  plan("rp-move-engine", "Move engine/, bench/, engine docs and osdk/ to kusanagi with history (git filter-repo)", KUS, "move-with-history", ["rp-create-kusanagi"], "reversible-with-cost", "history stays in kotoba-lang/murakumo; revert the removal there and archive kusanagi", "the E4 PR of item 1182 (engine/ in kotoba-lang/murakumo) is merged and no open PR touches engine/ or bench/", "done", "kotoba-lang/murakumo#736 merged (d621dcf4), no open PR on engine/ or bench/; import of d621dcf4 into kotoba-lang/kusanagi with a merge commit (not squashed, so the 123 imported commits stay): f-split-moved"),
  plan("rp-pointers", "Remove the moved paths from kotoba-lang/murakumo and leave pointers (engine/README.md, bench/README.md, osdk/README.md)", MKP, "pointer", ["rp-move-engine"], "reversible", "git revert of the removal commit", "rp-move-engine merged in kusanagi", "done", "kotoba-lang/murakumo#737 (squash 2ca99456): engine/, bench/, osdk/ and the engine docs removed; engine/README.md, bench/README.md, osdk/README.md and one stub per moved doc point at kotoba-lang/kusanagi; murakumo .awai/ci.json keeps economy-devnet (awai-vm/economy-devnet success on gad)"),
  plan("rp-readmes", "READMEs: kusanagi engine-first; murakumo network-first with a pointer to kusanagi and yamata", `${KUS}, ${MKP}`, "readme", ["rp-create-kusanagi"], "reversible", "git revert", "none", "done", `${KUS_URL}#readme (engine-first, kusanagi#2) ; kotoba-lang/murakumo README network-first with the kusanagi pointer (murakumo#737)`),
  plan("rp-refs", "Retarget cross-repo engine references (cloud-murakumo, app-murakumo, awai-os) to kotoba-lang/kusanagi", "network-awai/cloud-murakumo, network-awai/app-murakumo", "retarget-refs", ["rp-move-engine"], "reversible", "git revert per repository", "rp-move-engine merged", "done", "git grep of main on 2026-12-16: no reference to the moved paths in network-awai/cloud-murakumo, cloud-murakumo-api, app-murakumo, awai-os or app-itonami-yamata; the remaining ones are inside kotoba-lang/murakumo (README, experiments/ced_moe, docs/assets/brand, one ADR link) and were retargeted by murakumo#737; AWAI-4491 updated and closed"),
  plan("rp-rename-ids", "Rename the engine's identifiers: id prefix chatcmpl-/cmpl-kusanagi, namespace kusanagi.engine.*, bench harness namespaces, ontology ids", KUS, "rename", ["rp-move-engine"], "reversible", "git revert of the rename PR (no consumer parses the old names, f-engine-renamed)", "rp-move-engine merged; no consumer of the old names in owned repositories", "done", "f-engine-renamed ; f-engine-serve-check"),
  plan("rp-router-yamata", "Move tools/fleet-router to network-awai/app-itonami-yamata (item 1183, not this task)", YAM, "move-with-history", ["rp-define"], "reversible-with-cost", "owned by item 1183", "item 1183", "done", "network-awai/app-itonami-yamata (kotoba-lang/murakumo#732)"),
  plan("rp-router-names", "Give the router-only network names yamata names (x-murakumo-route, -route-prefer, -prefix-key, -prefix-affinity, -attempts headers; MURAKUMO_ROUTER_*, MURAKUMO_MAX_*, MURAKUMO_LONG_BODY_BYTES, MURAKUMO_UPSTREAM_TIMEOUT_MS, MURAKUMO_MCP_*, MURAKUMO_QWEN4_* envs; cloud.murakumo.inference.router and cloud.murakumo.qwen4-mcp-http LaunchAgents), with a dual-name window", YAM, "rename", ["rp-router-yamata"], "reversible", "keep reading the murakumo names during the window; load the old LaunchAgent plist kept on each host (deployed.mts / install.mts switch-label rolls back on failure); git revert per repository", "the yamata owner's plan for the live router (the dan-lan router and :18236 gateway are live; rp-verify-live after each step)", "done", "network-awai/app-itonami-yamata#2 (squash ec576b5): x-yamata-{prefix-key,prefix-affinity,route-prefer,route,attempts}, YAMATA_ROUTER_*, gateway YAMATA_* envs (also ADMISSION_WAIT_MS, DAN_SSH_HOST, DAN_TUNNEL_PORT, reclassified as gateway-only), LaunchAgents network.awai.yamata.router and network.awai.yamata.orca-gateway (owned network.awai.<app>.<component> convention); awai-vm/yamata 5/5 on gad. Consumers: kotoba-lang/murakumo#738 (en-devnet-loop), cloud-itonami/itonami#147 (vm-advice). Deployed 2026-12-16 ~10:50Z: deployed.mts verify and install.mts verify match main, old plists pinned as rollback (not loaded); dan-lan label switch 8.8 s, gateway 14.7 s; :18230 listening, 8/8 qwen4 lanes ready, chat via :18236 200 with x-yamata-route and x-murakumo-route both dan-lan-persistent-tunnel. Window opened; old names removed by rp-router-names-remove"),
  plan("rp-router-names-remove", "Remove the old murakumo router names (both-name reads, old response headers, old LaunchAgent plists on dan-lan and 21mbp) after the dual-name window", YAM, "rename", ["rp-router-names"], "reversible", "git revert of the removal; the old plists are copied to backups-pre-* before deletion", "pnpm run legacy-names reports quiet: true on both the dan-lan router log and the 21mbp gateway log: no legacy_name_seen line (name, count and time only; no bodies, values or callers) for 14 days counted from WINDOW_OPENED 2026-12-17T00:00Z, so not before 2026-12-31", "gated", "2026-12-16 legacy-names: lastSeen {} on both logs, quiet false (window just opened)"),
  plan("rp-verify-live", "Verify the dan-lan router and the :18236 Orca gateway still answer after each step", "dan-lan, 21mbp", "verify-live", ["rp-pointers"], "reversible", "read-only probe; nothing to undo", "after every merged step", "done", "2026-12-16T08:42Z after kusanagi#2 and murakumo#737 merged: 127.0.0.1:18236 /v1/models and a chat completion answered through dan-lan-persistent-tunnel (node benjamin); the yamata origin on :18237 answers 401 without a token, as expected"),
];

/** The library manifest engine/library.kotoba (s-model-store), entry by entry; osdk.test.mts checks they agree. */
export const libraryModels: LibraryModel[] = [
  {
    libraryModelId: "qwen3.5:4b",
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf",
    sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
    sizeBytes: 2740937888,
    format: "gguf",
    quantization: "Q4_K_M",
    license: "apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen3.5-4B/resolve/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE",
    licenseSha256: "bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a",
    engineRuns: true,
    manifestRef: "kotoba-lang/kusanagi:engine/library.kotoba",
    manifestSha256: "6174a3d7a850b2e169090cd551c347d68c9e5edd8d153ead12761b40a3ada2a7",
    evidenceRef: "kotoba-lang/kusanagi:bench/results/2026-12-16-s-model-store/raw/library-check.json (URL redirect to https, X-Linked-Etag = sha256, X-Linked-Size = size, LICENSE sha256 and Apache-2.0 text, model card license at the pinned commit)",
    status: "observed",
    observedAt: "2026-12-16T11:47:09.736Z",
  },
  {
    libraryModelId: "qwen3.5:latest",
    url: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf",
    sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
    sizeBytes: 2740937888,
    format: "gguf",
    quantization: "Q4_K_M",
    license: "apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen3.5-4B/resolve/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE",
    licenseSha256: "bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a",
    engineRuns: true,
    manifestRef: "kotoba-lang/kusanagi:engine/library.kotoba",
    manifestSha256: "6174a3d7a850b2e169090cd551c347d68c9e5edd8d153ead12761b40a3ada2a7",
    evidenceRef: "kotoba-lang/kusanagi:bench/results/2026-12-16-s-model-store/raw/library-check.json (URL redirect to https, X-Linked-Etag = sha256, X-Linked-Size = size, LICENSE sha256 and Apache-2.0 text, model card license at the pinned commit)",
    status: "observed",
    observedAt: "2026-12-16T11:47:09.736Z",
  },
  {
    libraryModelId: "qwen2.5:0.5b",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf",
    sha256: "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db",
    sizeBytes: 491400032,
    format: "gguf",
    quantization: "Q4_K_M",
    license: "apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/LICENSE",
    licenseSha256: "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e",
    engineRuns: false,
    manifestRef: "kotoba-lang/kusanagi:engine/library.kotoba",
    manifestSha256: "6174a3d7a850b2e169090cd551c347d68c9e5edd8d153ead12761b40a3ada2a7",
    evidenceRef: "kotoba-lang/kusanagi:bench/results/2026-12-16-s-model-store/raw/library-check.json (URL redirect to https, X-Linked-Etag = sha256, X-Linked-Size = size, LICENSE sha256 and Apache-2.0 text, model card license at the pinned commit)",
    status: "observed",
    observedAt: "2026-12-16T11:47:09.736Z",
  },
  {
    libraryModelId: "qwen2.5:0.5b-instruct-q8_0",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q8_0.gguf",
    sha256: "ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e",
    sizeBytes: 675710816,
    format: "gguf",
    quantization: "Q8_0",
    license: "apache-2.0",
    licenseUrl: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/LICENSE",
    licenseSha256: "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e",
    engineRuns: false,
    manifestRef: "kotoba-lang/kusanagi:engine/library.kotoba",
    manifestSha256: "6174a3d7a850b2e169090cd551c347d68c9e5edd8d153ead12761b40a3ada2a7",
    evidenceRef: "kotoba-lang/kusanagi:bench/results/2026-12-16-s-model-store/raw/library-check.json (URL redirect to https, X-Linked-Etag = sha256, X-Linked-Size = size, LICENSE sha256 and Apache-2.0 text, model card license at the pinned commit)",
    status: "observed",
    observedAt: "2026-12-16T11:47:09.736Z",
  },
];

export const positioningData: PositioningData = {
  asOf: AS_OF,
  positioning,
  requirements,
  referenceFeatures,
  facts,
  assessments,
  targets,
  components,
  steps,
  products,
  repoPlan,
  repoDecisions,
  libraryModels,
};
