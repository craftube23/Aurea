<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { CircleAlert, LogOut, ShieldCheck } from '@lucide/vue';
import { AureaBadge, AureaButton } from '@/components/ui';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { useAuthStore } from '@/stores/auth';

const authStore = useAuthStore();
const router = useRouter();
const route = useRoute();

const totpCode = ref<string>('');
const localError = ref<string | null>(null);

const factorLabel = computed<string>(
  () => authStore.primaryTotpFactor?.friendlyName ?? 'Autenticador TOTP',
);

function resolveSafeRedirect(): string {
  const raw = typeof route.query.redirect === 'string' ? route.query.redirect : '';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/inicio';
}

function handleDigitsInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  totpCode.value = input.value.replace(/\D+/g, '').slice(0, 6);
}

async function handleVerifyTotp(): Promise<void> {
  localError.value = null;
  authStore.clearError();

  if (totpCode.value.length !== 6) {
    localError.value = 'Introduce los 6 dígitos actuales de tu aplicación autenticadora.';
    return;
  }

  const res = await authStore.verifyMfaChallenge(totpCode.value);
  if (res.ok) {
    totpCode.value = '';
    await router.push(resolveSafeRedirect());
  } else {
    localError.value = res.errorMessage;
  }
}

async function handleAbortSession(): Promise<void> {
  await authStore.signOut('global');
  await router.push('/login');
}
</script>

<template>
  <section
    aria-labelledby="two-factor-heading"
    data-testid="two-factor-challenge-view"
    class="space-y-6"
  >
    <header class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <PhaseArchitectureBadge phase="Fase 3" label="2FA TOTP · Paso a AAL2" tone="amber" />
        <AureaBadge tone="amber">{{ factorLabel }}</AureaBadge>
      </div>

      <h1
        id="two-factor-heading"
        class="font-['Cormorant_Garamond'] text-4xl font-semibold tracking-tight text-[#F5F0E8]"
      >
        Verificación en dos pasos
      </h1>
      <p class="text-sm leading-relaxed text-[#A69D91]">
        Tu cuenta protege el archivo compartido con segundo factor TOTP. Introduce el código
        temporal de 6 dígitos para elevar la sesión a nivel
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">aal2</code>.
      </p>
    </header>

    <form
      data-testid="totp-challenge-form"
      class="space-y-5 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      novalidate
      @submit.prevent="handleVerifyTotp"
    >
      <div class="space-y-2">
        <label
          for="totp-challenge-code"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Código TOTP de 6 dígitos
        </label>
        <input
          id="totp-challenge-code"
          :value="totpCode"
          data-testid="totp-code-input"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          placeholder="000000"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-4 py-3 text-center font-['JetBrains_Mono'] text-2xl tracking-[0.4em] text-[#F5F0E8] placeholder:text-[#6E665C] focus:border-[#D4A373] focus:outline-none"
          @input="handleDigitsInput"
        />
      </div>

      <p
        v-if="localError || authStore.errorMessage"
        role="alert"
        data-testid="totp-error-message"
        class="flex items-start gap-2 rounded-xl border border-[#D96B6B]/40 bg-[#D96B6B]/10 px-3.5 py-2.5 text-xs text-[#D96B6B]"
      >
        <CircleAlert :size="15" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ localError || authStore.errorMessage }}</span>
      </p>

      <AureaButton
        type="submit"
        variant="primary"
        full-width
        :loading="authStore.isLoading"
        :disabled="!authStore.isConfigured"
        data-testid="totp-verify-button"
      >
        <ShieldCheck :size="16" aria-hidden="true" />
        <span>Verificar y abrir archivo</span>
      </AureaButton>

      <AureaButton
        type="button"
        variant="ghost"
        full-width
        :loading="authStore.isLoading"
        data-testid="totp-signout-button"
        @click="handleAbortSession"
      >
        <LogOut :size="15" aria-hidden="true" />
        <span>Cerrar sesión y volver</span>
      </AureaButton>
    </form>
  </section>
</template>
