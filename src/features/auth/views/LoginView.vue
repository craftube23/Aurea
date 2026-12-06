<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  ArrowRight,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from '@lucide/vue';
import { AureaBadge, AureaButton, AureaStateCard } from '@/components/ui';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { useAuthStore } from '@/stores/auth';

const authStore = useAuthStore();
const router = useRouter();
const route = useRoute();

const email = ref<string>('');
const password = ref<string>('');
const showPassword = ref<boolean>(false);
const localFeedback = ref<string | null>(null);

const isUnconfigured = computed<boolean>(
  () => !authStore.isConfigured || authStore.status === 'unconfigured',
);

const isUnauthorized = computed<boolean>(
  () => authStore.status === 'unauthorized_member' || route.query.reason === 'unauthorized_member',
);

const isPaused = computed<boolean>(
  () =>
    authStore.isDatabasePaused ||
    authStore.status === 'database_paused' ||
    route.query.reason === 'database_paused',
);

function resolveSafeRedirect(): string {
  const raw = typeof route.query.redirect === 'string' ? route.query.redirect : '';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/inicio';
}

onMounted(async () => {
  if (authStore.status === 'initializing') {
    await authStore.initialize();
  }
});

async function handlePasswordLogin(): Promise<void> {
  localFeedback.value = null;
  authStore.clearError();

  const trimmedEmail = email.value.trim();
  if (!trimmedEmail || !password.value) {
    localFeedback.value = 'Completa tu correo autorizado y contraseña para entrar.';
    return;
  }

  const result = await authStore.signInWithPassword(trimmedEmail, password.value);
  if (result.status === 'mfa_required') {
    await router.push({
      name: 'two-factor-challenge',
      query: route.query.redirect ? { redirect: String(route.query.redirect) } : undefined,
    });
    return;
  }

  if (result.ok && result.status === 'authenticated') {
    password.value = '';
    await router.push(resolveSafeRedirect());
  }
}

async function handleGoogleIdentityLogin(): Promise<void> {
  localFeedback.value = null;
  authStore.clearError();
  await authStore.signInWithGoogle();
}
</script>

