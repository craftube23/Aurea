import type { ProviderId } from '@/types/storage';
import {
  ZeroBudgetPolicy,
  type ZeroBudgetPolicyOptions,
} from '@/services/storage/quotas/quotaCalculator';

export interface MigrationVerificationInput {
  readonly migrationId: string;
  readonly sourceProviderId: ProviderId;
  readonly destinationProviderId: ProviderId;
  readonly sourceObjectKey: string;
  readonly destinationObjectKey: string;
  readonly sourceByteSize: number;
  readonly destinationByteSize: number | null;
  readonly sourceSha256: string;
  readonly destinationSha256: string | null;
  readonly destinationUploadCompleted: boolean;
  readonly metadataPointerUpdatedInDb: boolean;
  readonly ownerAuthorizedSourceDeletion: boolean;
  readonly policyOptions?: ZeroBudgetPolicyOptions;
}

export type MigrationDeletionDenialReason =
  | 'same_provider_and_key'
  | 'destination_zero_budget_blocked'
  | 'destination_upload_incomplete'
  | 'byte_size_mismatch'
  | 'sha256_hash_mismatch'
  | 'metadata_pointer_not_switched'
  | 'missing_owner_authorization';

export interface MigrationDeletionSafetyDecision {
  readonly mayDeleteSource: boolean;
  readonly denialReasons: readonly MigrationDeletionDenialReason[];
}

export interface StorageManifestEntry {
  readonly providerId: ProviderId;
  readonly objectKey: string;
  readonly byteSize: number;
  readonly observedAtIso: string;
}

export interface DatabaseObjectReference {
  readonly providerId: ProviderId;
  readonly objectKey: string;
}

export interface OrphanAuditResult {
  readonly orphanRemoteObjects: readonly StorageManifestEntry[];
  readonly missingRemoteObjects: readonly DatabaseObjectReference[];
}

/**
 * Regla de oro de migración entre proveedores en ÁUREA:
 * JAMÁS borrar el archivo origen sin verificar subida completa, coincidencia exacta de tamaño y SHA-256
 * en destino, cumplimiento de política $0, actualización del puntero en BD y autorización explícita.
 */
export function evaluateMigrationSourceDeletionSafety(
  input: MigrationVerificationInput,
): MigrationDeletionSafetyDecision {
  const denialReasons: MigrationDeletionDenialReason[] = [];

  if (
    input.sourceProviderId === input.destinationProviderId &&
    input.sourceObjectKey === input.destinationObjectKey
  ) {
    denialReasons.push('same_provider_and_key');
  }

  const destPolicy = ZeroBudgetPolicy.evaluateProvider(
    input.destinationProviderId,
    input.policyOptions,
  );
  if (!destPolicy.enabled || !destPolicy.zeroBudgetGuaranteed) {
    denialReasons.push('destination_zero_budget_blocked');
  }

  if (!input.destinationUploadCompleted) {
    denialReasons.push('destination_upload_incomplete');
  }

  if (
    input.destinationByteSize === null ||
    input.destinationByteSize <= 0 ||
    input.destinationByteSize !== input.sourceByteSize
  ) {
    denialReasons.push('byte_size_mismatch');
  }

  const normalizedSourceHash = input.sourceSha256.trim().toLowerCase();
  const normalizedDestHash = input.destinationSha256?.trim().toLowerCase() ?? '';
  if (!normalizedSourceHash || normalizedSourceHash !== normalizedDestHash) {
    denialReasons.push('sha256_hash_mismatch');
  }

  if (!input.metadataPointerUpdatedInDb) {
    denialReasons.push('metadata_pointer_not_switched');
  }

  if (!input.ownerAuthorizedSourceDeletion) {
    denialReasons.push('missing_owner_authorization');
  }

  return {
    mayDeleteSource: denialReasons.length === 0,
    denialReasons,
  };
}

/**
 * Detecta objetos huérfanos en proveedores y referencias rotas en BD
 * sin ejecutar eliminaciones automáticas destructivas.
 */
export function auditStorageOrphans(
  remoteManifest: readonly StorageManifestEntry[],
  dbReferences: readonly DatabaseObjectReference[],
): OrphanAuditResult {
  const dbKeySet = new Set(dbReferences.map((ref) => `${ref.providerId}::${ref.objectKey}`));
  const remoteKeySet = new Set(
    remoteManifest.map((entry) => `${entry.providerId}::${entry.objectKey}`),
  );

  const orphanRemoteObjects = remoteManifest.filter(
    (entry) => !dbKeySet.has(`${entry.providerId}::${entry.objectKey}`),
  );

  const missingRemoteObjects = dbReferences.filter(
    (ref) => !remoteKeySet.has(`${ref.providerId}::${ref.objectKey}`),
  );

  return {
    orphanRemoteObjects,
    missingRemoteObjects,
  };
}
