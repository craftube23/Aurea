<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  Camera,
  Check,
  Copy,
  Heart,
  LogOut,
  QrCode,
  ShieldCheck,
  ShieldOff,
  UserRound,
} from '@lucide/vue';
import { AureaBadge, AureaButton, AureaCard, AureaStateCard } from '@/components/ui';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { validateAvatarFile } from '@/services/auth';
import { useAuthStore } from '@/stores/auth';
import { calculateDaysTogether } from '@/utils/formatters';

const authStore = useAuthStore();
const router = useRouter();

const displayName = ref<string>(authStore.profile?.displayName ?? '');
const bio = ref<string>(authStore.profile?.bio ?? '');
const profileFeedback = ref<{ tone: 'success' | 'error'; text: string } | null>(null);
const avatarFeedback = ref<{ tone: 'success' | 'error'; text: string } | null>(null);

const totpFriendlyName = ref<string>('Autenticador Principal');
const totpVerificationCode = ref<string>('');
const mfaFeedback = ref<{ tone: 'success' | 'error'; text: string } | null>(null);
const secretCopied = ref<boolean>(false);

watch(
  () => authStore.profile,
  (nextProfile) => {
    if (nextProfile) {
      displayName.value = nextProfile.displayName;
      bio.value = nextProfile.bio ?? '';
    }
  },
  { immediate: true },
);

const isUnconfigured = computed<boolean>(
  () => !authStore.isConfigured || authStore.status === 'unconfigured',
);

const daysTogether = computed<number | null>(() => {
  const date = authStore.couple?.anniversaryDate;
  if (!date) {
    return null;
  }
  try {
    return calculateDaysTogether(date);
  } catch {
    return null;
  }
});

const slotOneMember = computed(
  () => authStore.members.find((m) => m.memberSlot === 'user_1') ?? null,
);
const slotTwoMember = computed(
  () => authStore.members.find((m) => m.memberSlot === 'user_2') ?? null,
);

const avatarInitials = computed<string>(() => {
  const source = authStore.profile?.displayName || authStore.user?.email || 'ÁU';
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
});

async function handleSaveProfile(): Promise<void> {
  profileFeedback.value = null;
  const res = await authStore.saveProfile({
    displayName: displayName.value,
    bio: bio.value || null,
  });

  if (res.ok) {
    profileFeedback.value = {
      tone: 'success',
      text: 'Perfil actualizado en el archivo compartido.',
    };
  } else {
    profileFeedback.value = {
      tone: 'error',
      text: res.errorMessage ?? 'No fue posible guardar los cambios.',
    };
  }
}

async function handleAvatarSelected(event: Event): Promise<void> {
  avatarFeedback.value = null;
  const input = event.target as HTMLInputElement;
  const selectedFile = input.files?.[0];
  if (!selectedFile) {
    return;
  }

  const check = validateAvatarFile(selectedFile);
  if (!check.valid) {
    avatarFeedback.value = { tone: 'error', text: check.message };
    input.value = '';
    return;
  }

  const res = await authStore.uploadAvatar(selectedFile);
  input.value = '';
  if (res.ok) {
    avatarFeedback.value = {
      tone: 'success',
      text: 'Avatar privado actualizado con URL firmada temporal.',
    };
  } else {
    avatarFeedback.value = {
      tone: 'error',
      text: res.errorMessage ?? 'No se pudo subir el avatar privado.',
    };
  }
}

async function handleStartEnrollment(): Promise<void> {
  mfaFeedback.value = null;
  totpVerificationCode.value = '';
  const res = await authStore.startTotpEnrollment(totpFriendlyName.value);
  if (!res.ok) {
    mfaFeedback.value = {
      tone: 'error',
      text: res.errorMessage ?? 'No se pudo generar el factor TOTP.',
    };
  }
}

async function handleConfirmEnrollment(): Promise<void> {
  mfaFeedback.value = null;
  const res = await authStore.confirmTotpEnrollment(totpVerificationCode.value);
  if (res.ok) {
    totpVerificationCode.value = '';
    mfaFeedback.value = {
      tone: 'success',
      text: 'Segundo factor TOTP activado. Tu sesión ahora opera en nivel aal2.',
    };
  } else {
    mfaFeedback.value = {
      tone: 'error',
      text: res.errorMessage ?? 'Código TOTP incorrecto.',
    };
  }
}

