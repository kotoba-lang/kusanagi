import {
  type InterfaceType,
  type ObjectType,
  OntologyEntityTypeEnum,
  defineCreateObjectAction,
  defineLink,
  defineObject,
  importOntologyEntity,
  importSharedPropertyType,
} from "@osdk/maker";

const str = () => ({ type: "string" as const });
const int = () => ({ type: "integer" as const });
const dbl = () => ({ type: "double" as const });
const bool = () => ({ type: "boolean" as const });
const ts = () => ({ type: "timestamp" as const });

const oneOf = (values: readonly string[]) => ({
  type: "oneOf" as const,
  oneOf: values.map((value) => ({
    label: value,
    value: { type: "string" as const, string: value },
  })),
});

const reqStr = () => ({ customParameterType: "string" as const, required: true });
const reqInt = () => ({ customParameterType: "integer" as const, required: true });
const reqDbl = () => ({ customParameterType: "double" as const, required: true });
const reqBool = () => ({ customParameterType: "boolean" as const, required: true });
const reqTs = () => ({ customParameterType: "timestamp" as const, required: true });
const reqChoice = (values: readonly string[]) => ({
  customParameterType: "string" as const,
  required: true,
  allowedValues: oneOf(values),
});

// Canonical SharedPropertyTypes imported from com-junkawasaki/west-manifest governance-core (zero local duplication)
export const sptValidationDigest = importSharedPropertyType({
  apiName: "validationDigest",
  packageName: "gov",
  typeHint: "string",
});
export const sptExecutionMode = importSharedPropertyType({
  apiName: "executionMode",
  packageName: "gov",
  typeHint: "string",
});
export const sptEgressPermitted = importSharedPropertyType({
  apiName: "egressPermitted",
  packageName: "gov",
  typeHint: "boolean",
});
export const sptGovernanceStatus = importSharedPropertyType({
  apiName: "governanceStatus",
  packageName: "gov",
  typeHint: "string",
});

// Canonical InterfaceType imported from west-manifest.governance-core
export const extDomainGovernedArtifact = {
  __type: OntologyEntityTypeEnum.INTERFACE_TYPE,
  apiName: "gov.DomainGovernedArtifact",
  displayMetadata: {
    displayName: "DomainGovernedArtifact",
    description: "Canonical governed artifact interface imported from west-manifest governance-core.",
  },
  status: { type: "active" as const },
  extendsInterfaces: [],
  links: [],
  propertiesV2: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
  propertiesV3: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
} as const;
importOntologyEntity(extDomainGovernedArtifact as unknown as Parameters<typeof importOntologyEntity>[0]);

// Canonical parent ObjectTypes imported for cross-ontology defineLink
export const extRepositoryAnchor = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "gov.RepositoryAnchor",
  displayName: "Repository Anchor",
  pluralDisplayName: "Repository Anchors",
  primaryKeyPropertyApiName: "repoId",
  titlePropertyApiName: "repoId",
  properties: [
    { apiName: "repoId", type: "string", displayName: "Repository ID" },
    { apiName: "org", type: "string", displayName: "Owned Organization" },
    { apiName: "verificationState", type: "string", displayName: "Verification State" },
  ],
} as const;
importOntologyEntity(extRepositoryAnchor as unknown as Parameters<typeof importOntologyEntity>[0]);

export const extCanonicalParent = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "oac.SekaiShushuDomain",
  displayName: "Sekai Shushu Domain",
  pluralDisplayName: "Sekai Shushu Domains",
  primaryKeyPropertyApiName: "domainId",
  titlePropertyApiName: "domainId",
  properties: [
    { apiName: "domainId", type: "string", displayName: "Canonical Parent ID" },
    { apiName: "canonicalCode", type: "string", displayName: "Canonical Code" },
  ],
} as const;
importOntologyEntity(extCanonicalParent as unknown as Parameters<typeof importOntologyEntity>[0]);

