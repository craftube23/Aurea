import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import type { SupabaseClient } from '@supabase/supabase-js';
import App from '@/App.vue';
import { createAureaRouter } from '@/router';
import { createAuthService, validateAvatarFile } from '@/services/auth';
import { createAureaSupabaseClient } from '@/services/database/supabaseClient';
import { useAuthStore } from '@/stores/auth';
import { GOOGLE_APP_LOGIN_SCOPES } from '@/types';

interface MockDbOptions {
  currentUserId?: string | null;
  authorizedMembers?: Array<{
    id: string;
    couple_id: string;
    user_id: string;
    member_slot: string;
    joined_at: string;
  }>;
  couple?: {
    id: string;
    space_name: string;
    anniversary_date: string | null;
    created_at: string;
    updated_at: string;
  } | null;
  profiles?: Array<{
    id: string;
    email: string;
    display_name: string;
    avatar_storage_object_id: string | null;
    bio: string | null;
    created_at: string;
    updated_at: string;
  }>;
  mfaCurrentLevel?: 'aal1' | 'aal2';
  mfaNextLevel?: 'aal1' | 'aal2';
  mfaFactors?: Array<{
    id: string;
    friendly_name: string;
    factor_type: 'totp';
    status: 'verified' | 'unverified';
    created_at: string;
    updated_at: string;
  }>;
  simulateProjectPaused?: boolean;
}

