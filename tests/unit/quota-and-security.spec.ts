import { describe, expect, it } from 'vitest';
import {
  GIB_BYTES,
  MIN_DRIVE_PERSONAL_RESERVE_BYTES,
  ZeroBudgetPolicy,
  computeQuotaSnapshot,
  evaluateUploadAdmission,
} from '@/services/storage/quotas/quotaCalculator';
import {
  evaluateLetterPermissions,
  selectProviderForUpload,
  validateMediaDateIntegrity,
  validateOAuthCallbackContract,
} from '@/services/storage/manager';
import {
  auditStorageOrphans,
  evaluateMigrationSourceDeletionSafety,
} from '@/services/storage/migrations';
import {
  ALLOW_ARTIFICIAL_KEEPALIVE_PINGS,
  evaluateDatabaseHealth,
} from '@/services/database/health';
import {
  detectDeviceCapabilities,
  detectVideoRecordingCapabilities,
} from '@/services/metadata/deviceCapabilities';
import {
  REDACTION_MARKERS,
  redactLogPayload,
  redactSensitiveText,
} from '@/services/security/redactor';
import { calculateDaysTogether, formatBytes } from '@/utils/formatters';
import { GOOGLE_DRIVE_MINIMAL_SCOPE } from '@/types';

const MIB_BYTES = 1024 * 1024;

