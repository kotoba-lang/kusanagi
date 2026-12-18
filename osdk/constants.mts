export const REPO_FULL_NAME = "kotoba-lang/kusanagi" as const;
export const ONTOLOGY_RID = "ri.ontology.main.ontology.kotoba-lang-kusanagi-v1" as const;
export const ONTOLOGY_NAMESPACE = "kotoba.lang.kusanagiinferenceengine" as const;
export const ONTOLOGY_API_NAME = "kotobaLangKusanagi" as const;
export const ONTOLOGY_DISPLAY_NAME = "Kusanagi Inference Engine Ontology" as const;
export const ONTOLOGY_SUMMARY = "Ontology for the Kusanagi single-machine inference engine, its Kotoba kernel programs, Metal/CPU backends, and model artifacts." as const;
export const INTERFACE_API_NAME = "gov.DomainGovernedArtifact" as const;
export const CROSS_ONTOLOGY_MODE = true as const;
export const ONTOLOGY_VERIFICATION_STATE = "confirmed" as const;
export const CANONICAL_PARENT_OBJECT = "oac.SekaiShushuDomain" as const;
export const CANONICAL_PARENT_INTERFACE = "gov.DomainGovernedArtifact" as const;
export const IMPORTED_ONTOLOGY_REFS = ["west-manifest.governance-core (gov.DomainGovernedArtifact, gov.RepositoryAnchor)","itonami.oac.keisan.shushu (oac.SekaiShushuDomain)"] as const;
export const CROSS_ONTOLOGY_LINKS = [
  {
    "apiName": "kusanagiInferenceEngineToRepositoryAnchor",
    "fromObject": "EngineBuild",
    "targetObject": "gov.RepositoryAnchor",
    "targetOntology": "west-manifest.governance-core",
    "foreignKey": "repositoryAnchorId"
  },
  {
    "apiName": "kusanagiInferenceEngineToCanonicalParent",
    "fromObject": "EngineBuild",
    "targetObject": "oac.SekaiShushuDomain",
    "targetOntology": "itonami.oac.keisan.shushu",
    "foreignKey": "canonicalTargetId"
  }
] as const;
export const MD_DOCS_INDEXED = 128 as const;
export const SDK_PACKAGE_NAME = "@itonami/kusanagi-inference-engine-osdk/1" as const;
export const GREEN_CROSS_ADR = "ADR-2608130100" as const;
export const CREDENTIAL_CARDS_ADR = "ADR-0093" as const;
export const RESERVED_YATAVERSE_PORT = 8788 as const;

export const EXECUTION_MODES = ["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const GOVERNANCE_STATUSES = ["admitted", "passed", "recorded", "blocked"] as const;
export type GovernanceStatus = (typeof GOVERNANCE_STATUSES)[number];

export const OBJECT_TYPE_PRIMARY_KEYS = {
  "EngineBuild": "entityId",
  "KotobaKernelProgram": "entityId",
  "ModelArtifact": "entityId",
  "BenchmarkRun": "entityId",
  "HardwareBackend": "entityId",
  "ServingEndpoint": "entityId"
} as const;
export const ACTION_BINDINGS = {
  "register-engine-build": {
    "objectType": "EngineBuild",
    "primaryKey": "entityId"
  },
  "run-kernel-benchmark": {
    "objectType": "BenchmarkRun",
    "primaryKey": "entityId"
  },
  "pin-model-artifact": {
    "objectType": "ModelArtifact",
    "primaryKey": "entityId"
  },
  "activate-serving-endpoint": {
    "objectType": "ServingEndpoint",
    "primaryKey": "entityId"
  },
  "validate-oracle-match": {
    "objectType": "BenchmarkRun",
    "primaryKey": "entityId"
  }
} as const;
export type ActionApiName = keyof typeof ACTION_BINDINGS;