function buildMockSupabaseClient(options: MockDbOptions = {}) {
  let currentLevel: 'aal1' | 'aal2' = options.mfaCurrentLevel ?? 'aal1';
  let nextLevel: 'aal1' | 'aal2' = options.mfaNextLevel ?? 'aal1';
  let factors = [...(options.mfaFactors ?? [])];
  let activeUser = options.currentUserId
    ? { id: options.currentUserId, email: 'miembro1@aurea.local' }
    : null;

  const authorizedMembers = options.authorizedMembers ?? [
    {
      id: 'cm-1',
      couple_id: 'couple-aurea-1',
      user_id: 'user-1-uuid',
      member_slot: 'user_1',
      joined_at: '2026-01-10T00:00:00.000Z',
    },
    {
      id: 'cm-2',
      couple_id: 'couple-aurea-1',
      user_id: 'user-2-uuid',
      member_slot: 'user_2',
      joined_at: '2026-01-10T00:05:00.000Z',
    },
  ];

  const coupleRow =
    options.couple !== undefined
      ? options.couple
      : {
          id: 'couple-aurea-1',
          space_name: 'ÁUREA · Elena & Mateo',
          anniversary_date: '2022-09-14',
          created_at: '2026-01-10T00:00:00.000Z',
          updated_at: '2026-01-10T00:00:00.000Z',
        };

  let profileRows = [
    ...(options.profiles ?? [
      {
        id: 'user-1-uuid',
        email: 'elena@aurea.local',
        display_name: 'Elena',
        avatar_storage_object_id: null,
        bio: 'Luz de otoño',
        created_at: '2026-01-10T00:00:00.000Z',
        updated_at: '2026-01-10T00:00:00.000Z',
      },
      {
        id: 'user-2-uuid',
        email: 'mateo@aurea.local',
        display_name: 'Mateo',
        avatar_storage_object_id: null,
        bio: 'Archivo analógico',
        created_at: '2026-01-10T00:00:00.000Z',
        updated_at: '2026-01-10T00:00:00.000Z',
      },
    ]),
  ];

  let authChangeCallback: ((event: string, session: unknown) => void) | null = null;

  const signInWithPassword = vi.fn(async ({ email }: { email: string; password: string }) => {
    if (options.simulateProjectPaused) {
      return {
        data: { user: null, session: null },
        error: {
          code: 'project_paused',
          message: 'Project is paused due to inactivity',
          status: 540,
        },
      };
    }

    const matchedProfile = profileRows.find((p) => p.email === email);
    const userId = matchedProfile ? matchedProfile.id : 'intruder-3-uuid';
    activeUser = { id: userId, email };
    const session = {
      access_token: 'mock-jwt-token',
      refresh_token: 'mock-refresh-token',
      user: activeUser,
    };

    return {
      data: { user: activeUser, session },
      error: null,
    };
  });

  const signInWithOAuth = vi.fn(async () => ({
    data: {
      provider: 'google',
      url: 'https://project.supabase.co/auth/v1/authorize?provider=google',
    },
    error: null,
  }));

  const resetPasswordForEmail = vi.fn(async () => ({
    data: {},
    error: null,
  }));

  const updateUser = vi.fn(async () => ({
    data: { user: activeUser ?? { id: 'user-1-uuid', email: 'elena@aurea.local' } },
    error: null,
  }));

  const signOut = vi.fn(async () => {
    activeUser = null;
    if (authChangeCallback) {
      authChangeCallback('SIGNED_OUT', null);
    }
    return { error: null };
  });

  const getSession = vi.fn(async () => {
    if (options.simulateProjectPaused) {
      return {
        data: { session: null },
        error: {
          code: 'project_paused',
          message: 'Database is paused',
          status: 540,
        },
      };
    }
    return {
      data: {
        session: activeUser
          ? { access_token: 'mock-jwt', refresh_token: 'mock-refresh', user: activeUser }
          : null,
      },
      error: null,
    };
  });

  const mfa = {
    getAuthenticatorAssuranceLevel: vi.fn(async () => ({
      data: {
        currentLevel,
        nextLevel,
        currentAuthenticationMethods: ['password'],
      },
      error: null,
    })),
    listFactors: vi.fn(async () => ({
      data: {
        all: factors,
        totp: factors.filter((f) => f.status === 'verified'),
      },
      error: null,
    })),
    enroll: vi.fn(async ({ friendlyName }: { factorType: 'totp'; friendlyName?: string }) => {
      const enrolled = {
        id: 'factor-enrolled-1',
        friendly_name: friendlyName ?? 'Autenticador Principal',
        factor_type: 'totp' as const,
        status: 'unverified' as const,
        created_at: '2026-03-01T00:00:00.000Z',
        updated_at: '2026-03-01T00:00:00.000Z',
      };
      factors = [...factors, enrolled];
      return {
        data: {
          id: enrolled.id,
          type: 'totp',
          friendly_name: enrolled.friendly_name,
          totp: {
            qr_code: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
            secret: 'JBSWY3DPEHPK3PXP',
            uri: 'otpauth://totp/AUREA?secret=JBSWY3DPEHPK3PXP',
          },
        },
        error: null,
      };
    }),
    challenge: vi.fn(async ({ factorId }: { factorId: string }) => ({
      data: { id: `challenge-for-${factorId}`, type: 'totp', expires_at: 1999999999 },
      error: null,
    })),
    verify: vi.fn(
      async ({ factorId, code }: { factorId: string; challengeId: string; code: string }) => {
        if (code !== '123456') {
          return {
            data: null,
            error: { code: 'mfa_verification_failed', message: 'Invalid TOTP code', status: 422 },
          };
        }
        factors = factors.map((f) => (f.id === factorId ? { ...f, status: 'verified' } : f));
        currentLevel = 'aal2';
        nextLevel = 'aal2';
        return { data: { access_token: 'aal2-jwt' }, error: null };
      },
    ),
    challengeAndVerify: vi.fn(async ({ factorId, code }: { factorId: string; code: string }) => {
      if (code !== '654321' && code !== '123456') {
        return {
          data: null,
          error: { code: 'mfa_verification_failed', message: 'Código TOTP inválido', status: 422 },
        };
      }
      factors = factors.map((f) => (f.id === factorId ? { ...f, status: 'verified' } : f));
      currentLevel = 'aal2';
      nextLevel = 'aal2';
      return { data: { access_token: 'aal2-jwt' }, error: null };
    }),
    unenroll: vi.fn(async ({ factorId }: { factorId: string }) => {
      factors = factors.filter((f) => f.id !== factorId);
      if (factors.length === 0) {
        nextLevel = 'aal1';
      }
      return { data: { id: factorId }, error: null };
    }),
  };

  const storageUpload = vi.fn(async () => ({ data: { path: 'uploaded-avatar' }, error: null }));
  const storageCreateSignedUrl = vi.fn(async (objectPath: string, expiresIn: number) => ({
    data: {
      signedUrl: `https://project.supabase.co/storage/v1/object/sign/avatars/${objectPath}?exp=${expiresIn}`,
    },
    error: null,
  }));
  const storageGetPublicUrl = vi.fn();

  const from = vi.fn((table: string) => {
    if (options.simulateProjectPaused) {
      const pausedErr = {
        code: 'project_paused',
        message: 'Project is paused due to inactivity',
        status: 540,
      };
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: pausedErr }),
          }),
          in: async () => ({ data: null, error: pausedErr }),
        }),
      };
    }

    if (table === 'couple_members') {
      return {
        select: () => ({
          eq: (column: string, value: string) => {
            if (column === 'user_id') {
              return {
                maybeSingle: async () => ({
                  data: authorizedMembers.find((m) => m.user_id === value) ?? null,
                  error: null,
                }),
              };
            }
            const list = authorizedMembers.filter((m) => m.couple_id === value);
            return Promise.resolve({ data: list, error: null });
          },
        }),
      };
    }

    if (table === 'couples') {
      return {
        select: () => ({
          eq: (_column: string, value: string) => ({
            maybeSingle: async () => ({
              data: coupleRow && coupleRow.id === value ? coupleRow : null,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === 'profiles') {
      return {
        select: () => ({
          in: async (_column: string, ids: string[]) => ({
            data: profileRows.filter((p) => ids.includes(p.id)),
            error: null,
          }),
        }),
        update: (patch: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => {
            profileRows = profileRows.map((row) =>
              row.id === id
                ? {
                    ...row,
                    display_name:
                      typeof patch.display_name === 'string'
                        ? patch.display_name
                        : row.display_name,
                    bio: patch.bio !== undefined ? (patch.bio as string | null) : row.bio,
                    avatar_storage_object_id:
                      typeof patch.avatar_storage_object_id === 'string'
                        ? patch.avatar_storage_object_id
                        : row.avatar_storage_object_id,
                    updated_at: String(patch.updated_at ?? row.updated_at),
                  }
                : row,
            );
            const updated = profileRows.find((r) => r.id === id) ?? null;
            return {
              select: () => ({
                single: async () => ({ data: updated, error: null }),
              }),
              then: (resolve: (v: { data: unknown; error: null }) => void) =>
                resolve({ data: updated, error: null }),
            };
          },
        }),
      };
    }

    if (table === 'storage_objects') {
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
        insert: (payload: { id: string }) => ({
          select: () => ({
            maybeSingle: async () => ({ data: { id: payload.id }, error: null }),
          }),
        }),
      };
    }

    return {
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      }),
    };
  });

  const client = {
    auth: {
      signInWithPassword,
      signInWithOAuth,
      resetPasswordForEmail,
      updateUser,
      signOut,
      getSession,
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        authChangeCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      mfa,
    },
    from,
    storage: {
      from: vi.fn(() => ({
        upload: storageUpload,
        createSignedUrl: storageCreateSignedUrl,
        getPublicUrl: storageGetPublicUrl,
      })),
    },
  } as unknown as SupabaseClient;

  return {
    client,
    spies: {
      signInWithPassword,
      signInWithOAuth,
      resetPasswordForEmail,
      updateUser,
      signOut,
      getSession,
      mfa,
      storageUpload,
      storageCreateSignedUrl,
      storageGetPublicUrl,
    },
  };
}