const interfaceMapping = [
  {
    implements: extDomainGovernedArtifact as unknown as InterfaceType,
    propertyMapping: [
      { interfaceProperty: "gov.validationDigest", mapsTo: "validationDigest" },
      { interfaceProperty: "gov.executionMode", mapsTo: "executionMode" },
      { interfaceProperty: "gov.egressPermitted", mapsTo: "egressPermitted" },
      { interfaceProperty: "gov.governanceStatus", mapsTo: "governanceStatus" },
    ],
  },
];

export const objEngineBuild = defineObject({
  apiName: "EngineBuild",
  displayName: "Engine Build",
  pluralDisplayName: "Engine Builds",
  description: "A compiled Kusanagi inference binary produced by Amu for a specific hardware target.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    targetBackend: str(),
    amuCommitHash: str(),
    buildTimestamp: ts(),
    binarySizeBytes: int(),
    isStaticLink: bool(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objKotobaKernelProgram = defineObject({
  apiName: "KotobaKernelProgram",
  displayName: "Kotoba Kernel Program",
  pluralDisplayName: "Kotoba Kernel Programs",
  description: "A .kotoba.in source file defining a GPU or CPU kernel within the benchmark or engine suite.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    kernelName: str(),
    sourcePath: str(),
    backendTarget: str(),
    hasOracle: bool(),
    lastModified: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objModelArtifact = defineObject({
  apiName: "ModelArtifact",
  displayName: "Model Artifact",
  pluralDisplayName: "Model Artifacts",
  description: "A quantized or reference model file (GGUF, safetensors) loaded by the engine for inference.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    modelId: str(),
    quantFormat: str(),
    commitHash: str(),
    fileSizeBytes: int(),
    downloadTimestamp: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objBenchmarkRun = defineObject({
  apiName: "BenchmarkRun",
  displayName: "Benchmark Run",
  pluralDisplayName: "Benchmark Runs",
  description: "A single execution of a kernel benchmark comparing Kotoba output against a C oracle.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    kernelName: str(),
    throughputToksPerSec: dbl(),
    latencyMs: dbl(),
    oracleMatch: bool(),
    runTimestamp: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objHardwareBackend = defineObject({
  apiName: "HardwareBackend",
  displayName: "Hardware Backend",
  pluralDisplayName: "Hardware Backends",
  description: "A compute backend supported by Amu for compiling and running Kotoba programs.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    backendName: str(),
    isGpuAccelerated: bool(),
    supportedOps: str(),
    minOsVersion: str(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objServingEndpoint = defineObject({
  apiName: "ServingEndpoint",
  displayName: "Serving Endpoint",
  pluralDisplayName: "Serving Endpoints",
  description: "An OpenAI-compatible /v1 API endpoint exposed by a running Kusanagi engine instance.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    endpointPath: str(),
    isStreaming: bool(),
    maxContextTokens: int(),
    uptimeSeconds: int(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const linkEngineBuildsKernelProgram = defineLink({
  apiName: "engineBuildsKernelProgram",
  one: {
    object: objEngineBuild,
    metadata: {
      apiName: "kernelPrograms",
      displayName: "kernelPrograms",
      pluralDisplayName: "kernelPrograms",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objKotobaKernelProgram,
    metadata: {
      apiName: "engineBuild",
      displayName: "engineBuild",
      pluralDisplayName: "engineBuild",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkKernelProgramTargetsBackend = defineLink({
  apiName: "kernelProgramTargetsBackend",
  one: {
    object: objKotobaKernelProgram,
    metadata: {
      apiName: "supportedBackends",
      displayName: "supportedBackends",
      pluralDisplayName: "supportedBackends",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objHardwareBackend,
    metadata: {
      apiName: "kernelProgram",
      displayName: "kernelProgram",
      pluralDisplayName: "kernelProgram",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkBenchmarkRunTestsKernelProgram = defineLink({
  apiName: "benchmarkRunTestsKernelProgram",
  one: {
    object: objBenchmarkRun,
    metadata: {
      apiName: "testedKernelPrograms",
      displayName: "testedKernelPrograms",
      pluralDisplayName: "testedKernelPrograms",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objKotobaKernelProgram,
    metadata: {
      apiName: "benchmarkRun",
      displayName: "benchmarkRun",
      pluralDisplayName: "benchmarkRun",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkServingEndpointLoadsModelArtifact = defineLink({
  apiName: "servingEndpointLoadsModelArtifact",
  one: {
    object: objServingEndpoint,
    metadata: {
      apiName: "loadedModelArtifacts",
      displayName: "loadedModelArtifacts",
      pluralDisplayName: "loadedModelArtifacts",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objModelArtifact,
    metadata: {
      apiName: "servingEndpoint",
      displayName: "servingEndpoint",
      pluralDisplayName: "servingEndpoint",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkEngineBuildServesEndpoint = defineLink({
  apiName: "engineBuildServesEndpoint",
  one: {
    object: objEngineBuild,
    metadata: {
      apiName: "servingEndpoints",
      displayName: "servingEndpoints",
      pluralDisplayName: "servingEndpoints",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objServingEndpoint,
    metadata: {
      apiName: "engineBuild",
      displayName: "engineBuild",
      pluralDisplayName: "engineBuild",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkToRepositoryAnchor = defineLink({
  apiName: "kusanagiInferenceEngineToRepositoryAnchor",
  one: {
    object: extRepositoryAnchor as unknown as ObjectType,
    metadata: {
      apiName: "kusanagiInferenceEngineGovernedRecords",
      displayName: "kusanagiInferenceEngineGovernedRecords",
      pluralDisplayName: "kusanagiInferenceEngineGovernedRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objEngineBuild,
    metadata: {
      apiName: "repositoryAnchor",
      displayName: "repositoryAnchor",
      pluralDisplayName: "repositoryAnchor",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "repositoryAnchorId",
});

export const linkToCanonicalParent = defineLink({
  apiName: "kusanagiInferenceEngineToCanonicalParent",
  one: {
    object: extCanonicalParent as unknown as ObjectType,
    metadata: {
      apiName: "kusanagiInferenceEngineDomainItems",
      displayName: "kusanagiInferenceEngineDomainItems",
      pluralDisplayName: "kusanagiInferenceEngineDomainItems",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objEngineBuild,
    metadata: {
      apiName: "canonicalDomain",
      displayName: "canonicalDomain",
      pluralDisplayName: "canonicalDomain",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "canonicalTargetId",
});

export const actionRegisterEngineBuild = defineCreateObjectAction({
  objectType: objEngineBuild,
  apiName: "register-engine-build",
  displayName: "Register Engine Build",
  description: "Register a new compiled Kusanagi binary with its Amu commit and target backend.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    targetBackend: reqStr(),
    amuCommitHash: reqStr(),
    buildTimestamp: reqTs(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionRunKernelBenchmark = defineCreateObjectAction({
  objectType: objBenchmarkRun,
  apiName: "run-kernel-benchmark",
  displayName: "Run Kernel Benchmark",
  description: "Execute a benchmark run for a Kotoba kernel program and record throughput, latency, and oracle match.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    kernelName: reqStr(),
    throughputToksPerSec: reqDbl(),
    latencyMs: reqDbl(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionPinModelArtifact = defineCreateObjectAction({
  objectType: objModelArtifact,
  apiName: "pin-model-artifact",
  displayName: "Pin Model Artifact",
  description: "Pin a specific model commit and quantization format for use by the engine.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    modelId: reqStr(),
    quantFormat: reqStr(),
    commitHash: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionActivateServingEndpoint = defineCreateObjectAction({
  objectType: objServingEndpoint,
  apiName: "activate-serving-endpoint",
  displayName: "Activate Serving Endpoint",
  description: "Start or activate an OpenAI-compatible /v1 endpoint bound to an engine build and model.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    endpointPath: reqStr(),
    isStreaming: reqBool(),
    maxContextTokens: reqInt(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionValidateOracleMatch = defineCreateObjectAction({
  objectType: objBenchmarkRun,
  apiName: "validate-oracle-match",
  displayName: "Validate Oracle Match",
  description: "Re-run oracle comparison for a benchmark run and update the oracleMatch status.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    kernelName: reqStr(),
    throughputToksPerSec: reqDbl(),
    latencyMs: reqDbl(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});