describe('Calculadora de cuotas $0 sin doble conteo (quotaCalculator)', () => {
  it('no duplica aureaCommittedBytes cuando providerReportedUsedBytes de Google Drive ya los incluye', () => {
    const snapshot = computeQuotaSnapshot({
      providerId: 'gdrive_user_1',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 10 * GIB_BYTES,
      aureaCommittedBytes: 4 * GIB_BYTES,
      nowIso: '2026-12-04T12:00:00.000Z',
    });

    // Uso externo real = 10 GiB - 4 GiB = 6 GiB; uso efectivo total = 10 GiB (jamás 14 GiB)
    expect(snapshot.externalUsedBytes).toBe(6 * GIB_BYTES);
    expect(snapshot.effectiveUsedBytes).toBe(10 * GIB_BYTES);
    expect(snapshot.personalReserveBytes).toBe(2 * GIB_BYTES);
    expect(snapshot.safeFreeBytes).toBe(3 * GIB_BYTES);
    expect(snapshot.canAcceptUploads).toBe(true);
    expect(snapshot.blockReasons).toEqual([]);
  });

  it('protege contra subconteo cuando Drive API aún tiene retraso de consistencia frente a commits de ÁUREA', () => {
    const snapshot = computeQuotaSnapshot({
      providerId: 'gdrive_user_2',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 2 * GIB_BYTES,
      aureaCommittedBytes: 5 * GIB_BYTES,
      nowIso: '2026-12-04T12:00:00.000Z',
    });

    expect(snapshot.externalUsedBytes).toBe(0);
    expect(snapshot.effectiveUsedBytes).toBe(5 * GIB_BYTES);
    expect(snapshot.personalReserveBytes).toBe(2 * GIB_BYTES);
    expect(snapshot.safeFreeBytes).toBe(8 * GIB_BYTES);
  });

  it('impone reserva personal mínima obligatoria de 2 GiB en cuentas Google Drive incluso si se solicita menor', () => {
    const underRequestedReserve = computeQuotaSnapshot({
      providerId: 'gdrive_user_1',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 12 * GIB_BYTES,
      aureaCommittedBytes: 3 * GIB_BYTES,
      personalReserveBytes: 512 * MIB_BYTES, // Intento menor a 2 GiB
    });

    expect(underRequestedReserve.personalReserveBytes).toBe(MIN_DRIVE_PERSONAL_RESERVE_BYTES);
    expect(underRequestedReserve.safeFreeBytes).toBe(1 * GIB_BYTES);

    const higherCustomReserve = computeQuotaSnapshot({
      providerId: 'gdrive_user_1',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 10 * GIB_BYTES,
      aureaCommittedBytes: 2 * GIB_BYTES,
      personalReserveBytes: 3 * GIB_BYTES,
    });

    expect(higherCustomReserve.personalReserveBytes).toBe(3 * GIB_BYTES);
    expect(higherCustomReserve.safeFreeBytes).toBe(2 * GIB_BYTES);
  });

  it('descuenta reservas pendientes simultáneas activas e ignora reservas expiradas o liberadas', () => {
    const nowIso = '2026-12-04T15:00:00.000Z';
    const snapshot = computeQuotaSnapshot({
      providerId: 'gdrive_user_1',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 11 * GIB_BYTES,
      aureaCommittedBytes: 4 * GIB_BYTES,
      activeReservations: [
        {
          bytes: 700 * MIB_BYTES,
          status: 'pending',
          expiresAtIso: '2026-12-04T15:15:00.000Z',
        },
        {
          bytes: 800 * MIB_BYTES,
          status: 'pending',
          expiresAtIso: '2026-12-04T15:20:00.000Z',
        },
        {
          bytes: 900 * MIB_BYTES,
          status: 'pending',
          expiresAtIso: '2026-12-04T14:50:00.000Z', // Expirada
        },
        {
          bytes: 500 * MIB_BYTES,
          status: 'released',
          expiresAtIso: '2026-12-04T15:30:00.000Z',
        },
      ],
      nowIso,
    });

    // Libre antes de reservas: 15 GiB - 11 GiB - 2 GiB = 2 GiB (2048 MiB)
    // Reservas activas vigentes: 700 MiB + 800 MiB = 1500 MiB -> quedan 548 MiB seguros
    expect(snapshot.pendingReservationsBytes).toBe(1500 * MIB_BYTES);
    expect(snapshot.safeFreeBytes).toBe(2 * GIB_BYTES - 1500 * MIB_BYTES);

    const fitsAdmission = evaluateUploadAdmission(snapshot, 500 * MIB_BYTES);
    expect(fitsAdmission.allowed).toBe(true);

    const overflowsAdmission = evaluateUploadAdmission(snapshot, 600 * MIB_BYTES);
    expect(overflowsAdmission.allowed).toBe(false);
    expect(overflowsAdmission.blockReasons).toContain('insufficient_safe_free_bytes');
  });

  it('bloquea subidas cuando operationsWindow o transferWindow se agotan', () => {
    const snapshot = computeQuotaSnapshot({
      providerId: 'supabase_thumbs',
      totalLimitBytes: 1 * GIB_BYTES,
      providerReportedUsedBytes: 100 * MIB_BYTES,
      aureaCommittedBytes: 100 * MIB_BYTES,
      operationsWindow: { used: 500, max: 500, windowSeconds: 3600 },
      transferWindow: { used: 95 * MIB_BYTES, max: 100 * MIB_BYTES, windowSeconds: 86_400 },
    });

    expect(snapshot.canAcceptUploads).toBe(false);
    expect(snapshot.blockReasons).toContain('operations_window_exhausted');

    const admission = evaluateUploadAdmission(snapshot, 10 * MIB_BYTES);
    expect(admission.allowed).toBe(false);
    expect(admission.blockReasons).toContain('operations_window_exhausted');
    expect(admission.blockReasons).toContain('transfer_window_exhausted');
  });
});