<template>
  <section aria-labelledby="login-heading" data-testid="login-view" class="space-y-6">
    <header class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <PhaseArchitectureBadge
          phase="Fase 3"
          :label="isUnconfigured ? 'Entorno Local Sin .env' : 'Auth PKCE · 2FA TOTP · 2 Miembros'"
          :tone="isUnconfigured ? 'amber' : 'sage'"
        />
        <AureaBadge v-if="!isUnconfigured" tone="sage">AISLAMIENTO RLS ACTIVO</AureaBadge>
      </div>

      <h1
        id="login-heading"
        class="font-['Cormorant_Garamond'] text-4xl font-semibold tracking-tight text-[#F5F0E8]"
      >
        Entrar al refugio
      </h1>
      <p class="text-sm leading-relaxed text-[#A69D91]">
        Espacio íntimo reservado exclusivamente para las dos cuentas autorizadas de la pareja. El
        registro público está deshabilitado en servidor.
      </p>
    </header>

    <!-- Alerta crítica: 3er usuario rechazado y revocado -->
    <div
      v-if="isUnauthorized"
      role="alert"
      data-testid="login-unauthorized-banner"
      class="rounded-[16px] border border-[#D96B6B]/55 bg-[#D96B6B]/12 p-4 text-xs leading-relaxed text-[#F5F0E8]"
    >
      <p
        class="flex items-center gap-2 font-['JetBrains_Mono'] text-[11px] font-semibold text-[#D96B6B]"
      >
        <ShieldAlert :size="15" aria-hidden="true" />
        <span>ACCESO DENEGADO · CUENTA NO AUTORIZADA</span>
      </p>
      <p class="mt-1.5 text-[#F5F0E8]/90">
        {{
          authStore.errorMessage ||
          'Esta identidad no pertenece a los dos slots autorizados (user_1 / user_2) de ÁUREA. La sesión fue revocada inmediatamente.'
        }}
      </p>
    </div>

    <!-- Estado honesto: Proyecto Supabase en pausa tras inactividad en Free Tier -->
    <AureaStateCard
      v-if="isPaused"
      data-testid="login-paused-state"
      state="paused"
      title="Base de datos en reposo ($0 Tier)"
      :description="authStore.healthReport.summary"
    />

    <!-- Aviso honesto cuando no hay credenciales en .env.local -->
    <div
      v-if="isUnconfigured"
      role="status"
      data-testid="login-unconfigured-banner"
      class="rounded-[16px] border border-[#D4A373]/40 bg-[#171513] p-4 text-xs leading-relaxed text-[#A69D91]"
    >
      <p class="flex items-center gap-1.5 font-['JetBrains_Mono'] text-[11px] text-[#D4A373]">
        <ShieldCheck :size="14" aria-hidden="true" />
        <span>MODO HONESTO · SUPABASE NO CONECTADO EN .ENV.LOCAL</span>
      </p>
      <p class="mt-1.5">
        Define <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">VITE_SUPABASE_URL</code> y
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">VITE_SUPABASE_ANON_KEY</code> para
        activar sesiones reales. No se simula ningún inicio de sesión falso.
      </p>
    </div>

    <!-- Formulario Principal de Autenticación -->
    <form
      data-testid="login-form"
      class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      novalidate
      @submit.prevent="handlePasswordLogin"
    >
      <div class="space-y-1.5">
        <label
          for="aurea-member-email"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Correo de miembro autorizado
        </label>
        <input
          id="aurea-member-email"
          v-model="email"
          data-testid="login-email-input"
          type="email"
          autocomplete="email"
          required
          placeholder="miembro@archivo-privado.local"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
        />
      </div>

      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label
            for="aurea-access-phrase"
            class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
          >
            Contraseña de acceso
          </label>
          <RouterLink
            to="/recuperar-clave"
            data-testid="forgot-password-link"
            class="text-xs font-medium text-[#D4A373] hover:text-[#F5F0E8] focus:outline-none focus-visible:underline"
          >
            ¿Olvidaste tu contraseña?
          </RouterLink>
        </div>

        <div class="relative flex items-center">
          <input
            id="aurea-access-phrase"
            v-model="password"
            data-testid="login-password-input"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            required
            placeholder="••••••••••••"
            class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] py-2.5 pr-11 pl-3.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
          />
          <button
            type="button"
            data-testid="toggle-password-visibility"
            :aria-label="showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
            :aria-pressed="showPassword"
            class="absolute right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A69D91] hover:bg-[#171513] hover:text-[#F5F0E8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373]"
            @click="showPassword = !showPassword"
          >
            <EyeOff v-if="showPassword" :size="16" aria-hidden="true" />
            <Eye v-else :size="16" aria-hidden="true" />
          </button>
        </div>
      </div>

      <p
        v-if="localFeedback || (authStore.errorMessage && !isUnauthorized && !isPaused)"
        role="alert"
        data-testid="login-error-message"
        class="flex items-start gap-2 rounded-xl border border-[#D96B6B]/40 bg-[#D96B6B]/10 px-3.5 py-2.5 text-xs text-[#D96B6B]"
      >
        <CircleAlert :size="15" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ localFeedback || authStore.errorMessage }}</span>
      </p>

      <AureaButton
        type="submit"
        variant="primary"
        full-width
        :loading="authStore.isLoading"
        :disabled="isUnconfigured"
        data-testid="login-submit-button"
      >
        <Lock :size="16" aria-hidden="true" />
        <span>{{
          isUnconfigured ? 'Conecta .env.local para autenticar' : 'Iniciar sesión privada'
        }}</span>
      </AureaButton>

      <div class="relative py-1">
        <div class="absolute inset-0 flex items-center" aria-hidden="true">
          <div class="w-full border-t border-[#2E2924]" />
        </div>
        <div class="relative flex justify-center">
          <span
            class="bg-[#171513] px-3 font-['JetBrains_Mono'] text-[10px] tracking-widest text-[#6E665C] uppercase"
          >
            o acceso federado desacoplado
          </span>
        </div>
      </div>

      <AureaButton
        type="button"
        variant="secondary"
        full-width
        :loading="authStore.isLoading"
        :disabled="isUnconfigured"
        data-testid="google-identity-login-button"
        @click="handleGoogleIdentityLogin"
      >
        <KeyRound :size="15" class="text-[#D4A373]" aria-hidden="true" />
        <span>Entrar con Google (Solo identidad, sin acceso a Drive)</span>
      </AureaButton>

      <p class="text-center font-['JetBrains_Mono'] text-[10px] leading-relaxed text-[#6E665C]">
        Scopes limitados a <span class="text-[#A69D91]">openid email profile</span> · Jamás solicita
        <span class="text-[#A69D91]">drive.file</span> en el login.
      </p>
    </form>

    <!-- Enlace de inspección estructural disponible SOLO cuando Supabase no está configurado -->
    <div
      v-if="isUnconfigured"
      class="flex items-center justify-between rounded-[14px] border border-[#D4A373]/30 bg-[#171513] px-4 py-3.5"
    >
      <div>
        <p class="text-xs font-medium text-[#F5F0E8]">Inspección estructural sin sesión</p>
        <p class="text-[11px] text-[#A69D91]">
          Explorar vistas locales mientras configuras Supabase
        </p>
      </div>
      <RouterLink
        to="/inicio"
        data-testid="preview-workspace-link"
        class="inline-flex items-center gap-1.5 rounded-xl bg-[#D4A373] px-3.5 py-2 text-xs font-semibold text-[#0E0D0C] hover:bg-[#dfb285]"
      >
        <span>Abrir archivo</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </RouterLink>
    </div>
  </section>
</template>
