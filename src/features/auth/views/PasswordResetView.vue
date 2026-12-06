<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail } from '@lucide/vue';
import { AureaButton, AureaStateCard } from '@/components/ui';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { MIN_PASSWORD_LENGTH } from '@/types';
import { useAuthStore } from '@/stores/auth';

type ResetMode = 'request' | 'update';

const authStore = useAuthStore();
const route = useRoute();
const router = useRouter();

const initialUpdateMode =
  authStore.isRecoverySession ||
  route.query.mode === 'update' ||
  (typeof window !== 'undefined' && window.location.hash.includes('type=recovery'));

const mode = ref<ResetMode>(initialUpdateMode ? 'update' : 'request');
const email = ref<string>('');
const newPassword = ref<string>('');
const confirmPassword = ref<string>('');
const showPassword = ref<boolean>(false);

const validationError = ref<string | null>(null);
const successMessage = ref<string | null>(null);

watch(
  () => authStore.isRecoverySession,
  (isRecovery) => {
    if (isRecovery) {
      mode.value = 'update';
    }
  },
);

const isUnconfigured = computed<boolean>(
  () => !authStore.isConfigured || authStore.status === 'unconfigured',
);

async function handleRequestReset(): Promise<void> {
  validationError.value = null;
  successMessage.value = null;
  authStore.clearError();

  const normalized = email.value.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) {
    validationError.value = 'Ingresa un correo electrónico válido de miembro autorizado.';
    return;
  }

  const res = await authStore.requestPasswordReset(normalized);
  if (res.ok) {
    successMessage.value =
      'Si el correo pertenece a uno de los dos miembros autorizados, recibirás un enlace temporal de recuperación.';
  } else {
    validationError.value = res.errorMessage;
  }
}