describe('Política estricta de Presupuesto $0 (ZeroBudgetPolicy & Routing)', () => {
  it('mantiene cloudflare_r2 bloqueado en modo $0 incluso si intentan habilitarlo manualmente', () => {
    const r2Status = ZeroBudgetPolicy.evaluateProvider('cloudflare_r2', {
      enforceZeroBudget: true,
      enableCloudflareR2: true,
      verifiedZeroBudgetProviders: { cloudflare_r2: true },
    });

    expect(r2Status.enabled).toBe(false);
    expect(r2Status.zeroBudgetGuaranteed).toBe(false);
    expect(r2Status.requiresPaymentCard).toBe(true);
    expect(r2Status.blockReason).toBe('zero_budget_card_required');

    const r2Snapshot = computeQuotaSnapshot({
      providerId: 'cloudflare_r2',
      totalLimitBytes: 10 * GIB_BYTES,
      providerReportedUsedBytes: 0,
      aureaCommittedBytes: 0,
      zeroBudgetOptions: { enforceZeroBudget: true, enableCloudflareR2: true },
    });
    expect(r2Snapshot.canAcceptUploads).toBe(false);
    expect(r2Snapshot.blockReasons).toContain('zero_budget_card_required');
  });

  it('mantiene backblaze_b2 deshabilitado hasta verificar explícitamente topes diarios en $0', () => {
    const defaultB2 = ZeroBudgetPolicy.evaluateProvider('backblaze_b2');
    expect(defaultB2.enabled).toBe(false);
    expect(defaultB2.blockReason).toBe('provider_disabled');

    const unverifiedCapsB2 = ZeroBudgetPolicy.evaluateProvider('backblaze_b2', {
      enableBackblazeB2: true,
      backblazeB2DailyCapsVerifiedAtZero: false,
    });
    expect(unverifiedCapsB2.enabled).toBe(false);
    expect(unverifiedCapsB2.blockReason).toBe('b2_daily_caps_unverified');

    const verifiedB2 = ZeroBudgetPolicy.evaluateProvider('backblaze_b2', {
      enableBackblazeB2: true,
      backblazeB2DailyCapsVerifiedAtZero: true,
    });
    expect(verifiedB2.enabled).toBe(true);
    expect(verifiedB2.zeroBudgetGuaranteed).toBe(true);
    expect(verifiedB2.blockReason).toBeNull();
  });

  it('rechaza cualquier proveedor con Cloud Billing vinculado o sin garantía $0 verificada', () => {
    const billedDrive = ZeroBudgetPolicy.evaluateProvider('gdrive_user_1', {
      googleCloudBillingLinked: { gdrive_user_1: true },
    });
    expect(billedDrive.enabled).toBe(false);
    expect(billedDrive.blockReason).toBe('cloud_billing_linked_prohibited');

    const unverifiedSupabase = ZeroBudgetPolicy.evaluateProvider('supabase_thumbs', {
      verifiedZeroBudgetProviders: { supabase_thumbs: false },
    });
    expect(unverifiedSupabase.enabled).toBe(false);
    expect(unverifiedSupabase.blockReason).toBe('zero_budget_unverified');
  });

  it('enruta originales a la cuenta Drive con mayor espacio libre seguro y miniaturas a supabase_thumbs', () => {
    const drive1 = computeQuotaSnapshot({
      providerId: 'gdrive_user_1',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 9 * GIB_BYTES,
      aureaCommittedBytes: 2 * GIB_BYTES,
      oauthStatus: 'connected',
    });
    const drive2 = computeQuotaSnapshot({
      providerId: 'gdrive_user_2',
      totalLimitBytes: 15 * GIB_BYTES,
      providerReportedUsedBytes: 5 * GIB_BYTES,
      aureaCommittedBytes: 1 * GIB_BYTES,
      oauthStatus: 'connected',
    });
    const thumbs = computeQuotaSnapshot({
      providerId: 'supabase_thumbs',
      totalLimitBytes: 1 * GIB_BYTES,
      providerReportedUsedBytes: 100 * MIB_BYTES,
      aureaCommittedBytes: 100 * MIB_BYTES,
    });
    const b2Disabled = computeQuotaSnapshot({
      providerId: 'backblaze_b2',
      totalLimitBytes: 10 * GIB_BYTES,
      providerReportedUsedBytes: 0,
      aureaCommittedBytes: 0,
    });

    const originalDecision = selectProviderForUpload('original_media', 50 * MIB_BYTES, [
      drive1,
      drive2,
      thumbs,
      b2Disabled,
    ]);
    expect(originalDecision.selectedProviderId).toBe('gdrive_user_2');

    const thumbDecision = selectProviderForUpload('thumbnail', 120 * 1024, [
      drive1,
      drive2,
      thumbs,
    ]);
    expect(thumbDecision.selectedProviderId).toBe('supabase_thumbs');
  });
});

