import type { AuthChangeEvent, Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  AVATAR_ALLOWED_MIME_TYPES,
  AVATAR_MAX_BYTES,
  GOOGLE_APP_LOGIN_SCOPES,
  MIN_PASSWORD_LENGTH,
  type AllowedAvatarMimeType,
  type AssuranceLevel,
  type AvatarFileCandidate,
  type AvatarValidationResult,
  type CoupleMemberInfo,
  type CoupleMemberSlot,
  type CoupleSpace,
  type MfaAssuranceState,
  type TotpEnrollmentPayload,
  type TotpFactorSummary,
  type UpdateUserProfileInput,
  type UploadedPrivateAvatarResult,
  type UserProfile,
} from '@/types';
import { evaluateDatabaseHealth, type DatabaseHealthReport } from '@/services/database/health';
import { getSupabaseClient } from '@/services/database/supabaseClient';
import { redactSensitiveText } from '@/services/security/redactor';

export const PRIVATE_AVATARS_BUCKET = 'avatars' as const;
export const AVATAR_SIGNED_URL_TTL_SECONDS = 3600 as const;
const TOTP_SIX_DIGIT_PATTERN = /^\d{6}$/;

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  avatar_storage_object_id: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
}

interface CoupleRow {
  id: string;
  space_name: string;
  anniversary_date: string | null;
  created_at: string;
  updated_at: string;
}

interface CoupleMemberRow {
  id: string;
  couple_id: string;
  user_id: string;
  member_slot: string;
  joined_at: string | null;
}

interface StorageObjectAvatarRow {
  id: string;
  external_object_id: string;
}

export interface AuthActionResult<T = void> {
  readonly ok: boolean;
  readonly data: T | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly healthReport: DatabaseHealthReport;
}

export type CoupleContextResolutionStatus =
  'authenticated' | 'unauthorized_member' | 'database_paused' | 'error';

export interface AuthorizedCoupleContextResult {
  readonly status: CoupleContextResolutionStatus;
  readonly memberSlot: CoupleMemberSlot | null;
  readonly couple: CoupleSpace | null;
  readonly profile: UserProfile | null;
  readonly partnerProfile: UserProfile | null;
  readonly members: readonly CoupleMemberInfo[];
  readonly healthReport: DatabaseHealthReport;
  readonly errorMessage: string | null;
}

function extractErrorDetails(err: unknown): {
  code: string | null;
  message: string;
  httpStatus: number | null;
} {
  if (!err || typeof err !== 'object') {
    return {
      code: null,
      message: typeof err === 'string' ? err : 'Error inesperado de autenticación.',
      httpStatus: null,
    };
  }

  const record = err as Record<string, unknown>;
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof record.error_code === 'string'
        ? record.error_code
        : null;
  const message =
    typeof record.message === 'string'
      ? record.message
      : typeof record.error_description === 'string'
        ? record.error_description
        : 'Operación rechazada por el servicio de autenticación.';
  const httpStatus = typeof record.status === 'number' ? record.status : null;

  return { code, message, httpStatus };
}

function buildHealthFromError(err: unknown): DatabaseHealthReport {
  const details = extractErrorDetails(err);
  return evaluateDatabaseHealth({
    httpStatus: details.httpStatus,
    errorCode: details.code,
    errorMessage: details.message,
  });
}

function normalizeQrDataUrl(rawQr: string): string {
  const trimmed = rawQr.trim();
  if (trimmed.startsWith('data:image/svg+xml')) {
    return trimmed;
  }
  if (trimmed.startsWith('<svg') || trimmed.startsWith('<?xml')) {
    return `data:image/svg+xml;utf-8,${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

function normalizeAssuranceLevel(level: string | null | undefined): AssuranceLevel {
  if (level === 'aal1' || level === 'aal2') {
    return level;
  }
  return null;
}

function isCoupleMemberSlot(value: string | null | undefined): value is CoupleMemberSlot {
  return value === 'user_1' || value === 'user_2';
}

function mapProfileRow(row: ProfileRow, avatarSignedUrl: string | null = null): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    bio: row.bio ?? null,
    avatarStorageObjectId: row.avatar_storage_object_id ?? null,
    avatarSignedUrl,
    createdAtIso: row.created_at,
    updatedAtIso: row.updated_at,
  };
}

function mapCoupleRow(row: CoupleRow): CoupleSpace {
  return {
    id: row.id,
    spaceName: row.space_name,
    anniversaryDate: row.anniversary_date ?? null,
    createdAtIso: row.created_at,
    updatedAtIso: row.updated_at,
  };
}

function resolveDefaultRedirectUrl(pathname: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${pathname}`;
  }
  return `http://localhost:5173${pathname}`;
}

