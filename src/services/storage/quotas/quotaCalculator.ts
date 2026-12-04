import type { OAuthConnectionStatus } from '@/types/auth';
import type {
  GoogleDriveProviderId,
  OperationsWindow,
  ProviderId,
  QuotaBlockReason,
  QuotaSnapshot,
  TransferWindow,
  UploadReservation,
  ZeroBudgetProviderStatus,
} from '@/types/storage';

export const GIB_BYTES = 1024 ** 3;

/**
 * Reserva personal mínima obligatoria (2 GiB) en cada cuenta Google Drive
 * para no invadir correo Gmail, Google Photos ni documentos personales.
 */
export const MIN_DRIVE_PERSONAL_RESERVE_BYTES = 2 * GIB_BYTES;

const DEFAULT_WINDOW_SECONDS = 86_400;

export interface RateWindowInput {
  readonly used: number;
  readonly max: number;
  readonly windowSeconds?: number;
  readonly resetAtIso?: string | null;
}

export interface ZeroBudgetPolicyOptions {
  /** Cuando es `true` (por defecto en ÁUREA), aplica bloqueo estricto de presupuesto $0. */
  readonly enforceZeroBudget?: boolean;
  /** Intento de habilitar Cloudflare R2 (permanece bloqueado en modo $0 por exigir tarjeta). */
  readonly enableCloudflareR2?: boolean;
  /** Habilitación explícita de Backblaze B2 como secundario opcional. */
  readonly enableBackblazeB2?: boolean;
  /** Confirmación verificada de que Backblaze B2 tiene Daily Storage & Bandwidth Caps en $0. */
  readonly backblazeB2DailyCapsVerifiedAtZero?: boolean;
  /** Indicador de vinculación de Cloud Billing en cuentas Google (prohibido para evitar Scaled Tier). */
  readonly googleCloudBillingLinked?: Partial<Record<GoogleDriveProviderId, boolean>>;
  /** Mapa explícito de garantía $0 verificada por proveedor. */
  readonly verifiedZeroBudgetProviders?: Partial<Record<ProviderId, boolean>>;
}

export interface ComputeQuotaSnapshotInput {
  readonly providerId: ProviderId;
  readonly totalLimitBytes: number;
  readonly providerReportedUsedBytes: number;
  readonly aureaCommittedBytes: number;
  readonly personalReserveBytes?: number;
  readonly pendingReservationsBytes?: number;
  readonly activeReservations?: readonly Pick<
    UploadReservation,
    'bytes' | 'status' | 'expiresAtIso'
  >[];
  readonly operationsWindow?: RateWindowInput;
  readonly transferWindow?: RateWindowInput;
  readonly oauthStatus?: OAuthConnectionStatus;
  readonly zeroBudgetOptions?: ZeroBudgetPolicyOptions;
  readonly nowIso?: string;
}

export interface UploadAdmissionEvaluation {
  readonly allowed: boolean;
  readonly providerId: ProviderId;
  readonly requestedBytes: number;
  readonly remainingSafeBytesAfterUpload: number;
  readonly blockReasons: readonly QuotaBlockReason[];
}