describe('Fase 3 — Auth Frontend, 2FA TOTP, Aislamiento de 2 Miembros y Guardias', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('retorna null en supabaseClient y estado unconfigured cuando faltan variables reales', () => {
    expect(createAureaSupabaseClient({ supabaseUrl: '', supabaseAnonKey: '' })).toBeNull();
    expect(
      createAureaSupabaseClient({
        supabaseUrl: 'https://your-project-ref.supabase.co',
        supabaseAnonKey: 'your-supabase-public-anon-key',
      }),
    ).toBeNull();

    const unconfiguredService = createAuthService(null);
    const store = useAuthStore();
    store.setAuthService(unconfiguredService);
    expect(store.isConfigured).toBe(false);
    expect(store.status).toBe('unconfigured');
  });

  it('1) autentica al miembro autorizado (user_1) y carga couple + profile + partnerProfile', async () => {
    const { client } = buildMockSupabaseClient();
    const store = useAuthStore();
    store.setAuthService(createAuthService(client));

    const loginRes = await store.signInWithPassword('elena@aurea.local', 'ClaveSegura12345!');

    expect(loginRes.ok).toBe(true);
    expect(loginRes.status).toBe('authenticated');
    expect(store.status).toBe('authenticated');
    expect(store.memberSlot).toBe('user_1');
    expect(store.profile?.displayName).toBe('Elena');
    expect(store.partnerProfile?.displayName).toBe('Mateo');
    expect(store.couple?.spaceName).toBe('ÁUREA · Elena & Mateo');
    expect(store.members).toHaveLength(2);
  });

  it('2) rechaza a un 3er usuario autenticado ausente en couple_members con unauthorized_member y revoca su sesión', async () => {
    const { client, spies } = buildMockSupabaseClient();
    const store = useAuthStore();
    store.setAuthService(createAuthService(client));

    const loginRes = await store.signInWithPassword('intruso@externo.com', 'ClaveIntruso12345!');

    expect(loginRes.ok).toBe(false);
    expect(loginRes.status).toBe('unauthorized_member');
    expect(store.status).toBe('unauthorized_member');
    expect(store.profile).toBeNull();
    expect(store.couple).toBeNull();
    expect(spies.signOut).toHaveBeenCalledWith({ scope: 'global' });
  });

  it('3) solicita únicamente openid email profile en el login con Google y jamás pide drive.file', async () => {
    const { client, spies } = buildMockSupabaseClient();
    const service = createAuthService(client);

    expect(GOOGLE_APP_LOGIN_SCOPES).toBe('openid email profile');
    expect(GOOGLE_APP_LOGIN_SCOPES).not.toContain('drive');

    const oauthRes = await service.signInWithGoogleAppLogin('https://aurea.app/inicio');
    expect(oauthRes.ok).toBe(true);
    expect(spies.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(spies.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: 'https://aurea.app/inicio',
        scopes: 'openid email profile',
      },
    });

    const calledOptions = (
      spies.signInWithOAuth.mock.calls[0] as unknown as [{ options: { scopes: string } }]
    )[0].options;
    expect(calledOptions.scopes).not.toContain('drive.file');
  });

  it('4) exige verificación 2FA TOTP cuando hay factor verificado en aal1, redirige a /verificacion-2fa y eleva a aal2 al verificar', async () => {
    const { client } = buildMockSupabaseClient({
      mfaCurrentLevel: 'aal1',
      mfaNextLevel: 'aal2',
      mfaFactors: [
        {
          id: 'totp-factor-elena',
          friendly_name: 'iPhone de Elena',
          factor_type: 'totp',
          status: 'verified',
          created_at: '2026-02-01T00:00:00.000Z',
          updated_at: '2026-02-01T00:00:00.000Z',
        },
      ],
    });

    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useAuthStore(pinia);
    store.setAuthService(createAuthService(client));

    const router = createAureaRouter(createMemoryHistory(), pinia);

    const loginRes = await store.signInWithPassword('elena@aurea.local', 'ClaveSegura12345!');
    expect(loginRes.status).toBe('mfa_required');
    expect(store.requiresMfaChallenge).toBe(true);

    // Intento de ir a ruta privada con sesión en aal1 redirige a /verificacion-2fa
    await router.push('/galeria');
    await router.isReady();
    expect(router.currentRoute.value.name).toBe('two-factor-challenge');
    expect(router.currentRoute.value.query.redirect).toBe('/galeria');

    // Código inválido mantiene mfa_required
    const badVerify = await store.verifyMfaChallenge('000000');
    expect(badVerify.ok).toBe(false);
    expect(store.status).toBe('mfa_required');

    // Código TOTP válido eleva sesión a aal2 y desbloquea rutas privadas
    const goodVerify = await store.verifyMfaChallenge('654321');
    expect(goodVerify.ok).toBe(true);
    expect(store.status).toBe('authenticated');
    expect(store.assuranceLevel).toBe('aal2');

    await router.push('/galeria');
    expect(router.currentRoute.value.name).toBe('gallery');
  });

  it('5) redirige a /login en cualquier ruta privada cuando Supabase está configurado y no hay sesión', async () => {
    const { client } = buildMockSupabaseClient({ currentUserId: null });
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useAuthStore(pinia);
    store.setAuthService(createAuthService(client));

    const router = createAureaRouter(createMemoryHistory(), pinia);
    await router.push('/perfil');
    await router.isReady();

    expect(store.status).toBe('unauthenticated');
    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/perfil');

    // En cambio /recuperar-clave es ruta pública accesible sin sesión
    await router.push('/recuperar-clave');
    expect(router.currentRoute.value.name).toBe('password-reset');
  });

  it('6) valida recuperación/actualización de contraseña (>= 12 chars), MIME/tamaño de avatar privado y detección de database_paused', async () => {
    const { client, spies } = buildMockSupabaseClient({
      currentUserId: 'user-1-uuid',
    });
    const service = createAuthService(client);

    // Recuperación y cambio de contraseña
    const resetRes = await service.requestPasswordReset('Elena@Aurea.Local');
    expect(resetRes.ok).toBe(true);
    expect(spies.resetPasswordForEmail).toHaveBeenCalledWith(
      'elena@aurea.local',
      expect.objectContaining({ redirectTo: expect.stringContaining('/recuperar-clave') }),
    );

    const shortPwd = await service.updateUserPassword('corta123');
    expect(shortPwd.ok).toBe(false);
    expect(shortPwd.errorCode).toBe('password_too_short');
    expect(spies.updateUser).not.toHaveBeenCalled();

    const validPwd = await service.updateUserPassword('NuevaFraseEditorial2026!');
    expect(validPwd.ok).toBe(true);
    expect(spies.updateUser).toHaveBeenCalledTimes(1);

    // Validación MIME y límite de 2 MiB en avatar
    expect(
      validateAvatarFile({ name: 'script.svg', type: 'image/svg+xml', size: 1024 }).errorCode,
    ).toBe('invalid_mime_type');
    expect(
      validateAvatarFile({
        name: 'pesada.png',
        type: 'image/png',
        size: 2 * 1024 * 1024 + 1,
      }).errorCode,
    ).toBe('file_too_large');

    const validBlob = new File([new Uint8Array([1, 2, 3, 4])], 'retrato.webp', {
      type: 'image/webp',
    });
    const uploadRes = await service.uploadPrivateAvatar('user-1-uuid', 'couple-aurea-1', validBlob);
    expect(uploadRes.ok).toBe(true);
    expect(uploadRes.data?.signedUrl).toContain('/storage/v1/object/sign/avatars/');
    expect(spies.storageCreateSignedUrl).toHaveBeenCalledTimes(1);
    expect(spies.storageGetPublicUrl).not.toHaveBeenCalled();

    // Detección honesta de Supabase pausado por inactividad (`database_paused`)
    const pausedMock = buildMockSupabaseClient({ simulateProjectPaused: true });
    const pausedStore = useAuthStore();
    pausedStore.setAuthService(createAuthService(pausedMock.client));

    const pausedStatus = await pausedStore.initialize();
    expect(pausedStatus).toBe('database_paused');
    expect(pausedStore.isDatabasePaused).toBe(true);
  });

  it('renderiza ProfileAndCoupleView con QR seguro en <img> (sin v-html), slots de pareja y cierre global', async () => {
    const { client, spies } = buildMockSupabaseClient({
      currentUserId: 'user-1-uuid',
    });
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useAuthStore(pinia);
    store.setAuthService(createAuthService(client));
    await store.initialize();

    const router = createAureaRouter(createMemoryHistory(), pinia);
    await router.push('/perfil');
    await router.isReady();

    const wrapper = mount(App, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="profile-and-couple-view"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="couple-slot-user_1"]').text()).toContain('Elena');
    expect(wrapper.find('[data-testid="couple-slot-user_2"]').text()).toContain('Mateo');

    // Inicia enrolamiento 2FA y verifica que el QR SVG se muestra vía <img src="data:image/svg+xml...">
    await wrapper.find('[data-testid="start-totp-enroll-button"]').trigger('click');
    await flushPromises();

    const qrImg = wrapper.find('[data-testid="totp-qr-image"]');
    expect(qrImg.exists()).toBe(true);
    expect(qrImg.attributes('src')).toMatch(/^data:image\/svg\+xml;utf-8,/);
    expect(wrapper.find('[data-testid="totp-manual-secret"]').text()).toBe('JBSWY3DPEHPK3PXP');

    // Confirma código TOTP de 6 dígitos
    await wrapper.find('[data-testid="totp-enroll-code-input"]').setValue('123456');
    await wrapper.find('[data-testid="totp-enrollment-box"] form').trigger('submit');
    await flushPromises();
    expect(store.hasVerifiedTotp).toBe(true);

    // Cierre de sesión global revoca en todos los dispositivos y lleva a /login
    await wrapper.find('[data-testid="global-signout-button"]').trigger('click');
    await flushPromises();
    expect(spies.signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(router.currentRoute.value.name).toBe('login');
  });
});