function extensionForAvatarMime(mime: AllowedAvatarMimeType): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
  }
}

async function computeBlobSha256Hex(blob: Blob | AvatarFileCandidate): Promise<string> {
  let buffer: ArrayBuffer;
  if ('arrayBuffer' in blob && typeof blob.arrayBuffer === 'function') {
    buffer = await blob.arrayBuffer();
  } else {
    const candidateName = 'name' in blob && typeof blob.name === 'string' ? blob.name : 'avatar';
    const fallbackBytes = new TextEncoder().encode(`${candidateName}:${blob.type}:${blob.size}`);
    buffer = fallbackBytes.buffer as ArrayBuffer;
  }

  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Valida estrictamente formato MIME (`image/jpeg`, `image/png`, `image/webp`) y peso (`<= 2 MiB`)
 * antes de cualquier subida al bucket privado `avatars`.
 */
export function validateAvatarFile(file: AvatarFileCandidate): AvatarValidationResult {
  if (!file || file.size <= 0) {
    return {
      valid: false,
      errorCode: 'empty_file',
      message: 'Selecciona una imagen válida que no esté vacía.',
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (!(AVATAR_ALLOWED_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
    return {
      valid: false,
      errorCode: 'invalid_mime_type',
      message: 'Formato no permitido. Usa únicamente imágenes JPEG, PNG o WebP.',
    };
  }

  if (file.size > AVATAR_MAX_BYTES) {
    return {
      valid: false,
      errorCode: 'file_too_large',
      message: 'La foto de perfil supera el límite máximo de 2 MB.',
    };
  }

  return {
    valid: true,
    errorCode: null,
    message: 'Archivo de avatar válido.',
  };
}

export interface AureaAuthService {
  isConfigured(): boolean;
  getClient(): SupabaseClient | null;
  getCurrentSession(): Promise<AuthActionResult<{ session: Session | null; user: User | null }>>;
  onAuthStateChange(
    listener: (event: AuthChangeEvent, session: Session | null) => void,
  ): (() => void) | null;
  signInWithPassword(
    email: string,
    password: string,
  ): Promise<AuthActionResult<{ session: Session | null; user: User | null }>>;
  signInWithGoogleAppLogin(redirectTo?: string): Promise<AuthActionResult<{ url: string | null }>>;
  requestPasswordReset(email: string, redirectTo?: string): Promise<AuthActionResult<void>>;
  updateUserPassword(newPassword: string): Promise<AuthActionResult<{ user: User | null }>>;
  signOutSession(scope?: 'global' | 'local'): Promise<AuthActionResult<void>>;
  getMfaState(): Promise<AuthActionResult<MfaAssuranceState>>;
  enrollTotpFactor(friendlyName?: string): Promise<AuthActionResult<TotpEnrollmentPayload>>;
  verifyTotpFactor(factorId: string, code: string): Promise<AuthActionResult<void>>;
  challengeAndVerifyTotp(factorId: string, code: string): Promise<AuthActionResult<void>>;
  unenrollTotpFactor(factorId: string): Promise<AuthActionResult<{ id: string }>>;
  loadAuthorizedCoupleContext(userId: string): Promise<AuthorizedCoupleContextResult>;
  updateUserProfile(input: UpdateUserProfileInput): Promise<AuthActionResult<UserProfile>>;
  validateAvatarFile(file: AvatarFileCandidate): AvatarValidationResult;
  uploadPrivateAvatar(
    userId: string,
    coupleId: string,
    file: Blob & AvatarFileCandidate,
  ): Promise<AuthActionResult<UploadedPrivateAvatarResult>>;
}

export function createAuthService(injectedClient?: SupabaseClient | null): AureaAuthService {
  const resolveClient = (): SupabaseClient | null =>
    injectedClient !== undefined ? injectedClient : getSupabaseClient();

  function unconfiguredResult<T>(): AuthActionResult<T> {
    const health = evaluateDatabaseHealth({ supabaseUrl: '', supabaseAnonKey: '' });
    return {
      ok: false,
      data: null,
      errorCode: 'supabase_unconfigured',
      errorMessage:
        'Variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY no configuradas en este entorno local.',
      healthReport: health,
    };
  }

  async function signOutSession(
    scope: 'global' | 'local' = 'global',
  ): Promise<AuthActionResult<void>> {
    const client = resolveClient();
    if (!client) {
      return unconfiguredResult();
    }

    const { error } = await client.auth.signOut({ scope });
    if (error) {
      const health = buildHealthFromError(error);
      return {
        ok: false,
        data: null,
        errorCode: error.code ?? 'signout_failed',
        errorMessage: redactSensitiveText(error.message),
        healthReport: health,
      };
    }

    return {
      ok: true,
      data: undefined,
      errorCode: null,
      errorMessage: null,
      healthReport: evaluateDatabaseHealth({}),
    };
  }

  async function resolveAvatarSignedUrls(
    client: SupabaseClient,
    profileRows: readonly ProfileRow[],
  ): Promise<Map<string, string>> {
    const urlByObjectId = new Map<string, string>();
    const objectIds = profileRows
      .map((row) => row.avatar_storage_object_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    if (objectIds.length === 0 || !client.storage) {
      return urlByObjectId;
    }

    const { data: objectsData, error: objectsError } = await client
      .from('storage_objects')
      .select('id, external_object_id')
      .in('id', objectIds);

    if (objectsError || !Array.isArray(objectsData)) {
      return urlByObjectId;
    }

    for (const entry of objectsData as StorageObjectAvatarRow[]) {
      if (!entry.external_object_id) {
        continue;
      }
      const { data: signedData, error: signedError } = await client.storage
        .from(PRIVATE_AVATARS_BUCKET)
        .createSignedUrl(entry.external_object_id, AVATAR_SIGNED_URL_TTL_SECONDS);

      if (!signedError && signedData?.signedUrl) {
        urlByObjectId.set(entry.id, signedData.signedUrl);
      }
    }

    return urlByObjectId;
  }

  return {
    isConfigured(): boolean {
      return resolveClient() !== null;
    },

    getClient(): SupabaseClient | null {
      return resolveClient();
    },

    async getCurrentSession() {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const { data, error } = await client.auth.getSession();
      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error.code ?? 'session_error'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: {
          session: data.session ?? null,
          user: data.session?.user ?? null,
        },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    onAuthStateChange(listener) {
      const client = resolveClient();
      if (!client) {
        return null;
      }

      const { data } = client.auth.onAuthStateChange((event, session) => {
        listener(event, session);
      });

      return () => {
        data.subscription.unsubscribe();
      };
    },

    async signInWithPassword(email: string, password: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !password) {
        return {
          ok: false,
          data: null,
          errorCode: 'missing_credentials',
          errorMessage: 'Ingresa tu correo autorizado y contraseña.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error.code ?? 'invalid_credentials'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: {
          session: data.session ?? null,
          user: data.user ?? data.session?.user ?? null,
        },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async signInWithGoogleAppLogin(redirectTo?: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const resolvedRedirect = redirectTo ?? resolveDefaultRedirectUrl('/inicio');

      // Garantía arquitectónica inquebrantable: el login de identidad jamás pide `drive.file`.
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: resolvedRedirect,
          scopes: GOOGLE_APP_LOGIN_SCOPES,
        },
      });

      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused' ? 'database_paused' : (error.code ?? 'oauth_error'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: { url: data?.url ?? null },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async requestPasswordReset(email: string, redirectTo?: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        return {
          ok: false,
          data: null,
          errorCode: 'invalid_email',
          errorMessage: 'Ingresa un correo electrónico válido.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const resolvedRedirect = redirectTo ?? resolveDefaultRedirectUrl('/recuperar-clave');
      const { error } = await client.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: resolvedRedirect,
      });

      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error.code ?? 'password_reset_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: undefined,
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async updateUserPassword(newPassword: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        return {
          ok: false,
          data: null,
          errorCode: 'password_too_short',
          errorMessage: `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const { data, error } = await client.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error.code ?? 'password_update_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: { user: data.user ?? null },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    signOutSession,

    async getMfaState() {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const [aalResponse, factorsResponse] = await Promise.all([
        client.auth.mfa.getAuthenticatorAssuranceLevel(),
        client.auth.mfa.listFactors(),
      ]);

      if (aalResponse.error) {
        const health = buildHealthFromError(aalResponse.error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (aalResponse.error.code ?? 'mfa_aal_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(aalResponse.error.message),
          healthReport: health,
        };
      }

      if (factorsResponse.error) {
        const health = buildHealthFromError(factorsResponse.error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (factorsResponse.error.code ?? 'mfa_factors_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(factorsResponse.error.message),
          healthReport: health,
        };
      }

      const currentLevel = normalizeAssuranceLevel(aalResponse.data?.currentLevel);
      const nextLevel = normalizeAssuranceLevel(aalResponse.data?.nextLevel);

      const rawAll = factorsResponse.data?.all ?? factorsResponse.data?.totp ?? [];
      const totpFactors: TotpFactorSummary[] = rawAll
        .filter((factor) => factor.factor_type === 'totp')
        .map((factor) => ({
          id: factor.id,
          friendlyName: factor.friendly_name ?? 'Autenticador ÁUREA',
          factorType: 'totp',
          status: factor.status === 'verified' ? 'verified' : 'unverified',
          createdAtIso: factor.created_at,
          updatedAtIso: factor.updated_at,
        }));

      const verifiedFactors = totpFactors.filter((factor) => factor.status === 'verified');
      const unverifiedFactors = totpFactors.filter((factor) => factor.status === 'unverified');
      const requiresMfaChallenge =
        verifiedFactors.length > 0 &&
        currentLevel !== 'aal2' &&
        (nextLevel === 'aal2' || currentLevel === 'aal1');

      return {
        ok: true,
        data: {
          currentLevel,
          nextLevel,
          verifiedFactors,
          unverifiedFactors,
          requiresMfaChallenge,
        },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async enrollTotpFactor(friendlyName = 'ÁUREA · Archivo Privado') {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const { data, error } = await client.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: friendlyName.trim() || 'ÁUREA · Archivo Privado',
      });

      if (error || !data) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode: error?.code ?? 'mfa_enroll_failed',
          errorMessage: redactSensitiveText(
            error?.message ?? 'No se pudo iniciar el enrolamiento 2FA.',
          ),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: {
          factorId: data.id,
          friendlyName: data.friendly_name ?? friendlyName,
          qrCodeDataUrl: normalizeQrDataUrl(data.totp.qr_code),
          secret: data.totp.secret,
          uri: data.totp.uri,
        },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async verifyTotpFactor(factorId: string, code: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const cleanCode = code.replace(/\s+/g, '');
      if (!TOTP_SIX_DIGIT_PATTERN.test(cleanCode)) {
        return {
          ok: false,
          data: null,
          errorCode: 'invalid_totp_format',
          errorMessage: 'Ingresa el código numérico exacto de 6 dígitos.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const challengeRes = await client.auth.mfa.challenge({ factorId });
      if (challengeRes.error || !challengeRes.data) {
        const health = buildHealthFromError(challengeRes.error);
        return {
          ok: false,
          data: null,
          errorCode: challengeRes.error?.code ?? 'mfa_challenge_failed',
          errorMessage: redactSensitiveText(
            challengeRes.error?.message ?? 'No se pudo generar el desafío TOTP.',
          ),
          healthReport: health,
        };
      }

      const verifyRes = await client.auth.mfa.verify({
        factorId,
        challengeId: challengeRes.data.id,
        code: cleanCode,
      });

      if (verifyRes.error) {
        const health = buildHealthFromError(verifyRes.error);
        return {
          ok: false,
          data: null,
          errorCode: verifyRes.error.code ?? 'mfa_verification_failed',
          errorMessage: redactSensitiveText(verifyRes.error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: undefined,
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async challengeAndVerifyTotp(factorId: string, code: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const cleanCode = code.replace(/\s+/g, '');
      if (!TOTP_SIX_DIGIT_PATTERN.test(cleanCode)) {
        return {
          ok: false,
          data: null,
          errorCode: 'invalid_totp_format',
          errorMessage: 'Ingresa el código TOTP de 6 dígitos generado por tu autenticador.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const { error } = await client.auth.mfa.challengeAndVerify({
        factorId,
        code: cleanCode,
      });

      if (error) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error.code ?? 'mfa_verification_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error.message),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: undefined,
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async unenrollTotpFactor(factorId: string) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const { data, error } = await client.auth.mfa.unenroll({ factorId });
      if (error || !data) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode: error?.code ?? 'mfa_unenroll_failed',
          errorMessage: redactSensitiveText(
            error?.message ?? 'No se pudo desactivar el factor 2FA.',
          ),
          healthReport: health,
        };
      }

      return {
        ok: true,
        data: { id: data.id },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    async loadAuthorizedCoupleContext(userId: string): Promise<AuthorizedCoupleContextResult> {
      const client = resolveClient();
      if (!client) {
        const health = evaluateDatabaseHealth({ supabaseUrl: '', supabaseAnonKey: '' });
        return {
          status: 'error',
          memberSlot: null,
          couple: null,
          profile: null,
          partnerProfile: null,
          members: [],
          healthReport: health,
          errorMessage: health.summary,
        };
      }

      const membershipRes = await client
        .from('couple_members')
        .select('id, couple_id, user_id, member_slot, joined_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (membershipRes.error) {
        const health = buildHealthFromError(membershipRes.error);
        if (health.status === 'project_paused') {
          return {
            status: 'database_paused',
            memberSlot: null,
            couple: null,
            profile: null,
            partnerProfile: null,
            members: [],
            healthReport: health,
            errorMessage: health.summary,
          };
        }

        return {
          status: 'error',
          memberSlot: null,
          couple: null,
          profile: null,
          partnerProfile: null,
          members: [],
          healthReport: health,
          errorMessage: redactSensitiveText(membershipRes.error.message),
        };
      }

      const membership = membershipRes.data as CoupleMemberRow | null;
      if (!membership || !isCoupleMemberSlot(membership.member_slot)) {
        // Invariante estricto de 2 personas: revoca de inmediato cualquier 3ra sesión ajena.
        await signOutSession('global');
        return {
          status: 'unauthorized_member',
          memberSlot: null,
          couple: null,
          profile: null,
          partnerProfile: null,
          members: [],
          healthReport: evaluateDatabaseHealth({}),
          errorMessage:
            'Acceso denegado: esta cuenta no pertenece al espacio privado de 2 miembros autorizados. La sesión fue revocada.',
        };
      }

      const coupleId = membership.couple_id;
      const memberSlot: CoupleMemberSlot = membership.member_slot;

      const [coupleRes, coupleMembersRes] = await Promise.all([
        client
          .from('couples')
          .select('id, space_name, anniversary_date, created_at, updated_at')
          .eq('id', coupleId)
          .maybeSingle(),
        client
          .from('couple_members')
          .select('id, couple_id, user_id, member_slot, joined_at')
          .eq('couple_id', coupleId),
      ]);

      const subError = coupleRes.error ?? coupleMembersRes.error;
      if (subError) {
        const health = buildHealthFromError(subError);
        if (health.status === 'project_paused') {
          return {
            status: 'database_paused',
            memberSlot: null,
            couple: null,
            profile: null,
            partnerProfile: null,
            members: [],
            healthReport: health,
            errorMessage: health.summary,
          };
        }

        return {
          status: 'error',
          memberSlot: null,
          couple: null,
          profile: null,
          partnerProfile: null,
          members: [],
          healthReport: health,
          errorMessage: redactSensitiveText(subError.message),
        };
      }

      const rawMembers: CoupleMemberRow[] =
        Array.isArray(coupleMembersRes.data) && coupleMembersRes.data.length > 0
          ? (coupleMembersRes.data as CoupleMemberRow[])
          : [membership];

      const memberUserIds = Array.from(new Set(rawMembers.map((m) => m.user_id)));
      const profilesRes = await client
        .from('profiles')
        .select('id, email, display_name, avatar_storage_object_id, bio, created_at, updated_at')
        .in('id', memberUserIds);

      if (profilesRes.error) {
        const health = buildHealthFromError(profilesRes.error);
        if (health.status === 'project_paused') {
          return {
            status: 'database_paused',
            memberSlot: null,
            couple: null,
            profile: null,
            partnerProfile: null,
            members: [],
            healthReport: health,
            errorMessage: health.summary,
          };
        }

        return {
          status: 'error',
          memberSlot: null,
          couple: null,
          profile: null,
          partnerProfile: null,
          members: [],
          healthReport: health,
          errorMessage: redactSensitiveText(profilesRes.error.message),
        };
      }

      const profileRows = (profilesRes.data ?? []) as ProfileRow[];
      const signedAvatarUrls = await resolveAvatarSignedUrls(client, profileRows);

      const profileById = new Map<string, UserProfile>();
      for (const row of profileRows) {
        const avatarUrl = row.avatar_storage_object_id
          ? (signedAvatarUrls.get(row.avatar_storage_object_id) ?? null)
          : null;
        profileById.set(row.id, mapProfileRow(row, avatarUrl));
      }

      const orderedMembers: CoupleMemberInfo[] = rawMembers
        .filter((row): row is CoupleMemberRow & { member_slot: CoupleMemberSlot } =>
          isCoupleMemberSlot(row.member_slot),
        )
        .sort((a, b) => a.member_slot.localeCompare(b.member_slot))
        .map((row) => ({
          id: row.id,
          coupleId: row.couple_id,
          userId: row.user_id,
          memberSlot: row.member_slot,
          joinedAtIso: row.joined_at ?? null,
          profile: profileById.get(row.user_id) ?? null,
        }));

      const currentProfile = profileById.get(userId) ?? null;
      const partnerEntry = orderedMembers.find((entry) => entry.userId !== userId) ?? null;
      const couple = coupleRes.data ? mapCoupleRow(coupleRes.data as CoupleRow) : null;

      return {
        status: 'authenticated',
        memberSlot,
        couple,
        profile: currentProfile,
        partnerProfile: partnerEntry?.profile ?? null,
        members: orderedMembers,
        healthReport: evaluateDatabaseHealth({}),
        errorMessage: null,
      };
    },

    async updateUserProfile(input: UpdateUserProfileInput) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const trimmedName = input.displayName.trim();
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        return {
          ok: false,
          data: null,
          errorCode: 'invalid_display_name',
          errorMessage: 'El nombre visible debe tener entre 2 y 80 caracteres.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const normalizedBio = input.bio ? input.bio.trim() : null;
      if (normalizedBio && normalizedBio.length > 280) {
        return {
          ok: false,
          data: null,
          errorCode: 'bio_too_long',
          errorMessage: 'La biografía editorial admite un máximo de 280 caracteres.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      let targetUserId = input.userId;
      if (!targetUserId) {
        const sessionRes = await client.auth.getSession();
        targetUserId = sessionRes.data.session?.user?.id;
      }

      if (!targetUserId) {
        return {
          ok: false,
          data: null,
          errorCode: 'unauthenticated',
          errorMessage: 'No hay una sesión activa para actualizar el perfil.',
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const { data, error } = await client
        .from('profiles')
        .update({
          display_name: trimmedName,
          bio: normalizedBio,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetUserId)
        .select('id, email, display_name, avatar_storage_object_id, bio, created_at, updated_at')
        .single();

      if (error || !data) {
        const health = buildHealthFromError(error);
        return {
          ok: false,
          data: null,
          errorCode:
            health.status === 'project_paused'
              ? 'database_paused'
              : (error?.code ?? 'profile_update_failed'),
          errorMessage:
            health.status === 'project_paused'
              ? health.summary
              : redactSensitiveText(error?.message ?? 'No se pudo actualizar el perfil.'),
          healthReport: health,
        };
      }

      const row = data as ProfileRow;
      const signedMap = await resolveAvatarSignedUrls(client, [row]);
      const signedUrl = row.avatar_storage_object_id
        ? (signedMap.get(row.avatar_storage_object_id) ?? null)
        : null;

      return {
        ok: true,
        data: mapProfileRow(row, signedUrl),
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },

    validateAvatarFile,

    async uploadPrivateAvatar(userId: string, coupleId: string, file: Blob & AvatarFileCandidate) {
      const client = resolveClient();
      if (!client) {
        return unconfiguredResult();
      }

      const validation = validateAvatarFile(file);
      if (!validation.valid) {
        return {
          ok: false,
          data: null,
          errorCode: validation.errorCode,
          errorMessage: validation.message,
          healthReport: evaluateDatabaseHealth({}),
        };
      }

      const normalizedMime = file.type.trim().toLowerCase() as AllowedAvatarMimeType;
      const ext = extensionForAvatarMime(normalizedMime);
      const sha256Hash = await computeBlobSha256Hex(file);
      const objectPath = `${coupleId}/${userId}/avatar-${sha256Hash.slice(0, 12)}.${ext}`;

      const uploadRes = await client.storage.from(PRIVATE_AVATARS_BUCKET).upload(objectPath, file, {
        contentType: normalizedMime,
        upsert: true,
        cacheControl: '3600',
      });

      if (uploadRes.error) {
        const health = buildHealthFromError(uploadRes.error);
        return {
          ok: false,
          data: null,
          errorCode: 'avatar_upload_failed',
          errorMessage: redactSensitiveText(uploadRes.error.message),
          healthReport: health,
        };
      }

      // Bucket privado: jamás usamos `getPublicUrl`; solo URL firmada temporal (`createSignedUrl`).
      const signedRes = await client.storage
        .from(PRIVATE_AVATARS_BUCKET)
        .createSignedUrl(objectPath, AVATAR_SIGNED_URL_TTL_SECONDS);

      if (signedRes.error || !signedRes.data?.signedUrl) {
        const health = buildHealthFromError(signedRes.error);
        return {
          ok: false,
          data: null,
          errorCode: 'avatar_signed_url_failed',
          errorMessage: redactSensitiveText(
            signedRes.error?.message ?? 'No se pudo emitir la URL privada temporal del avatar.',
          ),
          healthReport: health,
        };
      }

      let storageObjectId: string | null = null;
      if (typeof client.from === 'function') {
        const generatedObjectId = crypto.randomUUID();
        const objectInsert = await client
          .from('storage_objects')
          .insert({
            id: generatedObjectId,
            couple_id: coupleId,
            provider_id: 'supabase_thumbs',
            object_role: 'avatar',
            external_object_id: objectPath,
            logical_path: `/avatars/${objectPath}`,
            size_bytes: file.size,
            sha256_hash: sha256Hash,
          })
          .select('id')
          .maybeSingle();

        if (!objectInsert.error && objectInsert.data) {
          storageObjectId = (objectInsert.data as { id: string }).id;
          await client
            .from('profiles')
            .update({
              avatar_storage_object_id: storageObjectId,
              updated_at: new Date().toISOString(),
            })
            .eq('id', userId);
        }
      }

      return {
        ok: true,
        data: {
          storageObjectId,
          objectPath,
          signedUrl: signedRes.data.signedUrl,
          expiresInSeconds: AVATAR_SIGNED_URL_TTL_SECONDS,
          sha256Hash,
        },
        errorCode: null,
        errorMessage: null,
        healthReport: evaluateDatabaseHealth({}),
      };
    },
  };
}

export const authService: AureaAuthService = createAuthService();