describe('Contratos OAuth PKCE, Cartas Selladas, Fechas EXIF, Migraciones y Salud Supabase', () => {
  const validVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk_valid_pkce_43_plus';

  it('valida state de un solo uso, PKCE, identidad esperada y scope drive.file en OAuth callback', () => {
    const baseState = {
      stateId: 'st_998877',
      nonce: 'nonce_abc',
      memberSlot: 'user_1' as const,
      providerId: 'gdrive_user_1' as const,
      initiatedByUserId: 'usr_aurea_1',
      expectedGoogleSub: 'google-sub-111',
      expectedEmail: 'Persona1@Example.com',
      codeChallenge: 'challenge_xyz',
      codeChallengeMethod: 'S256' as const,
      issuedAtIso: '2026-12-04T10:00:00.000Z',
      expiresAtIso: '2026-12-04T10:10:00.000Z',
      consumedAtIso: null,
    };

    const validCallback = {
      state: 'st_998877',
      code: '4/0AdQt8qh...',
      codeVerifier: validVerifier,
      callbackUserId: 'usr_aurea_1',
      googleSub: 'google-sub-111',
      googleEmail: 'persona1@example.com',
      emailVerified: true,
      grantedScopes: ['openid', 'email', GOOGLE_DRIVE_MINIMAL_SCOPE],
      receivedAtIso: '2026-12-04T10:04:00.000Z',
    };

    expect(validateOAuthCallbackContract(baseState, validCallback).valid).toBe(true);

    // Replay de state ya consumido
    expect(
      validateOAuthCallbackContract(
        { ...baseState, consumedAtIso: '2026-12-04T10:02:00.000Z' },
        validCallback,
      ).errorCode,
    ).toBe('state_already_consumed');

    // Suplantación de identidad Google distinta a la ranura esperada
    expect(
      validateOAuthCallbackContract(baseState, {
        ...validCallback,
        googleSub: 'google-sub-intruder',
      }).errorCode,
    ).toBe('identity_sub_mismatch');

    // Falta scope drive.file
    expect(
      validateOAuthCallbackContract(baseState, {
        ...validCallback,
        grantedScopes: ['openid', 'email'],
      }).errorCode,
    ).toBe('missing_drive_file_scope');
  });

  it('bloquea edición y lectura prematura en cartas selladas permitiendo cancelación antes de unlockAtIso', () => {
    const sealedLetter = {
      id: 'ltr_1',
      authorUserId: 'usr_1',
      recipientUserId: 'usr_2',
      title: 'Para nuestro aniversario',
      bodyMarkdown: null,
      attachments: [],
      status: 'sealed' as const,
      unlockAtIso: '2027-06-15T00:00:00.000Z',
      sealedAtIso: '2026-12-04T10:00:00.000Z',
      cancelledAtIso: null,
      unlockedAtIso: null,
      createdAtIso: '2026-12-04T09:30:00.000Z',
      updatedAtIso: '2026-12-04T10:00:00.000Z',
    };

    const beforeUnlockAuthor = evaluateLetterPermissions(
      sealedLetter,
      'usr_1',
      '2026-12-05T00:00:00.000Z',
    );
    expect(beforeUnlockAuthor).toEqual({
      canEditBody: false,
      canModifyAttachments: false,
      canSeal: false,
      canCancel: true,
      canReadContent: false,
    });

    const beforeUnlockRecipient = evaluateLetterPermissions(
      sealedLetter,
      'usr_2',
      '2026-12-05T00:00:00.000Z',
    );
    expect(beforeUnlockRecipient.canReadContent).toBe(false);
    expect(beforeUnlockRecipient.canCancel).toBe(false);

    const afterUnlockRecipient = evaluateLetterPermissions(
      sealedLetter,
      'usr_2',
      '2027-06-15T00:00:01.000Z',
    );
    expect(afterUnlockRecipient.canReadContent).toBe(true);
    expect(afterUnlockRecipient.canEditBody).toBe(false);
  });

  it('prohíbe sustituir fecha desconocida por fecha de subida en MediaItem y protege borrado en migración', () => {
    expect(
      validateMediaDateIntegrity({
        dateSource: 'unknown',
        takenAtIso: '2026-12-04T10:00:00.000Z',
        uploadedAtIso: '2026-12-04T10:00:00.000Z',
      }).valid,
    ).toBe(false);

    expect(
      validateMediaDateIntegrity({
        dateSource: 'unknown',
        takenAtIso: null,
        uploadedAtIso: '2026-12-04T10:00:00.000Z',
      }).valid,
    ).toBe(true);

    const unsafeMigration = evaluateMigrationSourceDeletionSafety({
      migrationId: 'mig_1',
      sourceProviderId: 'gdrive_user_1',
      destinationProviderId: 'gdrive_user_2',
      sourceObjectKey: 'orig/a.jpg',
      destinationObjectKey: 'orig/a.jpg',
      sourceByteSize: 4_000_000,
      destinationByteSize: 4_000_000,
      sourceSha256: 'abc123',
      destinationSha256: 'different999',
      destinationUploadCompleted: true,
      metadataPointerUpdatedInDb: true,
      ownerAuthorizedSourceDeletion: false,
    });
    expect(unsafeMigration.mayDeleteSource).toBe(false);
    expect(unsafeMigration.denialReasons).toContain('sha256_hash_mismatch');
    expect(unsafeMigration.denialReasons).toContain('missing_owner_authorization');

    const orphans = auditStorageOrphans(
      [
        {
          providerId: 'gdrive_user_1',
          objectKey: 'orig/kept.jpg',
          byteSize: 1000,
          observedAtIso: '2026-12-04T10:00:00.000Z',
        },
        {
          providerId: 'gdrive_user_1',
          objectKey: 'orig/orphan.jpg',
          byteSize: 2000,
          observedAtIso: '2026-12-04T10:00:00.000Z',
        },
      ],
      [{ providerId: 'gdrive_user_1', objectKey: 'orig/kept.jpg' }],
    );
    expect(orphans.orphanRemoteObjects).toHaveLength(1);
    expect(orphans.orphanRemoteObjects[0]?.objectKey).toBe('orig/orphan.jpg');
  });

  it('clasifica project_paused y service_unavailable en Supabase sin pings artificiales', () => {
    expect(ALLOW_ARTIFICIAL_KEEPALIVE_PINGS).toBe(false);

    const paused = evaluateDatabaseHealth({
      supabaseUrl: 'https://aurea-prod.supabase.co',
      supabaseAnonKey: 'public-anon-real-format-token',
      httpStatus: 540,
      errorMessage: 'Project is paused due to inactivity',
    });
    expect(paused.status).toBe('project_paused');
    expect(paused.requiresDashboardResume).toBe(true);

    const unavailable = evaluateDatabaseHealth({
      supabaseUrl: 'https://aurea-prod.supabase.co',
      supabaseAnonKey: 'public-anon-real-format-token',
      httpStatus: 503,
      errorMessage: 'Service Unavailable',
    });
    expect(unavailable.status).toBe('service_unavailable');
    expect(unavailable.retryable).toBe(true);
  });
});