async function handleDisableFactor(factorId: string): Promise<void> {
  mfaFeedback.value = null;
  const res = await authStore.disableTotpFactor(factorId);
  if (res.ok) {
    mfaFeedback.value = {
      tone: 'success',
      text: 'Factor TOTP desactivado correctamente.',
    };
  } else {
    mfaFeedback.value = {
      tone: 'error',
      text: res.errorMessage ?? 'Se requiere sesión aal2 para desactivar 2FA.',
    };
  }
}

async function copyManualSecret(): Promise<void> {
  const secret = authStore.pendingEnrollment?.secret;
  if (!secret || typeof navigator === 'undefined' || !navigator.clipboard) {
    return;
  }
  await navigator.clipboard.writeText(secret);
  secretCopied.value = true;
  setTimeout(() => {
    secretCopied.value = false;
  }, 2000);
}

async function handleGlobalSignOut(): Promise<void> {
  await authStore.signOut('global');
  await router.push('/login');
}
</script>

<template>
  <section
    aria-labelledby="profile-couple-heading"
    data-testid="profile-and-couple-view"
    class="space-y-7"
  >
    <header class="flex flex-wrap items-end justify-between gap-4 border-b border-[#2E2924] pb-5">
      <div class="space-y-2">
        <PhaseArchitectureBadge
          phase="Fase 3"
          label="Identidad · Espacio de 2 · 2FA TOTP"
          tone="amber"
        />
        <h1
          id="profile-couple-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Perfil &amp; Espacio de Pareja
        </h1>
        <p class="text-sm text-[#A69D91]">
          Gestión de tu identidad editorial, vínculo compartido de dos miembros, llave 2FA TOTP y
          revocación global de sesiones.
        </p>
      </div>

      <AureaButton
        variant="danger"
        size="sm"
        :loading="authStore.isLoading"
        :disabled="isUnconfigured"
        data-testid="global-signout-button"
        @click="handleGlobalSignOut"
      >
        <LogOut :size="15" aria-hidden="true" />
        <span>Cerrar sesión en todos los dispositivos</span>
      </AureaButton>
    </header>

    <AureaStateCard
      v-if="authStore.isDatabasePaused"
      state="paused"
      title="Proyecto Supabase en pausa"
      :description="authStore.healthReport.summary"
    />

    <div
      v-if="isUnconfigured"
      role="status"
      data-testid="profile-unconfigured-notice"
      class="rounded-[16px] border border-[#D4A373]/35 bg-[#171513] p-4 text-xs leading-relaxed text-[#A69D91]"
    >
      Modo de inspección estructural activo: conecta
      <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">VITE_SUPABASE_URL</code> y
      <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">VITE_SUPABASE_ANON_KEY</code> en
      <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">.env.local</code> para cargar perfiles
      reales, avatares firmados y enrolamiento TOTP.
    </div>

    <div class="grid gap-6 lg:grid-cols-12">
      <!-- 1. Perfil Individual + Avatar Privado -->
      <AureaCard as="article" padding="lg" class="space-y-5 lg:col-span-7">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2 text-[#D4A373]">
            <UserRound :size="17" aria-hidden="true" />
            <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
              Perfil Individual
            </h2>
          </div>
          <AureaBadge v-if="authStore.memberSlot" tone="amber">
            SLOT {{ authStore.memberSlot.toUpperCase() }}
          </AureaBadge>
        </div>

        <!-- Avatar Privado con URL firmada temporal -->
        <div
          class="flex flex-wrap items-center gap-4 rounded-[16px] border border-[#2E2924] bg-[#211E1B]/75 p-4"
        >
          <div
            class="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#D4A373]/50 bg-[#0E0D0C] font-['Cormorant_Garamond'] text-xl font-semibold text-[#D4A373]"
          >
            <img
              v-if="authStore.profile?.avatarSignedUrl"
              :src="authStore.profile.avatarSignedUrl"
              :alt="`Foto de perfil de ${authStore.profile.displayName}`"
              data-testid="profile-avatar-image"
              class="h-full w-full object-cover"
            />
            <span v-else>{{ avatarInitials }}</span>
          </div>

          <div class="min-w-0 flex-1 space-y-1">
            <p class="text-xs font-medium text-[#F5F0E8]">
              Foto de perfil privada (JPEG, PNG o WebP · máx. 2 MB)
            </p>
            <p class="font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">
              Bucket privado <span class="text-[#F5F0E8]">avatars</span> · URL firmada temporal (sin
              URL pública permanente).
            </p>
          </div>

          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-[12px] border border-[#2E2924] bg-[#171513] px-3 py-2 text-xs font-medium text-[#F5F0E8] hover:border-[#D4A373]/60"
            :class="isUnconfigured ? 'pointer-events-none opacity-50' : ''"
          >
            <Camera :size="14" class="text-[#D4A373]" aria-hidden="true" />
            <span>Cambiar foto</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              data-testid="avatar-file-input"
              class="sr-only"
              :disabled="isUnconfigured"
              @change="handleAvatarSelected"
            />
          </label>
        </div>

        <p
          v-if="avatarFeedback"
          :role="avatarFeedback.tone === 'error' ? 'alert' : 'status'"
          data-testid="avatar-feedback"
          class="text-xs"
          :class="avatarFeedback.tone === 'error' ? 'text-[#D96B6B]' : 'text-[#7A9E7E]'"
        >
          {{ avatarFeedback.text }}
        </p>

        <form class="space-y-4" @submit.prevent="handleSaveProfile">
          <div class="space-y-1.5">
            <label
              for="profile-display-name"
              class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
            >
              Nombre en el archivo
            </label>
            <input
              id="profile-display-name"
              v-model="displayName"
              data-testid="profile-display-name-input"
              type="text"
              maxlength="80"
              placeholder="Tu nombre o apodo íntimo"
              :disabled="isUnconfigured"
              class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#6E665C] focus:border-[#D4A373] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div class="space-y-1.5">
            <label
              for="profile-bio"
              class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
            >
              Nota biográfica editorial (opcional)
            </label>
            <textarea
              id="profile-bio"
              v-model="bio"
              data-testid="profile-bio-input"
              rows="3"
              maxlength="280"
              placeholder="Una línea sobre lo que guardamos juntos..."
              :disabled="isUnconfigured"
              class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#6E665C] focus:border-[#D4A373] focus:outline-none disabled:opacity-60"
            />
          </div>

          <p
            v-if="profileFeedback"
            :role="profileFeedback.tone === 'error' ? 'alert' : 'status'"
            data-testid="profile-save-feedback"
            class="text-xs"
            :class="profileFeedback.tone === 'error' ? 'text-[#D96B6B]' : 'text-[#7A9E7E]'"
          >
            {{ profileFeedback.text }}
          </p>

          <AureaButton
            type="submit"
            variant="primary"
            :loading="authStore.isLoading"
            :disabled="isUnconfigured"
            data-testid="save-profile-button"
          >
            Guardar perfil
          </AureaButton>
        </form>
      </AureaCard>

      <!-- 2. Tarjeta Espacio Compartido de Pareja (Slots Miembro 1 y Miembro 2) -->
      <AureaCard as="article" padding="lg" accent-border class="space-y-5 lg:col-span-5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-[#C97B63]">
            <Heart :size="17" aria-hidden="true" />
            <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
              Espacio Compartido de Pareja
            </h2>
          </div>
          <AureaBadge tone="sage">MÁXIMO 2 MIEMBROS</AureaBadge>
        </div>

        <div class="rounded-[16px] border border-[#2E2924] bg-[#211E1B]/80 p-4">
          <p class="font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
            {{ authStore.couple?.spaceName ?? 'ÁUREA · Refugio Compartido' }}
          </p>
          <p class="mt-1 font-['JetBrains_Mono'] text-xs text-[#D4A373]">
            <template v-if="authStore.couple?.anniversaryDate">
              Aniversario: {{ authStore.couple.anniversaryDate }}
              <span v-if="daysTogether !== null"> · {{ daysTogether }} días juntos</span>
            </template>
            <template v-else>Aniversario pendiente de registrar</template>
          </p>
        </div>

        <div class="space-y-3" data-testid="couple-slots-list">
          <!-- Slot user_1 -->
          <div
            data-testid="couple-slot-user_1"
            class="flex items-center justify-between rounded-[14px] border border-[#2E2924] bg-[#0E0D0C]/80 px-4 py-3"
          >
            <div>
              <p
                class="font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#D4A373] uppercase"
              >
                Miembro 1 · user_1
              </p>
              <p class="text-sm font-medium text-[#F5F0E8]">
                {{ slotOneMember?.profile?.displayName ?? 'Pendiente de vinculación' }}
              </p>
              <p v-if="slotOneMember?.profile?.email" class="text-xs text-[#A69D91]">
                {{ slotOneMember.profile.email }}
              </p>
            </div>
            <AureaBadge :tone="slotOneMember ? 'sage' : 'muted'">
              {{ slotOneMember ? 'ACTIVO' : 'LIBRE' }}
            </AureaBadge>
          </div>

          <!-- Slot user_2 -->
          <div
            data-testid="couple-slot-user_2"
            class="flex items-center justify-between rounded-[14px] border border-[#2E2924] bg-[#0E0D0C]/80 px-4 py-3"
          >
            <div>
              <p
                class="font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#D4A373] uppercase"
              >
                Miembro 2 · user_2
              </p>
              <p class="text-sm font-medium text-[#F5F0E8]">
                {{ slotTwoMember?.profile?.displayName ?? 'Pendiente de vinculación' }}
              </p>
              <p v-if="slotTwoMember?.profile?.email" class="text-xs text-[#A69D91]">
                {{ slotTwoMember.profile.email }}
              </p>
            </div>
            <AureaBadge :tone="slotTwoMember ? 'sage' : 'muted'">
              {{ slotTwoMember ? 'ACTIVO' : 'LIBRE' }}
            </AureaBadge>
          </div>
        </div>
      </AureaCard>
    </div>

    <!-- 3. Panel de Seguridad 2FA TOTP -->
    <AureaCard as="article" padding="lg" class="space-y-5" data-testid="totp-security-panel">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2 text-[#7A9E7E]">
            <ShieldCheck :size="18" aria-hidden="true" />
            <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
              Seguridad 2FA TOTP (Segundo Factor)
            </h2>
          </div>
          <p class="text-xs text-[#A69D91]">
            Protege vuestras cartas selladas, fotografías y respaldos con códigos temporales RFC
            6238 (Aegis, Ente Auth, 1Password, Google Authenticator).
          </p>
        </div>

        <AureaBadge :tone="authStore.hasVerifiedTotp ? 'sage' : 'amber'">
          {{
            authStore.hasVerifiedTotp
              ? `2FA ACTIVO · ${(authStore.assuranceLevel ?? 'aal2').toUpperCase()}`
              : '2FA OPCIONAL NO ENROLADO'
          }}
        </AureaBadge>
      </div>

      <!-- Factores TOTP ya verificados -->
      <div v-if="authStore.verifiedTotpFactors.length > 0" class="space-y-2.5">
        <div
          v-for="factor in authStore.verifiedTotpFactors"
          :key="factor.id"
          data-testid="verified-totp-factor"
          class="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#7A9E7E]/35 bg-[#211E1B]/75 px-4 py-3"
        >
          <div>
            <p class="text-sm font-medium text-[#F5F0E8]">{{ factor.friendlyName }}</p>
            <p class="font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
              Factor TOTP verificado · ID {{ factor.id.slice(0, 8) }}
            </p>
          </div>

          <AureaButton
            variant="danger"
            size="sm"
            :loading="authStore.isLoading"
            data-testid="disable-totp-button"
            @click="handleDisableFactor(factor.id)"
          >
            <ShieldOff :size="14" aria-hidden="true" />
            <span>Desactivar 2FA</span>
          </AureaButton>
        </div>
      </div>

      <!-- Enrolamiento en curso: QR seguro en <img> (JAMÁS v-html) + clave manual -->
      <div
        v-if="authStore.pendingEnrollment"
        data-testid="totp-enrollment-box"
        class="grid gap-6 rounded-[16px] border border-[#D4A373]/45 bg-[#211E1B]/85 p-5 md:grid-cols-12"
      >
        <div class="flex flex-col items-center justify-center gap-3 md:col-span-4">
          <div class="rounded-2xl bg-white p-3 shadow-md">
            <img
              :src="authStore.pendingEnrollment.qrCodeDataUrl"
              alt="Código QR TOTP"
              data-testid="totp-qr-image"
              class="h-44 w-44 object-contain"
            />
          </div>
          <p class="text-center font-['JetBrains_Mono'] text-[10px] text-[#A69D91]">
            Escanea con tu app autenticadora
          </p>
        </div>

        <div class="space-y-4 md:col-span-8">
          <div class="space-y-1.5">
            <p class="font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase">
              Clave secreta manual (Base32)
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <code
                data-testid="totp-manual-secret"
                class="rounded-xl border border-[#2E2924] bg-[#0E0D0C] px-3 py-2 font-['JetBrains_Mono'] text-xs tracking-wider text-[#F5F0E8] select-all"
              >
                {{ authStore.pendingEnrollment.secret }}
              </code>
              <AureaButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="copy-totp-secret-button"
                @click="copyManualSecret"
              >
                <Check v-if="secretCopied" :size="14" class="text-[#7A9E7E]" aria-hidden="true" />
                <Copy v-else :size="14" aria-hidden="true" />
                <span>{{ secretCopied ? 'Copiada' : 'Copiar clave' }}</span>
              </AureaButton>
            </div>
          </div>

          <form class="space-y-3" @submit.prevent="handleConfirmEnrollment">
            <label
              for="totp-enroll-confirm-code"
              class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
            >
              Verifica el código de 6 dígitos para confirmar
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <input
                id="totp-enroll-confirm-code"
                v-model="totpVerificationCode"
                data-testid="totp-enroll-code-input"
                type="text"
                inputmode="numeric"
                maxlength="6"
                placeholder="000000"
                class="w-40 rounded-[14px] border border-[#2E2924] bg-[#0E0D0C] px-3.5 py-2 text-center font-['JetBrains_Mono'] text-lg tracking-[0.28em] text-[#F5F0E8] focus:border-[#D4A373] focus:outline-none"
              />
              <AureaButton
                type="submit"
                variant="primary"
                :loading="authStore.isLoading"
                data-testid="confirm-totp-enroll-button"
              >
                Activar 2FA TOTP
              </AureaButton>
              <AureaButton
                type="button"
                variant="ghost"
                :disabled="authStore.isLoading"
                @click="authStore.cancelTotpEnrollment()"
              >
                Cancelar
              </AureaButton>
            </div>
          </form>
        </div>
      </div>

      <!-- Botón para iniciar enrolamiento cuando aún no hay factor pendiente -->
      <div v-else-if="!authStore.hasVerifiedTotp" class="flex flex-wrap items-end gap-3 pt-1">
        <div class="space-y-1">
          <label
            for="totp-friendly-name"
            class="block font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#A69D91] uppercase"
          >
            Etiqueta del dispositivo
          </label>
          <input
            id="totp-friendly-name"
            v-model="totpFriendlyName"
            type="text"
            maxlength="50"
            :disabled="isUnconfigured"
            class="rounded-[12px] border border-[#2E2924] bg-[#211E1B] px-3 py-2 text-xs text-[#F5F0E8] focus:border-[#D4A373] focus:outline-none disabled:opacity-60"
          />
        </div>

        <AureaButton
          type="button"
          variant="secondary"
          :loading="authStore.isLoading"
          :disabled="isUnconfigured"
          data-testid="start-totp-enroll-button"
          @click="handleStartEnrollment"
        >
          <QrCode :size="15" class="text-[#D4A373]" aria-hidden="true" />
          <span>Configurar 2FA TOTP con QR</span>
        </AureaButton>
      </div>

      <p
        v-if="mfaFeedback"
        :role="mfaFeedback.tone === 'error' ? 'alert' : 'status'"
        data-testid="totp-panel-feedback"
        class="text-xs"
        :class="mfaFeedback.tone === 'error' ? 'text-[#D96B6B]' : 'text-[#7A9E7E]'"
      >
        {{ mfaFeedback.text }}
      </p>
    </AureaCard>
  </section>
</template>
