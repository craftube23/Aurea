import {
  GOOGLE_DRIVE_MINIMAL_SCOPE,
  type OAuthCallbackAssertion,
  type OAuthCallbackValidationResult,
  type OAuthSingleUseState,
} from '@/types/auth';
import type { LetterPermissions, LetterRecord } from '@/types/letters';
import type { MediaItem } from '@/types/media';
import type {
  ProviderId,
  QuotaBlockReason,
  QuotaSnapshot,
  StorageObjectRole,
  UploadReservation,
} from '@/types/storage';
import {
  evaluateUploadAdmission,
  type ZeroBudgetPolicyOptions,
} from '@/services/storage/quotas/quotaCalculator';

export interface ProviderRoutingDecision {
  readonly selectedProviderId: ProviderId | null;
  readonly candidateEvaluations: readonly {
    readonly providerId: ProviderId;
    readonly allowed: boolean;
    readonly safeFreeBytes: number;
    readonly blockReasons: readonly QuotaBlockReason[];
  }[];
}

const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

const ROLE_PREFERRED_PROVIDERS: Readonly<Record<StorageObjectRole, readonly ProviderId[]>> = {
  thumbnail: ['supabase_thumbs', 'gdrive_user_1', 'gdrive_user_2'],
  preview: ['supabase_thumbs', 'gdrive_user_1', 'gdrive_user_2'],
  original_media: ['gdrive_user_1', 'gdrive_user_2', 'backblaze_b2'],
  metadata_backup: ['gdrive_user_1', 'gdrive_user_2', 'backblaze_b2'],
};

/**
 * Selecciona determinísticamente el mejor proveedor elegible bajo política $0:
 * - Miniaturas/previews priorizan `supabase_thumbs` si cabe en su cuota segura.
 * - Archivos originales se balancean hacia la cuenta Drive (o B2 verificado) con mayor `safeFreeBytes`.
 */
export function selectProviderForUpload(
  role: StorageObjectRole,
  requestedBytes: number,
  snapshots: readonly QuotaSnapshot[],
  policyOptions?: ZeroBudgetPolicyOptions,
): ProviderRoutingDecision {
  const snapshotMap = new Map<ProviderId, QuotaSnapshot>(
    snapshots.map((snapshot) => [snapshot.providerId, snapshot]),
  );

  const preferredOrder = ROLE_PREFERRED_PROVIDERS[role];
  const candidateEvaluations = preferredOrder
    .filter((providerId) => snapshotMap.has(providerId))
    .map((providerId) => {
      const snapshot = snapshotMap.get(providerId)!;
      const admission = evaluateUploadAdmission(snapshot, requestedBytes, policyOptions);
      return {
        providerId,
        allowed: admission.allowed,
        safeFreeBytes: snapshot.safeFreeBytes,
        blockReasons: admission.blockReasons,
      };
    });

  const allowedCandidates = candidateEvaluations.filter((candidate) => candidate.allowed);
  if (allowedCandidates.length === 0) {
    return {
      selectedProviderId: null,
      candidateEvaluations,
    };
  }

  if (
    (role === 'thumbnail' || role === 'preview') &&
    allowedCandidates[0]?.providerId === 'supabase_thumbs'
  ) {
    return {
      selectedProviderId: 'supabase_thumbs',
      candidateEvaluations,
    };
  }

  const sortedBySafeFree = [...allowedCandidates].sort(
    (left, right) => right.safeFreeBytes - left.safeFreeBytes,
  );

  return {
    selectedProviderId: sortedBySafeFree[0]?.providerId ?? null,
    candidateEvaluations,
  };
}

/**
 * Validador puro de callback OAuth 2.0 + PKCE (`S256`) + `state` de un solo uso + identidad.
 */
