import type { ShortLivedHmacTicket } from '@/types/auth';
import type { ProviderId, QuotaSnapshot, StorageObjectRole } from '@/types/storage';

export interface StorageAdapterCapabilities {
  readonly supportsResumableUpload: boolean;
  readonly supportsHttpByteRanges: boolean;
  readonly supportsNativeSha256Verification: boolean;
  readonly requiresWorkerIssuedTicket: boolean;
  readonly maxSingleUploadBytes: number;
}

export interface ResumableUploadInitRequest {
  readonly objectKey: string;
  readonly role: StorageObjectRole;
  readonly mimeType: string;
  readonly expectedByteSize: number;
  readonly expectedSha256: string;
  readonly ticket: ShortLivedHmacTicket;
}

export interface ResumableUploadSessionDescriptor {
  readonly sessionId: string;
  readonly providerId: ProviderId;
  readonly objectKey: string;
  readonly uploadEndpointUri: string;
  readonly chunkSizeMultipleBytes: number;
  readonly expiresAtIso: string;
}

export interface RemoteObjectIntegrityProbe {
  readonly exists: boolean;
  readonly providerObjectId: string | null;
  readonly byteSize: number | null;
  readonly sha256: string | null;
  readonly mimeType: string | null;
}

export interface SignedMediaReadDescriptor {
  readonly providerId: ProviderId;
  readonly streamUrl: string;
  readonly supportsRangeRequests: boolean;
  readonly cacheControlPolicy: 'private, no-store';
  readonly expiresAtIso: string;
}

/**
 * Contrato estricto para adaptadores de almacenamiento en ÁUREA.
 * En Fase 2 se definen los contratos puros sin simular conexiones falsas a Drive/Supabase;
 * la puerta PoC y los adaptadores reales de red se activan en Fase 4/5.
 */
export interface StorageProviderAdapter {
  readonly providerId: ProviderId;
  readonly capabilities: StorageAdapterCapabilities;

  fetchQuotaSnapshot(signal?: AbortSignal): Promise<QuotaSnapshot>;

  initiateResumableUpload(
    request: ResumableUploadInitRequest,
    signal?: AbortSignal,
  ): Promise<ResumableUploadSessionDescriptor>;

  verifyUploadedObject(
    objectKey: string,
    expectedSha256: string,
    expectedByteSize: number,
    signal?: AbortSignal,
  ): Promise<RemoteObjectIntegrityProbe>;

  createAuthenticatedReadDescriptor(
    objectKey: string,
    ticket: ShortLivedHmacTicket,
    signal?: AbortSignal,
  ): Promise<SignedMediaReadDescriptor>;

  deleteObjectAfterVerifiedMigration(
    objectKey: string,
    ticket: ShortLivedHmacTicket,
    signal?: AbortSignal,
  ): Promise<void>;
}

export class UnconfiguredStorageAdapterError extends Error {
  public readonly providerId: ProviderId;

  constructor(providerId: ProviderId, operation: string) {
    super(
      `Storage adapter "${providerId}" cannot execute "${operation}" in Phase 2: network integration requires Phase 4/5 Worker + OAuth PoC.`,
    );
    this.name = 'UnconfiguredStorageAdapterError';
    this.providerId = providerId;
  }
}
