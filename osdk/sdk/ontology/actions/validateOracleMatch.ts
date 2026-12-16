import type {
  ActionDefinition,
  ActionMetadata,
  ActionParam,
  ActionReturnTypeForOptions,
  ApplyActionOptions,
  ApplyBatchActionOptions,
} from '@osdk/client';
import { $osdkMetadata } from '../../OntologyMetadata.js';

export namespace validateOracleMatch {
  // Represents the definition of the parameters for the action
  export type ParamsDefinition = {
    canonicalTargetId: {
      displayName: 'CanonicalTargetId';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    createdAt: {
      displayName: 'CreatedAt';
      multiplicity: false;
      nullable: false;
      type: 'timestamp';
    };
    egressPermitted: {
      displayName: 'EgressPermitted';
      multiplicity: false;
      nullable: false;
      type: 'boolean';
    };
    entityId: {
      displayName: 'EntityId';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    executionMode: {
      displayName: 'ExecutionMode';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    governanceStatus: {
      displayName: 'GovernanceStatus';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    kernelName: {
      displayName: 'KernelName';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
    latencyMs: {
      displayName: 'LatencyMs';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    ontologyVerificationState: {
      displayName: 'OntologyVerificationState';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    oracleMatch: {
      displayName: 'OracleMatch';
      multiplicity: false;
      nullable: true;
      type: 'boolean';
    };
    repositoryAnchorId: {
      displayName: 'RepositoryAnchorId';
      multiplicity: false;
      nullable: true;
      type: 'string';
    };
    runTimestamp: {
      displayName: 'RunTimestamp';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    throughputToksPerSec: {
      displayName: 'ThroughputToksPerSec';
      multiplicity: false;
      nullable: false;
      type: 'double';
    };
    updatedAt: {
      displayName: 'UpdatedAt';
      multiplicity: false;
      nullable: true;
      type: 'timestamp';
    };
    validationDigest: {
      displayName: 'ValidationDigest';
      multiplicity: false;
      nullable: false;
      type: 'string';
    };
  };

  /**
   * Re-run oracle comparison for a benchmark run and update the oracleMatch status.
   */
  export interface Params {
    readonly canonicalTargetId?: ActionParam.PrimitiveType<'string'> | null;

    readonly createdAt: ActionParam.PrimitiveType<'timestamp'>;

    readonly egressPermitted: ActionParam.PrimitiveType<'boolean'>;

    readonly entityId: ActionParam.PrimitiveType<'string'>;

    readonly executionMode: ActionParam.PrimitiveType<'string'>;

    readonly governanceStatus: ActionParam.PrimitiveType<'string'>;

    readonly kernelName: ActionParam.PrimitiveType<'string'>;

    readonly latencyMs: ActionParam.PrimitiveType<'double'>;

    readonly ontologyVerificationState?: ActionParam.PrimitiveType<'string'> | null;

    readonly oracleMatch?: ActionParam.PrimitiveType<'boolean'> | null;

    readonly repositoryAnchorId?: ActionParam.PrimitiveType<'string'> | null;

    readonly runTimestamp?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly throughputToksPerSec: ActionParam.PrimitiveType<'double'>;

    readonly updatedAt?: ActionParam.PrimitiveType<'timestamp'> | null;

    readonly validationDigest: ActionParam.PrimitiveType<'string'>;
  }

  // Represents a fqn of the action
  export interface Signatures {
    /**
     * Re-run oracle comparison for a benchmark run and update the oracleMatch status.
     */
    applyAction<OP extends ApplyActionOptions>(
      args: validateOracleMatch.Params,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;

    batchApplyAction<OP extends ApplyBatchActionOptions>(
      args: ReadonlyArray<validateOracleMatch.Params>,
      options?: OP,
    ): Promise<ActionReturnTypeForOptions<OP>>;
  }
}

/**
 * Re-run oracle comparison for a benchmark run and update the oracleMatch status.
 *
 * **Note on null values:** _For optional parameters, explicitly providing a null value instead of undefined
 * can change the behavior of the applied action. If prefills are configured, null prevents them
 * from being applied. If a parameter modifies an object's property, null will clear the data from
 * the object, whereas undefined would not modify that property._
 * @param {ActionParam.PrimitiveType<"string">} [canonicalTargetId]
 * @param {ActionParam.PrimitiveType<"timestamp">} createdAt
 * @param {ActionParam.PrimitiveType<"boolean">} egressPermitted
 * @param {ActionParam.PrimitiveType<"string">} entityId
 * @param {ActionParam.PrimitiveType<"string">} executionMode
 * @param {ActionParam.PrimitiveType<"string">} governanceStatus
 * @param {ActionParam.PrimitiveType<"string">} kernelName
 * @param {ActionParam.PrimitiveType<"double">} latencyMs
 * @param {ActionParam.PrimitiveType<"string">} [ontologyVerificationState]
 * @param {ActionParam.PrimitiveType<"boolean">} [oracleMatch]
 * @param {ActionParam.PrimitiveType<"string">} [repositoryAnchorId]
 * @param {ActionParam.PrimitiveType<"timestamp">} [runTimestamp]
 * @param {ActionParam.PrimitiveType<"double">} throughputToksPerSec
 * @param {ActionParam.PrimitiveType<"timestamp">} [updatedAt]
 * @param {ActionParam.PrimitiveType<"string">} validationDigest
 */
export interface validateOracleMatch extends ActionDefinition<validateOracleMatch.Signatures> {
  __DefinitionMetadata?: {
    apiName: 'validateOracleMatch';
    description: 'Re-run oracle comparison for a benchmark run and update the oracleMatch status.';
    displayName: 'Validate Oracle Match';
    modifiedEntities: {
      BenchmarkRun: {
        created: true;
        modified: false;
      };
    };
    parameters: validateOracleMatch.ParamsDefinition;
    rid: 'ri.action.validate-oracle-match';
    status: 'ACTIVE';
    type: 'action';
    unsanitizedApiName: 'validate-oracle-match';

    signatures: validateOracleMatch.Signatures;
  };
  apiName: 'validateOracleMatch';
  type: 'action';
  unsanitizedApiName: 'validate-oracle-match';
  osdkMetadata: typeof $osdkMetadata;
}

export const validateOracleMatch: validateOracleMatch = {
  apiName: 'validateOracleMatch',
  type: 'action',
  unsanitizedApiName: 'validate-oracle-match',
  osdkMetadata: $osdkMetadata,
};