export function validateOAuthCallbackContract(
  storedState: OAuthSingleUseState,
  callback: OAuthCallbackAssertion,
): OAuthCallbackValidationResult {
  if (storedState.stateId !== callback.state) {
    return {
      valid: false,
      errorCode: 'state_mismatch',
      message: 'El parámetro OAuth state no coincide con la sesión iniciada.',
    };
  }

  if (storedState.consumedAtIso !== null) {
    return {
      valid: false,
      errorCode: 'state_already_consumed',
      message: 'El estado OAuth ya fue consumido anteriormente (protección anti-replay).',
    };
  }

  const expiresMs = Date.parse(storedState.expiresAtIso);
  const receivedMs = Date.parse(callback.receivedAtIso);
  if (Number.isNaN(expiresMs) || Number.isNaN(receivedMs) || receivedMs > expiresMs) {
    return {
      valid: false,
      errorCode: 'state_expired',
      message: 'El estado OAuth ha expirado; inicia nuevamente la vinculación.',
    };
  }

  if (storedState.initiatedByUserId !== callback.callbackUserId) {
    return {
      valid: false,
      errorCode: 'session_user_mismatch',
      message: 'La sesión autenticada actual no coincide con quien inició el flujo OAuth.',
    };
  }

  if (!PKCE_VERIFIER_PATTERN.test(callback.codeVerifier)) {
    return {
      valid: false,
      errorCode: 'invalid_pkce_verifier',
      message: 'El code_verifier PKCE no cumple la longitud ni entropía RFC 7636.',
    };
  }

  if (!callback.emailVerified) {
    return {
      valid: false,
      errorCode: 'email_not_verified',
      message: 'La cuenta de Google debe tener su correo verificado.',
    };
  }

  if (
    storedState.expectedGoogleSub !== null &&
    storedState.expectedGoogleSub !== callback.googleSub
  ) {
    return {
      valid: false,
      errorCode: 'identity_sub_mismatch',
      message:
        'El identificador sub de Google no corresponde a la cuenta vinculada en esta ranura.',
    };
  }

  if (
    storedState.expectedEmail !== null &&
    storedState.expectedEmail.trim().toLowerCase() !== callback.googleEmail.trim().toLowerCase()
  ) {
    return {
      valid: false,
      errorCode: 'identity_email_mismatch',
      message: 'El correo de Google autenticado no coincide con la cuenta esperada.',
    };
  }

  if (!callback.grantedScopes.includes(GOOGLE_DRIVE_MINIMAL_SCOPE)) {
    return {
      valid: false,
      errorCode: 'missing_drive_file_scope',
      message: 'Falta el permiso mínimo obligatorio https://www.googleapis.com/auth/drive.file.',
    };
  }

  return {
    valid: true,
    errorCode: null,
    message: 'Callback OAuth validado correctamente.',
  };
}

/**
 * Evalúa permisos reales sobre una Carta según su estado y el reloj actual (`nowIso`).
 * En estado `sealed`, cuerpo y adjuntos quedan bloqueados hasta `unlockAtIso`, pero permite cancelar.
 */
export function evaluateLetterPermissions(
  letter: LetterRecord,
  actorUserId: string,
  nowIso: string = new Date().toISOString(),
): LetterPermissions {
  const isAuthor = letter.authorUserId === actorUserId;
  const isRecipient = letter.recipientUserId === actorUserId;
  const isParticipant = isAuthor || isRecipient;

  if (!isParticipant || letter.status === 'cancelled') {
    return {
      canEditBody: false,
      canModifyAttachments: false,
      canSeal: false,
      canCancel: false,
      canReadContent: false,
    };
  }

  if (letter.status === 'draft') {
    return {
      canEditBody: isAuthor,
      canModifyAttachments: isAuthor,
      canSeal: isAuthor,
      canCancel: isAuthor,
      canReadContent: isAuthor,
    };
  }

  const nowMs = Date.parse(nowIso);
  const unlockMs = letter.unlockAtIso ? Date.parse(letter.unlockAtIso) : Number.NaN;
  const unlockReached = !Number.isNaN(nowMs) && !Number.isNaN(unlockMs) && nowMs >= unlockMs;

  if (letter.status === 'sealed') {
    return {
      canEditBody: false,
      canModifyAttachments: false,
      canSeal: false,
      canCancel: isAuthor && !unlockReached,
      canReadContent: unlockReached,
    };
  }

  // status === 'unlocked'
  return {
    canEditBody: false,
    canModifyAttachments: false,
    canSeal: false,
    canCancel: false,
    canReadContent: true,
  };
}

/**
 * Valida la integridad de fechas de un `MediaItem`:
 * Prohíbe sustituir `takenAtIso` con `uploadedAtIso` cuando `dateSource === 'unknown'`.
 */
export function validateMediaDateIntegrity(
  item: Pick<MediaItem, 'dateSource' | 'takenAtIso' | 'uploadedAtIso'>,
): { readonly valid: boolean; readonly reason: string | null } {
  if (item.dateSource === 'unknown') {
    if (item.takenAtIso !== null) {
      return {
        valid: false,
        reason:
          'Cuando dateSource es "unknown", takenAtIso debe ser null; prohibido usar uploadedAtIso como fecha falsa de captura.',
      };
    }
    return { valid: true, reason: null };
  }

  if (!item.takenAtIso || Number.isNaN(Date.parse(item.takenAtIso))) {
    return {
      valid: false,
      reason: `Cuando dateSource es "${item.dateSource}", takenAtIso debe contener una fecha ISO válida.`,
    };
  }

  return { valid: true, reason: null };
}

export type { UploadReservation };