async function handleUpdatePassword(): Promise<void> {
  validationError.value = null;
  successMessage.value = null;
  authStore.clearError();

  if (newPassword.value.length < MIN_PASSWORD_LENGTH) {
    validationError.value = `La nueva contraseña debe contener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    return;
  }

  if (newPassword.value !== confirmPassword.value) {
    validationError.value = 'La confirmación no coincide con la nueva contraseña.';
    return;
  }

  const res = await authStore.updatePassword(newPassword.value);
  if (res.ok) {
    newPassword.value = '';
    confirmPassword.value = '';
    successMessage.value = 'Contraseña actualizada correctamente. Ya puedes entrar al archivo.';
    if (authStore.isAuthenticated) {
      await router.push('/inicio');
    }
  } else {
    validationError.value = res.errorMessage;
  }
}
</script>

<template>
  <section
    aria-labelledby="password-reset-heading"
    data-testid="password-reset-view"
    class="space-y-6"
  >
    <header class="space-y-3">
      <PhaseArchitectureBadge
        phase="Fase 3"
        label="Recuperación Segura · Mínimo 12 Caracteres"
        tone="amber"
      />
      <h1
        id="password-reset-heading"
        class="font-['Cormorant_Garamond'] text-4xl font-semibold tracking-tight text-[#F5F0E8]"
      >
        Recuperar acceso
      </h1>
      <p class="text-sm leading-relaxed text-[#A69D91]">
        Solicita un enlace de restablecimiento o define una nueva llave de acceso para tu cuenta
        autorizada.
      </p>
    </header>

    <AureaStateCard
      v-if="authStore.isDatabasePaused"
      state="paused"
      title="Base de datos en pausa"
      :description="authStore.healthReport.summary"
    />

    <!-- Conmutador Solicitar enlace vs Definir nueva clave -->
    <div
      class="grid grid-cols-2 gap-2 rounded-[14px] border border-[#2E2924] bg-[#171513] p-1.5"
      role="tablist"
      aria-label="Modo de recuperación de contraseña"
    >
      <button
        type="button"
        role="tab"
        data-testid="reset-tab-request"
        :aria-selected="mode === 'request'"
        class="rounded-[10px] px-3 py-2 text-xs font-medium transition-colors"
        :class="
          mode === 'request'
            ? 'bg-[#211E1B] text-[#F5F0E8] shadow-[inset_0_0_0_1px_rgba(212,163,115,0.45)]'
            : 'text-[#A69D91] hover:text-[#F5F0E8]'
        "
        @click="
          mode = 'request';
          validationError = null;
          successMessage = null;
        "
      >
        1. Enviar enlace
      </button>
      <button
        type="button"
        role="tab"
        data-testid="reset-tab-update"
        :aria-selected="mode === 'update'"
        class="rounded-[10px] px-3 py-2 text-xs font-medium transition-colors"
        :class="
          mode === 'update'
            ? 'bg-[#211E1B] text-[#F5F0E8] shadow-[inset_0_0_0_1px_rgba(212,163,115,0.45)]'
            : 'text-[#A69D91] hover:text-[#F5F0E8]'
        "
        @click="
          mode = 'update';
          validationError = null;
          successMessage = null;
        "
      >
        2. Nueva contraseña
      </button>
    </div>

    <!-- Formulario 1: Solicitar enlace por correo -->
    <form
      v-if="mode === 'request'"
      data-testid="password-reset-request-form"
      class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      novalidate
      @submit.prevent="handleRequestReset"
    >
      <div class="space-y-1.5">
        <label
          for="reset-email-input"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Correo registrado en lista blanca
        </label>
        <input
          id="reset-email-input"
          v-model="email"
          data-testid="reset-email-input"
          type="email"
          autocomplete="email"
          placeholder="miembro@archivo-privado.local"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
        />
      </div>

      <p
        v-if="validationError"
        role="alert"
        data-testid="reset-error-message"
        class="rounded-xl border border-[#D96B6B]/40 bg-[#D96B6B]/10 px-3.5 py-2.5 text-xs text-[#D96B6B]"
      >
        {{ validationError }}
      </p>

      <p
        v-if="successMessage"
        role="status"
        data-testid="reset-success-message"
        class="flex items-start gap-2 rounded-xl border border-[#7A9E7E]/45 bg-[#7A9E7E]/12 px-3.5 py-2.5 text-xs text-[#7A9E7E]"
      >
        <CheckCircle2 :size="15" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ successMessage }}</span>
      </p>

      <AureaButton
        type="submit"
        variant="primary"
        full-width
        :loading="authStore.isLoading"
        :disabled="isUnconfigured"
        data-testid="reset-request-submit"
      >
        <Mail :size="16" aria-hidden="true" />
        <span>Enviar enlace de recuperación</span>
      </AureaButton>
    </form>

    <!-- Formulario 2: Actualizar contraseña con confirmación >= 12 caracteres -->
    <form
      v-else
      data-testid="password-reset-update-form"
      class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      novalidate
      @submit.prevent="handleUpdatePassword"
    >
      <div class="space-y-1.5">
        <label
          for="new-password-input"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Nueva contraseña (mínimo {{ MIN_PASSWORD_LENGTH }} caracteres)
        </label>
        <div class="relative flex items-center">
          <input
            id="new-password-input"
            v-model="newPassword"
            data-testid="new-password-input"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            placeholder="Mínimo 12 caracteres"
            class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] py-2.5 pr-11 pl-3.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
          />
          <button
            type="button"
            :aria-label="showPassword ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'"
            class="absolute right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A69D91] hover:text-[#F5F0E8]"
            @click="showPassword = !showPassword"
          >
            <EyeOff v-if="showPassword" :size="16" aria-hidden="true" />
            <Eye v-else :size="16" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div class="space-y-1.5">
        <label
          for="confirm-password-input"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Confirmar nueva contraseña
        </label>
        <input
          id="confirm-password-input"
          v-model="confirmPassword"
          data-testid="confirm-password-input"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          placeholder="Repite la nueva contraseña"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
        />
      </div>

      <p
        v-if="validationError"
        role="alert"
        data-testid="reset-error-message"
        class="rounded-xl border border-[#D96B6B]/40 bg-[#D96B6B]/10 px-3.5 py-2.5 text-xs text-[#D96B6B]"
      >
        {{ validationError }}
      </p>

      <p
        v-if="successMessage"
        role="status"
        data-testid="reset-success-message"
        class="flex items-start gap-2 rounded-xl border border-[#7A9E7E]/45 bg-[#7A9E7E]/12 px-3.5 py-2.5 text-xs text-[#7A9E7E]"
      >
        <CheckCircle2 :size="15" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ successMessage }}</span>
      </p>

      <AureaButton
        type="submit"
        variant="primary"
        full-width
        :loading="authStore.isLoading"
        :disabled="isUnconfigured"
        data-testid="reset-update-submit"
      >
        <KeyRound :size="16" aria-hidden="true" />
        <span>Guardar nueva contraseña</span>
      </AureaButton>
    </form>

    <div class="flex justify-start">
      <RouterLink
        to="/login"
        data-testid="back-to-login-link"
        class="inline-flex items-center gap-2 text-xs font-medium text-[#A69D91] hover:text-[#D4A373]"
      >
        <ArrowLeft :size="14" aria-hidden="true" />
        <span>Volver a inicio de sesión</span>
      </RouterLink>
    </div>
  </section>
</template>
