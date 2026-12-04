export type ProviderId =
  'gdrive_user_1' | 'gdrive_user_2' | 'supabase_thumbs' | 'backblaze_b2' | 'cloudflare_r2';

export type GoogleDriveProviderId = Extract<ProviderId, 'gdrive_user_1' | 'gdrive_user_2'>;

export type StorageObjectRole = 'original_media' | 'thumbnail' | 'preview' | 'metadata_backup';

export type QuotaBlockReason =
  | 'provider_disabled'
  | 'zero_budget_card_required'
  | 'zero_budget_unverified'
  | 'cloud_billing_linked_prohibited'
  | 'b2_daily_caps_unverified'
  | 'oauth_disconnected_or_expired'
  | 'insufficient_safe_free_bytes'
  | 'operations_window_exhausted'
  | 'transfer_window_exhausted';

export interface OperationsWindow {
  readonly usedOps: number;
  readonly maxOps: number;
  readonly windowSeconds: number;
  readonly resetAtIso: string | null;
  readonly exhausted: boolean;
  readonly utilizationRatio: number;
}

export interface TransferWindow {
  readonly usedBytes: number;
  readonly maxBytes: number;
  readonly windowSeconds: number;
  readonly resetAtIso: string | null;
  readonly exhausted: boolean;
  readonly utilizationRatio: number;
}

/**
 * Instantánea corregida de cuota de almacenamiento sin doble conteo:
 * - `providerReportedUsedBytes` en Google Drive API ya incluye los archivos propios de ÁUREA.
 * - `externalUsedBytes = Math.max(0, providerReportedUsedBytes - aureaCommittedBytes)`.
 * - `effectiveUsedBytes = Math.max(providerReportedUsedBytes, externalUsedBytes + aureaCommittedBytes)`.
 */
export interface QuotaSnapshot {
  readonly providerId: ProviderId;
  readonly capturedAtIso: string;
  readonly totalLimitBytes: number;
  readonly providerReportedUsedBytes: number;
  readonly aureaCommittedBytes: number;
  readonly externalUsedBytes: number;
  readonly effectiveUsedBytes: number;
  readonly personalReserveBytes: number;
  readonly pendingReservationsBytes: number;
  readonly safeFreeBytes: number;
  readonly operationsWindow: OperationsWindow;
  readonly transferWindow: TransferWindow;
  readonly canAcceptUploads: boolean;
  readonly blockReasons: readonly QuotaBlockReason[];
}

export type UploadReservationStatus = 'pending' | 'committed' | 'released' | 'expired';

export interface UploadReservation {
  readonly reservationId: string;
  readonly providerId: ProviderId;
  readonly ownerUserId: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly createdAtIso: string;
  readonly expiresAtIso: string;
  readonly status: UploadReservationStatus;
}

export type BillingTierConstraint =
  | 'google_standard_tier_no_billing'
  | 'supabase_free_tier_no_card'
  | 'b2_daily_caps_zero_required'
  | 'r2_payment_method_required_blocked';

export interface ZeroBudgetProviderStatus {
  readonly providerId: ProviderId;
  readonly enabled: boolean;
  readonly zeroBudgetGuaranteed: boolean;
  readonly requiresPaymentCard: boolean;
  readonly billingConstraint: BillingTierConstraint;
  readonly blockReason: QuotaBlockReason | null;
  readonly explanation: string;
}
