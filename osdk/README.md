<!-- Auto-generated from osdk/ontology.mts + osdk/ontology.oac.kotoba. Do not hand-edit. -->
# kotoba-lang/kusanagi — Palantir OSDK & Kotoba OaC

- **Ontology RID**: `ri.ontology.main.ontology.kotoba-lang-kusanagi-v1`
- **Display Name**: Kusanagi Inference Engine Ontology
- **Verification State**: `confirmed`
- **Canonical Interface**: `gov.DomainGovernedArtifact` (zero local interface duplication)
- **Canonical Parent Target**: `oac.SekaiShushuDomain`
- **Cross-Ontology Links (2)**: `kusanagiInferenceEngineToRepositoryAnchor` -> `gov.RepositoryAnchor`, `kusanagiInferenceEngineToCanonicalParent` -> `oac.SekaiShushuDomain`
- **Indexed Markdown Artifacts**: 128 (`osdk/docs-manifest.oac.kotoba`)

## Local ObjectTypes (6)
- `EngineBuild` (PK: `entityId`) — A compiled Kusanagi inference binary produced by Amu for a specific hardware target.
- `KotobaKernelProgram` (PK: `entityId`) — A .kotoba.in source file defining a GPU or CPU kernel within the benchmark or engine suite.
- `ModelArtifact` (PK: `entityId`) — A quantized or reference model file (GGUF, safetensors) loaded by the engine for inference.
- `BenchmarkRun` (PK: `entityId`) — A single execution of a kernel benchmark comparing Kotoba output against a C oracle.
- `HardwareBackend` (PK: `entityId`) — A compute backend supported by Amu for compiling and running Kotoba programs.
- `ServingEndpoint` (PK: `entityId`) — An OpenAI-compatible /v1 API endpoint exposed by a running Kusanagi engine instance.