describe('Redacción estricta de secretos, tickets HMAC, URIs resumables y correos (redactor)', () => {
  it('redacta tokens OAuth, tickets HMAC, URIs resumables de Drive y correos en texto plano', () => {
    const rawLog = [
      'Upload failed for pareja.secreta@gmail.com',
      'Authorization: Bearer ya29.a0AfB_byC789SecretAccessTokenValue',
      'refresh=1//04secretRefreshTokenValueXYZ',
      'ticket=aurea_tkt_9f8e7d6c5b4a3210hmac',
      'uri=https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=ADPycdvSecretSession987',
    ].join(' | ');

    const sanitized = redactSensitiveText(rawLog);

    expect(sanitized).not.toContain('pareja.secreta@gmail.com');
    expect(sanitized).not.toContain('ya29.a0AfB_byC789SecretAccessTokenValue');
    expect(sanitized).not.toContain('1//04secretRefreshTokenValueXYZ');
    expect(sanitized).not.toContain('aurea_tkt_9f8e7d6c5b4a3210hmac');
    expect(sanitized).not.toContain('ADPycdvSecretSession987');

    expect(sanitized).toContain(REDACTION_MARKERS.EMAIL);
    expect(sanitized).toContain(REDACTION_MARKERS.TOKEN);
    expect(sanitized).toContain(REDACTION_MARKERS.TICKET);
    expect(sanitized).toContain(REDACTION_MARKERS.RESUMABLE_URI);
  });

  it('sanitiza recursivamente objetos anidados, instancias Error y referencias circulares', () => {
    const err = new Error(
      'Callback error for amor@dominio.pe with ?access_token=secret123&sig=hmac999',
    );
    const payload: Record<string, unknown> = {
      access_token: 'ya29.directPropSecret',
      refresh_token: '1//directRefreshSecret',
      hmacSignatureHex: 'deadbeefcafebabe99887766',
      uploadEndpointUri:
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=SecretUploadId',
      googleEmail: 'amor@dominio.pe',
      nested: {
        supabase_service_role_key: 'sb_secret_super_private_service_key',
        safeField: 'album-vacation-2026',
      },
      error: err,
    };
    payload.self = payload;

    const clean = redactLogPayload(payload) as Record<string, unknown>;
    const serialized = JSON.stringify(clean);

    expect(serialized).not.toContain('ya29.directPropSecret');
    expect(serialized).not.toContain('1//directRefreshSecret');
    expect(serialized).not.toContain('deadbeefcafebabe99887766');
    expect(serialized).not.toContain('SecretUploadId');
    expect(serialized).not.toContain('amor@dominio.pe');
    expect(serialized).not.toContain('sb_secret_super_private_service_key');
    expect(serialized).not.toContain('secret123');
    expect(serialized).not.toContain('hmac999');
    expect(serialized).toContain('album-vacation-2026');
    expect(clean.self).toBe('[Circular]');
  });
});