export function isGoogleDriveProvider(providerId: ProviderId): providerId is GoogleDriveProviderId {
  return providerId === 'gdrive_user_1' || providerId === 'gdrive_user_2';
}

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Invalid "${fieldName}": expected finite number >= 0, received ${value}`);
  }
}

function buildOperationsWindow(input?: RateWindowInput): OperationsWindow {
  if (!input) {
    return {
      usedOps: 0,
      maxOps: Number.MAX_SAFE_INTEGER,
      windowSeconds: DEFAULT_WINDOW_SECONDS,
      resetAtIso: null,
      exhausted: false,
      utilizationRatio: 0,
    };
  }

  assertNonNegativeFinite(input.used, 'operationsWindow.used');
  assertNonNegativeFinite(input.max, 'operationsWindow.max');
  const windowSeconds = input.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
  assertNonNegativeFinite(windowSeconds, 'operationsWindow.windowSeconds');

  const exhausted = input.max === 0 || input.used >= input.max;
  const utilizationRatio = input.max === 0 ? 1 : Math.min(1, input.used / input.max);

  return {
    usedOps: input.used,
    maxOps: input.max,
    windowSeconds,
    resetAtIso: input.resetAtIso ?? null,
    exhausted,
    utilizationRatio,
  };
}

function buildTransferWindow(input?: RateWindowInput): TransferWindow {
  if (!input) {
    return {
      usedBytes: 0,
      maxBytes: Number.MAX_SAFE_INTEGER,
      windowSeconds: DEFAULT_WINDOW_SECONDS,
      resetAtIso: null,
      exhausted: false,
      utilizationRatio: 0,
    };
  }

  assertNonNegativeFinite(input.used, 'transferWindow.used');
  assertNonNegativeFinite(input.max, 'transferWindow.max');
  const windowSeconds = input.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
  assertNonNegativeFinite(windowSeconds, 'transferWindow.windowSeconds');

  const exhausted = input.max === 0 || input.used >= input.max;
  const utilizationRatio = input.max === 0 ? 1 : Math.min(1, input.used / input.max);

  return {
    usedBytes: input.used,
    maxBytes: input.max,
    windowSeconds,
    resetAtIso: input.resetAtIso ?? null,
    exhausted,
    utilizationRatio,
  };
}

function sumActivePendingReservations(
  explicitBytes: number | undefined,
  reservations: readonly Pick<UploadReservation, 'bytes' | 'status' | 'expiresAtIso'>[] | undefined,
  nowEpochMs: number,
): number {
  let total = 0;

  if (explicitBytes !== undefined) {
    assertNonNegativeFinite(explicitBytes, 'pendingReservationsBytes');
    total += explicitBytes;
  }

  if (reservations) {
    for (const reservation of reservations) {
      assertNonNegativeFinite(reservation.bytes, 'activeReservations[].bytes');
      if (reservation.status !== 'pending') {
        continue;
      }
      const expiresMs = Date.parse(reservation.expiresAtIso);
      if (Number.isNaN(expiresMs) || expiresMs > nowEpochMs) {
        total += reservation.bytes;
      }
    }
  }

  return total;
}

/**
 * Política estricta de Presupuesto Objetivo $0 USD:
 * 1. `cloudflare_r2`: permanentemente deshabilitado en modo $0 porque exige registrar tarjeta.
 * 2. `backblaze_b2`: deshabilitado hasta verificar explícitamente Daily Caps en $0 y garantía $0.
 * 3. `gdrive_user_1` / `gdrive_user_2`: solo Standard Tier sin Cloud Billing vinculado
 *    (protección ante la división Standard vs Scaled Tier de Google Drive API del 1-abr-2027).
 * 4. Ningún proveedor sin garantía verificada de presupuesto $0 puede aceptar subidas.
 */
export const ZeroBudgetPolicy = {
  evaluateProvider(
    providerId: ProviderId,
    options: ZeroBudgetPolicyOptions = {},
  ): ZeroBudgetProviderStatus {
    const enforceZeroBudget = options.enforceZeroBudget ?? true;

    if (providerId === 'cloudflare_r2') {
      if (enforceZeroBudget) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: true,
          billingConstraint: 'r2_payment_method_required_blocked',
          blockReason: 'zero_budget_card_required',
          explanation:
            'Cloudflare R2 exige método de pago activo; deshabilitado por política estricta $0.',
        };
      }

      const explicitlyVerified = options.verifiedZeroBudgetProviders?.cloudflare_r2 === true;
      const enabled = options.enableCloudflareR2 === true && explicitlyVerified;
      return {
        providerId,
        enabled,
        zeroBudgetGuaranteed: explicitlyVerified,
        requiresPaymentCard: true,
        billingConstraint: 'r2_payment_method_required_blocked',
        blockReason: enabled
          ? null
          : options.enableCloudflareR2
            ? 'zero_budget_unverified'
            : 'provider_disabled',
        explanation: enabled
          ? 'Cloudflare R2 habilitado fuera del modo estricto $0.'
          : 'Cloudflare R2 permanece deshabilitado sin verificación de presupuesto.',
      };
    }

    if (providerId === 'backblaze_b2') {
      if (!options.enableBackblazeB2) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: false,
          billingConstraint: 'b2_daily_caps_zero_required',
          blockReason: 'provider_disabled',
          explanation:
            'Backblaze B2 está deshabilitado por defecto hasta configurar y verificar Daily Caps en $0.',
        };
      }

      const capsVerified = options.backblazeB2DailyCapsVerifiedAtZero === true;
      const zeroVerified = options.verifiedZeroBudgetProviders?.backblaze_b2 ?? capsVerified;

      if (!capsVerified) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: false,
          billingConstraint: 'b2_daily_caps_zero_required',
          blockReason: 'b2_daily_caps_unverified',
          explanation:
            'Backblaze B2 bloqueado: no se han verificado los topes diarios (Daily Caps) en $0 USD.',
        };
      }

      if (!zeroVerified) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: false,
          billingConstraint: 'b2_daily_caps_zero_required',
          blockReason: 'zero_budget_unverified',
          explanation: 'Backblaze B2 bloqueado: garantía de presupuesto $0 no verificada.',
        };
      }

      return {
        providerId,
        enabled: true,
        zeroBudgetGuaranteed: true,
        requiresPaymentCard: false,
        billingConstraint: 'b2_daily_caps_zero_required',
        blockReason: null,
        explanation: 'Backblaze B2 habilitado con Daily Caps verificados en $0 USD.',
      };
    }

    if (isGoogleDriveProvider(providerId)) {
      const billingLinked = options.googleCloudBillingLinked?.[providerId] === true;
      if (billingLinked) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: true,
          billingConstraint: 'google_standard_tier_no_billing',
          blockReason: 'cloud_billing_linked_prohibited',
          explanation:
            'Prohibido vincular Cloud Billing o activar Scaled Tier en Google Drive API.',
        };
      }

      const zeroVerified = options.verifiedZeroBudgetProviders?.[providerId] ?? true;
      if (!zeroVerified) {
        return {
          providerId,
          enabled: false,
          zeroBudgetGuaranteed: false,
          requiresPaymentCard: false,
          billingConstraint: 'google_standard_tier_no_billing',
          blockReason: 'zero_budget_unverified',
          explanation: 'Cuenta Google Drive sin verificación vigente de Standard Tier $0.',
        };
      }

      return {
        providerId,
        enabled: true,
        zeroBudgetGuaranteed: true,
        requiresPaymentCard: false,
        billingConstraint: 'google_standard_tier_no_billing',
        blockReason: null,
        explanation: 'Google Drive API en Standard Tier sin Cloud Billing ($0 objetivo).',
      };
    }

    // supabase_thumbs
    const supabaseVerified = options.verifiedZeroBudgetProviders?.supabase_thumbs ?? true;
    if (!supabaseVerified) {
      return {
        providerId,
        enabled: false,
        zeroBudgetGuaranteed: false,
        requiresPaymentCard: false,
        billingConstraint: 'supabase_free_tier_no_card',
        blockReason: 'zero_budget_unverified',
        explanation: 'Supabase Storage sin garantía de plan Free $0 verificada.',
      };
    }

    return {
      providerId,
      enabled: true,
      zeroBudgetGuaranteed: true,
      requiresPaymentCard: false,
      billingConstraint: 'supabase_free_tier_no_card',
      blockReason: null,
      explanation: 'Supabase Free Tier sin tarjeta vinculada para miniaturas WebP.',
    };
  },

  listAllProviderStatuses(
    options: ZeroBudgetPolicyOptions = {},
  ): readonly ZeroBudgetProviderStatus[] {
    const providers: readonly ProviderId[] = [
      'gdrive_user_1',
      'gdrive_user_2',
      'supabase_thumbs',
      'backblaze_b2',
      'cloudflare_r2',
    ];
    return providers.map((id) => ZeroBudgetPolicy.evaluateProvider(id, options));
  },
} as const;

/**
 * Calcula una instantánea exacta de cuota evitando el doble conteo de `aureaCommittedBytes`
 * cuando `providerReportedUsedBytes` (ej. `about.get` de Google Drive) ya incluye los objetos de ÁUREA.
 */
export function computeQuotaSnapshot(input: ComputeQuotaSnapshotInput): QuotaSnapshot {
  assertNonNegativeFinite(input.totalLimitBytes, 'totalLimitBytes');
  assertNonNegativeFinite(input.providerReportedUsedBytes, 'providerReportedUsedBytes');
  assertNonNegativeFinite(input.aureaCommittedBytes, 'aureaCommittedBytes');

  if (input.personalReserveBytes !== undefined) {
    assertNonNegativeFinite(input.personalReserveBytes, 'personalReserveBytes');
  }

  const capturedAtIso = input.nowIso ?? new Date().toISOString();
  const nowEpochMs = Date.parse(capturedAtIso);

  // Fórmula corregida sin doble conteo y resiliente ante retrasos de consistencia del proveedor:
  const externalUsedBytes = Math.max(
    0,
    input.providerReportedUsedBytes - input.aureaCommittedBytes,
  );
  const effectiveUsedBytes = Math.max(
    input.providerReportedUsedBytes,
    externalUsedBytes + input.aureaCommittedBytes,
  );

  const personalReserveBytes = isGoogleDriveProvider(input.providerId)
    ? Math.max(
        MIN_DRIVE_PERSONAL_RESERVE_BYTES,
        input.personalReserveBytes ?? MIN_DRIVE_PERSONAL_RESERVE_BYTES,
      )
    : (input.personalReserveBytes ?? 0);

  const pendingReservationsBytes = sumActivePendingReservations(
    input.pendingReservationsBytes,
    input.activeReservations,
    Number.isNaN(nowEpochMs) ? Date.now() : nowEpochMs,
  );

  const safeFreeBytes = Math.max(
    0,
    input.totalLimitBytes - effectiveUsedBytes - personalReserveBytes - pendingReservationsBytes,
  );

  const operationsWindow = buildOperationsWindow(input.operationsWindow);
  const transferWindow = buildTransferWindow(input.transferWindow);
  const policyStatus = ZeroBudgetPolicy.evaluateProvider(input.providerId, input.zeroBudgetOptions);

  const blockReasons: QuotaBlockReason[] = [];

  if (!policyStatus.enabled || !policyStatus.zeroBudgetGuaranteed) {
    blockReasons.push(policyStatus.blockReason ?? 'zero_budget_unverified');
  }

  if (input.oauthStatus && input.oauthStatus !== 'connected') {
    blockReasons.push('oauth_disconnected_or_expired');
  }

  if (operationsWindow.exhausted) {
    blockReasons.push('operations_window_exhausted');
  }

  if (transferWindow.exhausted) {
    blockReasons.push('transfer_window_exhausted');
  }

  if (safeFreeBytes === 0) {
    blockReasons.push('insufficient_safe_free_bytes');
  }

  return {
    providerId: input.providerId,
    capturedAtIso,
    totalLimitBytes: input.totalLimitBytes,
    providerReportedUsedBytes: input.providerReportedUsedBytes,
    aureaCommittedBytes: input.aureaCommittedBytes,
    externalUsedBytes,
    effectiveUsedBytes,
    personalReserveBytes,
    pendingReservationsBytes,
    safeFreeBytes,
    operationsWindow,
    transferWindow,
    canAcceptUploads: blockReasons.length === 0 && safeFreeBytes > 0,
    blockReasons,
  };
}

/**
 * Evalúa si un proveedor puede admitir una subida específica de `requestedBytes`
 * respetando política $0, ventanas operativas/transferencia y `safeFreeBytes`.
 */
export function evaluateUploadAdmission(
  snapshot: QuotaSnapshot,
  requestedBytes: number,
  policyOptions?: ZeroBudgetPolicyOptions,
): UploadAdmissionEvaluation {
  assertNonNegativeFinite(requestedBytes, 'requestedBytes');
  if (requestedBytes === 0) {
    throw new RangeError('Invalid "requestedBytes": upload size must be > 0 bytes');
  }

  const reasons = new Set<QuotaBlockReason>(snapshot.blockReasons);
  const policyStatus = ZeroBudgetPolicy.evaluateProvider(snapshot.providerId, policyOptions);

  if (!policyStatus.enabled || !policyStatus.zeroBudgetGuaranteed) {
    reasons.add(policyStatus.blockReason ?? 'zero_budget_unverified');
  }

  if (
    snapshot.operationsWindow.exhausted ||
    snapshot.operationsWindow.usedOps + 1 > snapshot.operationsWindow.maxOps
  ) {
    reasons.add('operations_window_exhausted');
  }

  if (
    snapshot.transferWindow.exhausted ||
    snapshot.transferWindow.usedBytes + requestedBytes > snapshot.transferWindow.maxBytes
  ) {
    reasons.add('transfer_window_exhausted');
  }

  if (requestedBytes > snapshot.safeFreeBytes) {
    reasons.add('insufficient_safe_free_bytes');
  }

  const blockReasons = [...reasons];
  const allowed = blockReasons.length === 0;

  return {
    allowed,
    providerId: snapshot.providerId,
    requestedBytes,
    remainingSafeBytesAfterUpload: allowed
      ? snapshot.safeFreeBytes - requestedBytes
      : snapshot.safeFreeBytes,
    blockReasons,
  };
}
