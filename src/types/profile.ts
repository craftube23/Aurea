import type { CoupleMemberSlot } from './auth';

export type AssuranceLevel = 'aal1' | 'aal2' | null;

export type AuthWorkspaceStatus =
  | 'initializing'
  | 'unconfigured'
  | 'unauthenticated'
  | 'mfa_required'
  | 'authenticated'
  | 'unauthorized_member'
  | 'database_paused';

/**
 * Scopes estrictamente limitados para inicio de sesión opcional en la app con Google.
 * JAMÁS incluye `drive.file`: la identidad de acceso a ÁUREA es 100 % independiente
 * de la vinculación futura de almacenamiento en Google Drive (Fase 4).
 */
export const GOOGLE_APP_LOGIN_SCOPES = 'openid email profile' as const;

export const MIN_PASSWORD_LENGTH = 12 as const;

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB

export const AVATAR_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type AllowedAvatarMimeType = (typeof AVATAR_ALLOWED_MIME_TYPES)[number];

export interface UserProfile {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly avatarStorageObjectId: string | null;
  readonly avatarSignedUrl: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface CoupleSpace {
  readonly id: string;
  readonly spaceName: string;
  readonly anniversaryDate: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface CoupleMemberInfo {
  readonly id: string;
  readonly coupleId: string;
  readonly userId: string;
  readonly memberSlot: CoupleMemberSlot;
  readonly joinedAtIso: string | null;
  readonly profile: UserProfile | null;
}

export interface TotpFactorSummary {
  readonly id: string;
  readonly friendlyName: string;
  readonly factorType: 'totp';
  readonly status: 'verified' | 'unverified';
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface TotpEnrollmentPayload {
  readonly factorId: string;
  readonly friendlyName: string;
  readonly qrCodeDataUrl: string;
  readonly secret: string;
  readonly uri: string;
}

export interface MfaAssuranceState {
  readonly currentLevel: AssuranceLevel;
  readonly nextLevel: AssuranceLevel;
  readonly verifiedFactors: readonly TotpFactorSummary[];
  readonly unverifiedFactors: readonly TotpFactorSummary[];
  readonly requiresMfaChallenge: boolean;
}

export type AvatarValidationErrorCode = 'empty_file' | 'invalid_mime_type' | 'file_too_large';

export interface AvatarFileCandidate {
  readonly name?: string;
  readonly type: string;
  readonly size: number;
}

export interface AvatarValidationResult {
  readonly valid: boolean;
  readonly errorCode: AvatarValidationErrorCode | null;
  readonly message: string;
}

export interface UpdateUserProfileInput {
  readonly userId?: string;
  readonly displayName: string;
  readonly bio: string | null;
}

export interface UploadedPrivateAvatarResult {
  readonly storageObjectId: string | null;
  readonly objectPath: string;
  readonly signedUrl: string;
  readonly expiresInSeconds: number;
  readonly sha256Hash: string;
}