describe('Detección de códecs de video, hashing incremental y formatters', () => {
  it('detecta soporte nativo MP4 (estilo Safari/iOS), WebM (estilo Chromium/Firefox) y fallback FFmpeg.wasm', () => {
    const safariLike = detectVideoRecordingCapabilities({
      isTypeSupported: (mime) => mime.startsWith('video/mp4'),
    });
    expect(safariLike.supportsMp4).toBe(true);
    expect(safariLike.supportsWebm).toBe(false);
    expect(safariLike.preferredContainer).toBe('mp4');
    expect(safariLike.exportStrategy).toBe('native_mp4');

    const firefoxLike = detectVideoRecordingCapabilities({
      isTypeSupported: (mime) => mime === 'video/webm;codecs=vp9,opus' || mime === 'video/webm',
    });
    expect(firefoxLike.supportsMp4).toBe(false);
    expect(firefoxLike.supportsWebm).toBe(true);
    expect(firefoxLike.preferredContainer).toBe('webm');
    expect(firefoxLike.preferredMimeType).toBe('video/webm;codecs=vp9,opus');
    expect(firefoxLike.exportStrategy).toBe('native_webm');

    const unsupportedWebView = detectVideoRecordingCapabilities(null);
    expect(unsupportedWebView.mediaRecorderAvailable).toBe(false);
    expect(unsupportedWebView.exportStrategy).toBe('ffmpeg_wasm_lazy_fallback');
  });

  it('ajusta tamaño de chunk SHA-256 según memoria/CPU del dispositivo y formatea bytes y días juntos', () => {
    const lowEnd = detectDeviceCapabilities({
      navigator: { deviceMemory: 2, hardwareConcurrency: 2 },
      mediaRecorder: { isTypeSupported: () => false },
      hasWebWorker: true,
      hasSubtleCrypto: true,
    });
    expect(lowEnd.memoryTier).toBe('constrained');
    expect(lowEnd.incrementalHashing.chunkSizeBytes).toBe(2 * MIB_BYTES);
    expect(lowEnd.incrementalHashing.useWebWorker).toBe(true);

    const highEnd = detectDeviceCapabilities({
      navigator: { deviceMemory: 16, hardwareConcurrency: 10 },
      mediaRecorder: { isTypeSupported: (mime) => mime.includes('webm') },
      hasWebWorker: true,
      hasSubtleCrypto: true,
    });
    expect(highEnd.memoryTier).toBe('high_capacity');
    expect(highEnd.incrementalHashing.chunkSizeBytes).toBe(16 * MIB_BYTES);

    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2 * GIB_BYTES)).toBe('2 GB');
    expect(formatBytes(2 * GIB_BYTES, { unitSystem: 'iec' })).toBe('2 GiB');
    expect(formatBytes(1536 * MIB_BYTES)).toBe('1.5 GB');

    expect(calculateDaysTogether('2024-01-01', '2024-01-01')).toBe(0);
    expect(calculateDaysTogether('2024-01-01', '2025-01-01')).toBe(366); // 2024 bisiesto
  });
});
