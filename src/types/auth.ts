import type { GoogleDriveProviderId, ProviderId } from './storage';

export type OAuthConnectionStatus =
  'connected' | 'token_expired' | 'reauth_required' | 'disconnected' | 'provider_degraded';

export type CoupleMemberSlot = 'user_1' | 'user_2';

export type PkceChallengeMethod = 'S256';

export const GOOGLE_DRIVE_MINIMAL_SCOPE = 'https://www.googleapis.com/auth/drive.file' as const;

export type OAuthRevocationCause =
  | 'none'
  | 'invalid_grant'
  | 'user_revoked_access'
  | 'google_security_policy_event'
  | 'oauth_testing_7d_limit'
  | 'transient_network_or_5xx';

export interface OAuthPkceContract {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: PkceChallengeMethod;
}

/**
 * Estado efímero de un solo uso para inicio de flujo OAuth 2.0 + PKCE (`S256`).
 * Previene ataques CSRF, fijación de cuenta (account swapping) y reutilización de callbacks.
 */
export interface OAuthSingleUseState {
  readonly stateId: string;
  readonly nonce: string;
  readonly memberSlot: CoupleMemberSlot;
  readonly providerId: GoogleDriveProviderId;
  readonly initiatedByUserId: string;
  readonly expectedGoogleSub: string | null;
  readonly expectedEmail: string | null;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: PkceChallengeMethod;
  readonly issuedAtIso: string;
  readonly expiresAtIso: string;
  readonly consumedAtIso: string | null;
}

export interface OAuthCallbackAssertion {
  readonly state: string;
  readonly code: string;
  readonly codeVerifier: string;
  readonly callbackUserId: string;
  readonly googleSub: string;
  readonly googleEmail: string;
  readonly emailVerified: boolean;
  readonly grantedScopes: readonly string[];
  readonly receivedAtIso: string;
}

export type OAuthCallbackErrorCode =
  | 'state_mismatch'
  | 'state_already_consumed'
  | 'state_expired'
  | 'session_user_mismatch'
  | 'identity_sub_mismatch'
  | 'identity_email_mismatch'
  | 'email_not_verified'
  | 'missing_drive_file_scope'
  | 'invalid_pkce_verifier';

export interface OAuthCallbackValidationResult {
  readonly valid: boolean;
  readonly errorCode: OAuthCallbackErrorCode | null;
  readonly message: string;
}

export interface OAuthAccountLink {
  readonly providerId: GoogleDriveProviderId;
  readonly memberSlot: CoupleMemberSlot;
  readonly ownerUserId: string;
  readonly googleSub: string;
  readonly maskedEmail: string;
  readonly status: OAuthConnectionStatus;
  readonly revocationCause: OAuthRevocationCause;
  readonly grantedScopes: readonly string[];
  readonly lastVerifiedAtIso: string | null;
}

export type ShortLivedTicketPurpose = 'upload_init' | 'upload_complete' | 'media_read';

export interface ShortLivedHmacTicket {
  readonly ticketId: string;
  readonly ownerUserId: string;
  readonly providerId: ProviderId;
  readonly objectKey: string;
  readonly purpose: ShortLivedTicketPurpose;
  readonly expectedByteSize: number | null;
  readonly expectedSha256: string | null;
  readonly issuedAtIso: string;
  readonly expiresAtIso: string;
  readonly hmacSignatureHex: string;
}
