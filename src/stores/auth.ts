import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import type { Session, User } from '@supabase/supabase-js';
import type {
  AssuranceLevel,
  AuthWorkspaceStatus,
  AvatarFileCandidate,
  CoupleMemberInfo,
  CoupleMemberSlot,
  CoupleSpace,
  TotpEnrollmentPayload,
  TotpFactorSummary,
  UpdateUserProfileInput,
  UploadedPrivateAvatarResult,
  UserProfile,
} from '@/types';
import { evaluateDatabaseHealth, type DatabaseHealthReport } from '@/services/database/health';
import {
  authService as defaultAuthService,
  type AuthActionResult,
  type AureaAuthService,
} from '@/services/auth';

export const useAuthStore = defineStore('auth', () => {
  const serviceRef = shallowRef<AureaAuthService>(defaultAuthService);

  const status = ref<AuthWorkspaceStatus>(
    defaultAuthService.isConfigured() ? 'initializing' : 'unconfigured',
  );
  const session = shallowRef<Session | null>(null);
  const user = shallowRef<User | null>(null);
  const profile = ref<UserProfile | null>(null);
  const partnerProfile = ref<UserProfile | null>(null);
  const couple = ref<CoupleSpace | null>(null);
  const members = ref<readonly CoupleMemberInfo[]>([]);
  const memberSlot = ref<CoupleMemberSlot | null>(null);

  const assuranceLevel = ref<AssuranceLevel>(null);
  const nextAssuranceLevel = ref<AssuranceLevel>(null);
  const verifiedTotpFactors = ref<readonly TotpFactorSummary[]>([]);
  const unverifiedTotpFactors = ref<readonly TotpFactorSummary[]>([]);
  const pendingEnrollment = ref<TotpEnrollmentPayload | null>(null);

  const healthReport = ref<DatabaseHealthReport>(
    defaultAuthService.isConfigured()
      ? evaluateDatabaseHealth({})
      : evaluateDatabaseHealth({ supabaseUrl: '', supabaseAnonKey: '' }),
  );
  const errorMessage = ref<string | null>(null);
  const isRecoverySession = ref<boolean>(false);
  const isLoading = ref<boolean>(false);

  let unsubscribeAuthListener: (() => void) | null = null;
  let initPromise: Promise<AuthWorkspaceStatus> | null = null;

  const isConfigured = computed<boolean>(() => serviceRef.value.isConfigured());
  const isAuthenticated = computed<boolean>(() => status.value === 'authenticated');
  const requiresMfaChallenge = computed<boolean>(() => status.value === 'mfa_required');
  const hasVerifiedTotp = computed<boolean>(() => verifiedTotpFactors.value.length > 0);
  const isDatabasePaused = computed<boolean>(
    () => status.value === 'database_paused' || healthReport.value.status === 'project_paused',
  );
  const primaryTotpFactor = computed<TotpFactorSummary | null>(
    () => verifiedTotpFactors.value[0] ?? null,
  );

  function clearMemberContext(): void {
    session.value = null;
    user.value = null;
    profile.value = null;
    partnerProfile.value = null;
    couple.value = null;
    members.value = [];
    memberSlot.value = null;
    assuranceLevel.value = null;
    nextAssuranceLevel.value = null;
    verifiedTotpFactors.value = [];
    unverifiedTotpFactors.value = [];
    pendingEnrollment.value = null;
  }

  function attachAuthListener(): void {
    if (unsubscribeAuthListener || !serviceRef.value.isConfigured()) {
      return;
    }

    unsubscribeAuthListener = serviceRef.value.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        isRecoverySession.value = true;
        session.value = nextSession;
        user.value = nextSession?.user ?? null;
        return;
      }

      if (event === 'SIGNED_OUT') {
        clearMemberContext();
        isRecoverySession.value = false;
        // Conserva estados diagnósticos críticos tras revocar una 3ra cuenta no autorizada.
        if (status.value !== 'unauthorized_member' && status.value !== 'database_paused') {
          status.value = serviceRef.value.isConfigured() ? 'unauthenticated' : 'unconfigured';
        }
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        session.value = nextSession;
        user.value = nextSession?.user ?? user.value;
      }
    });
  }

  function setAuthService(customService: AureaAuthService): void {
    if (unsubscribeAuthListener) {
      unsubscribeAuthListener();
      unsubscribeAuthListener = null;
    }
    initPromise = null;
    serviceRef.value = customService;
    clearMemberContext();
    errorMessage.value = null;
    isRecoverySession.value = false;

    if (customService.isConfigured()) {
      status.value = 'initializing';
      healthReport.value = evaluateDatabaseHealth({});
    } else {
      status.value = 'unconfigured';
      healthReport.value = evaluateDatabaseHealth({ supabaseUrl: '', supabaseAnonKey: '' });
    }
  }

  async function refreshMfaState(): Promise<boolean> {
    const mfaRes = await serviceRef.value.getMfaState();
    healthReport.value = mfaRes.healthReport;

    if (!mfaRes.ok || !mfaRes.data) {
      if (mfaRes.healthReport.status === 'project_paused') {
        status.value = 'database_paused';
        errorMessage.value = mfaRes.errorMessage;
      }
      return false;
    }

    assuranceLevel.value = mfaRes.data.currentLevel;
    nextAssuranceLevel.value = mfaRes.data.nextLevel;
    verifiedTotpFactors.value = mfaRes.data.verifiedFactors;
    unverifiedTotpFactors.value = mfaRes.data.unverifiedFactors;
    return mfaRes.data.requiresMfaChallenge;
  }

  async function hydrateAuthenticatedUser(
    authUser: User,
    authSession: Session | null,
  ): Promise<AuthWorkspaceStatus> {
    const coupleCtx = await serviceRef.value.loadAuthorizedCoupleContext(authUser.id);
    healthReport.value = coupleCtx.healthReport;

    if (coupleCtx.status === 'unauthorized_member') {
      clearMemberContext();
      status.value = 'unauthorized_member';
      errorMessage.value = coupleCtx.errorMessage;
      return 'unauthorized_member';
    }

    if (coupleCtx.status === 'database_paused') {
      clearMemberContext();
      status.value = 'database_paused';
      errorMessage.value = coupleCtx.errorMessage;
      return 'database_paused';
    }

    if (coupleCtx.status === 'error') {
      clearMemberContext();
      status.value = 'unauthenticated';
      errorMessage.value = coupleCtx.errorMessage;
      return 'unauthenticated';
    }

    session.value = authSession;
    user.value = authUser;
    couple.value = coupleCtx.couple;
    profile.value = coupleCtx.profile;
    partnerProfile.value = coupleCtx.partnerProfile;
    members.value = coupleCtx.members;
    memberSlot.value = coupleCtx.memberSlot;

    const mfaChallengeNeeded = await refreshMfaState();
    if (status.value === 'database_paused') {
      return 'database_paused';
    }

    if (mfaChallengeNeeded) {
      status.value = 'mfa_required';
      errorMessage.value = null;
      return 'mfa_required';
    }

    status.value = 'authenticated';
    errorMessage.value = null;
    return 'authenticated';
  }

  async function initialize(): Promise<AuthWorkspaceStatus> {
    if (!serviceRef.value.isConfigured()) {
      clearMemberContext();
      status.value = 'unconfigured';
      healthReport.value = evaluateDatabaseHealth({ supabaseUrl: '', supabaseAnonKey: '' });
      return 'unconfigured';
    }

    if (initPromise) {
      return initPromise;
    }

    initPromise = (async () => {
      isLoading.value = true;
      try {
        attachAuthListener();
        const sessionRes = await serviceRef.value.getCurrentSession();
        healthReport.value = sessionRes.healthReport;

        if (!sessionRes.ok) {
          clearMemberContext();
          if (sessionRes.healthReport.status === 'project_paused') {
            status.value = 'database_paused';
            errorMessage.value = sessionRes.errorMessage;
            return 'database_paused';
          }
          status.value = 'unauthenticated';
          errorMessage.value = sessionRes.errorMessage;
          return 'unauthenticated';
        }

        if (!sessionRes.data?.user) {
          clearMemberContext();
          status.value = 'unauthenticated';
          errorMessage.value = null;
          return 'unauthenticated';
        }

        return await hydrateAuthenticatedUser(sessionRes.data.user, sessionRes.data.session);
      } finally {
        isLoading.value = false;
        initPromise = null;
      }
    })();

    return initPromise;
  }

  async function signInWithPassword(
    email: string,
    password: string,
  ): Promise<{ ok: boolean; status: AuthWorkspaceStatus; errorMessage: string | null }> {
    if (!serviceRef.value.isConfigured()) {
      status.value = 'unconfigured';
      return {
        ok: false,
        status: 'unconfigured',
        errorMessage:
          'Entorno local sin conexión a Supabase. Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local.',
      };
    }

    isLoading.value = true;
    errorMessage.value = null;

    try {
      attachAuthListener();
      const loginRes = await serviceRef.value.signInWithPassword(email, password);
      healthReport.value = loginRes.healthReport;

      if (!loginRes.ok || !loginRes.data?.user) {
        if (loginRes.healthReport.status === 'project_paused') {
          status.value = 'database_paused';
        } else if (status.value !== 'unconfigured') {
          status.value = 'unauthenticated';
        }
        errorMessage.value = loginRes.errorMessage;
        return {
          ok: false,
          status: status.value,
          errorMessage: loginRes.errorMessage,
        };
      }

      const nextStatus = await hydrateAuthenticatedUser(loginRes.data.user, loginRes.data.session);
      const succeeded = nextStatus === 'authenticated' || nextStatus === 'mfa_required';

      return {
        ok: succeeded,
        status: nextStatus,
        errorMessage: errorMessage.value,
      };
    } finally {
      isLoading.value = false;
    }
  }

  async function signInWithGoogle(
    redirectTo?: string,
  ): Promise<AuthActionResult<{ url: string | null }>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.signInWithGoogleAppLogin(redirectTo);
      healthReport.value = res.healthReport;
      if (!res.ok) {
        if (res.healthReport.status === 'project_paused') {
          status.value = 'database_paused';
        }
        errorMessage.value = res.errorMessage;
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function requestPasswordReset(
    email: string,
    redirectTo?: string,
  ): Promise<AuthActionResult<void>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.requestPasswordReset(email, redirectTo);
      healthReport.value = res.healthReport;
      if (!res.ok) {
        if (res.healthReport.status === 'project_paused') {
          status.value = 'database_paused';
        }
        errorMessage.value = res.errorMessage;
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function updatePassword(
    newPassword: string,
  ): Promise<AuthActionResult<{ user: User | null }>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.updateUserPassword(newPassword);
      healthReport.value = res.healthReport;
      if (res.ok) {
        isRecoverySession.value = false;
      } else {
        if (res.healthReport.status === 'project_paused') {
          status.value = 'database_paused';
        }
        errorMessage.value = res.errorMessage;
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function verifyMfaChallenge(
    code: string,
    factorId?: string,
  ): Promise<AuthActionResult<void>> {
    const resolvedFactorId = factorId ?? primaryTotpFactor.value?.id;
    if (!resolvedFactorId) {
      const msg = 'No se encontró un factor TOTP activo para verificar la sesión.';
      errorMessage.value = msg;
      return {
        ok: false,
        data: null,
        errorCode: 'missing_totp_factor',
        errorMessage: msg,
        healthReport: healthReport.value,
      };
    }

    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.challengeAndVerifyTotp(resolvedFactorId, code);
      healthReport.value = res.healthReport;

      if (!res.ok) {
        if (res.healthReport.status === 'project_paused') {
          status.value = 'database_paused';
        }
        errorMessage.value = res.errorMessage;
        return res;
      }

      const stillRequiresMfa = await refreshMfaState();
      if (!stillRequiresMfa && status.value !== 'database_paused') {
        assuranceLevel.value = 'aal2';
        status.value = 'authenticated';
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function startTotpEnrollment(
    friendlyName?: string,
  ): Promise<AuthActionResult<TotpEnrollmentPayload>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.enrollTotpFactor(friendlyName);
      healthReport.value = res.healthReport;
      if (res.ok && res.data) {
        pendingEnrollment.value = res.data;
      } else {
        errorMessage.value = res.errorMessage;
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function confirmTotpEnrollment(code: string): Promise<AuthActionResult<void>> {
    if (!pendingEnrollment.value) {
      return {
        ok: false,
        data: null,
        errorCode: 'no_pending_enrollment',
        errorMessage: 'Inicia primero la generación del código QR TOTP.',
        healthReport: healthReport.value,
      };
    }

    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.verifyTotpFactor(pendingEnrollment.value.factorId, code);
      healthReport.value = res.healthReport;

      if (!res.ok) {
        errorMessage.value = res.errorMessage;
        return res;
      }

      pendingEnrollment.value = null;
      await refreshMfaState();
      if (assuranceLevel.value === null || assuranceLevel.value === 'aal1') {
        assuranceLevel.value = 'aal2';
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function cancelTotpEnrollment(): Promise<void> {
    const enrollment = pendingEnrollment.value;
    pendingEnrollment.value = null;
    if (enrollment) {
      await serviceRef.value.unenrollTotpFactor(enrollment.factorId);
    }
  }

  async function disableTotpFactor(factorId: string): Promise<AuthActionResult<{ id: string }>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.unenrollTotpFactor(factorId);
      healthReport.value = res.healthReport;
      if (res.ok) {
        await refreshMfaState();
      } else {
        errorMessage.value = res.errorMessage;
      }
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function saveProfile(
    input: Omit<UpdateUserProfileInput, 'userId'>,
  ): Promise<AuthActionResult<UserProfile>> {
    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.updateUserProfile({
        userId: user.value?.id,
        displayName: input.displayName,
        bio: input.bio,
      });
      healthReport.value = res.healthReport;

      if (res.ok && res.data) {
        const updatedProfile = {
          ...res.data,
          avatarSignedUrl: res.data.avatarSignedUrl ?? profile.value?.avatarSignedUrl ?? null,
        };
        profile.value = updatedProfile;
        members.value = members.value.map((member) =>
          member.userId === updatedProfile.id ? { ...member, profile: updatedProfile } : member,
        );
      } else {
        errorMessage.value = res.errorMessage;
      }

      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function uploadAvatar(
    file: Blob & AvatarFileCandidate,
  ): Promise<AuthActionResult<UploadedPrivateAvatarResult>> {
    if (!user.value || !couple.value) {
      return {
        ok: false,
        data: null,
        errorCode: 'missing_couple_context',
        errorMessage: 'Se requiere una sesión autenticada de pareja para subir el avatar.',
        healthReport: healthReport.value,
      };
    }

    isLoading.value = true;
    errorMessage.value = null;
    try {
      const res = await serviceRef.value.uploadPrivateAvatar(user.value.id, couple.value.id, file);
      healthReport.value = res.healthReport;

      if (res.ok && res.data && profile.value) {
        const updatedProfile: UserProfile = {
          ...profile.value,
          avatarStorageObjectId: res.data.storageObjectId ?? profile.value.avatarStorageObjectId,
          avatarSignedUrl: res.data.signedUrl,
          updatedAtIso: new Date().toISOString(),
        };
        profile.value = updatedProfile;
        members.value = members.value.map((member) =>
          member.userId === updatedProfile.id ? { ...member, profile: updatedProfile } : member,
        );
      } else if (!res.ok) {
        errorMessage.value = res.errorMessage;
      }

      return res;
    } finally {
      isLoading.value = false;
    }
  }

  async function signOut(scope: 'global' | 'local' = 'global'): Promise<AuthActionResult<void>> {
    isLoading.value = true;
    try {
      const res = await serviceRef.value.signOutSession(scope);
      clearMemberContext();
      isRecoverySession.value = false;
      errorMessage.value = null;
      status.value = serviceRef.value.isConfigured() ? 'unauthenticated' : 'unconfigured';
      return res;
    } finally {
      isLoading.value = false;
    }
  }

  function clearError(): void {
    errorMessage.value = null;
  }

  return {
    status,
    session,
    user,
    profile,
    partnerProfile,
    couple,
    members,
    memberSlot,
    assuranceLevel,
    nextAssuranceLevel,
    verifiedTotpFactors,
    unverifiedTotpFactors,
    pendingEnrollment,
    healthReport,
    errorMessage,
    isRecoverySession,
    isLoading,
    isConfigured,
    isAuthenticated,
    requiresMfaChallenge,
    hasVerifiedTotp,
    isDatabasePaused,
    primaryTotpFactor,
    setAuthService,
    initialize,
    signInWithPassword,
    signInWithGoogle,
    requestPasswordReset,
    updatePassword,
    verifyMfaChallenge,
    startTotpEnrollment,
    confirmTotpEnrollment,
    cancelTotpEnrollment,
    disableTotpFactor,
    saveProfile,
    uploadAvatar,
    signOut,
    clearError,
  };
});
