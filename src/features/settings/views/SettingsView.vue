<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ArrowRight, EyeOff, Settings, ShieldCheck, UserRound } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { useAuthStore } from '@/stores/auth';
import { usePreferencesStore, type MotionPreferenceMode } from '@/stores/preferences';

const authStore = useAuthStore();
const preferencesStore = usePreferencesStore();

const motionOptions: readonly { id: MotionPreferenceMode; label: string }[] = [
  { id: 'system', label: 'Según sistema' },
  { id: 'reduce', label: 'Movimiento reducido' },
  { id: 'standard', label: 'Transiciones suaves' },
];
</script>

<template>
  <section aria-labelledby="settings-heading" data-testid="settings-view" class="space-y-6">
    <header class="space-y-2 border-b border-[#2E2924] pb-5">
      <PhaseArchitectureBadge
        phase="Fase 2/3"
        label="Preferencias Locales &amp; Seguridad"
        tone="sage"
      />
      <h1
        id="settings-heading"
        class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
      >
        Configuración
      </h1>
      <p class="text-sm text-[#A69D91]">
        Ajustes de accesibilidad visual, privacidad de coordenadas y resumen de garantías del
        archivo.
      </p>
    </header>

    <!-- Acceso directo a Perfil, Espacio Compartido de Pareja y Seguridad 2FA TOTP -->
    <article
      class="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#D4A373]/40 bg-[#171513] p-6"
    >
      <div class="space-y-1.5">
        <div class="flex items-center gap-2 text-[#D4A373]">
          <UserRound :size="16" aria-hidden="true" />
          <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            Perfil, Espacio de Pareja &amp; Seguridad 2FA TOTP
          </h2>
        </div>
        <p class="text-xs leading-relaxed text-[#A69D91]">
          Administra tu nombre y avatar privado, consulta los slots
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">user_1</code> /
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">user_2</code>, configura 2FA TOTP
          (<code class="font-['JetBrains_Mono'] text-[#F5F0E8]">aal2</code>) o revoca sesiones
          globalmente.
        </p>
        <p class="font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
          Estado actual:
          {{
            authStore.isAuthenticated
              ? `Sesión activa (${authStore.memberSlot ?? 'pareja'} · ${authStore.assuranceLevel ?? 'aal1'})`
              : authStore.isConfigured
                ? 'Sin sesión autenticada'
                : 'Modo inspección local (.env pendiente)'
          }}
        </p>
      </div>

      <RouterLink
        to="/perfil"
        data-testid="settings-profile-link"
        class="inline-flex items-center gap-2 rounded-[14px] bg-[#D4A373] px-4 py-2.5 text-xs font-semibold text-[#0E0D0C] hover:bg-[#dfb387]"
      >
        <span>Abrir Perfil &amp; 2FA</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </RouterLink>
    </article>

    <div class="grid gap-5 lg:grid-cols-2">
      <!-- Movimiento Reducido -->
      <article class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6">
        <div class="flex items-center gap-2 text-[#D4A373]">
          <Settings :size="16" aria-hidden="true" />
          <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            Movimiento &amp; Accesibilidad
          </h2>
        </div>
        <p class="text-xs leading-relaxed text-[#A69D91]">
          Controla las transiciones de interfaz respetando
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">prefers-reduced-motion</code>.
        </p>

        <div class="flex flex-wrap gap-2" role="group" aria-label="Preferencia de movimiento">
          <button
            v-for="opt in motionOptions"
            :key="opt.id"
            type="button"
            :data-testid="`motion-option-${opt.id}`"
            :aria-pressed="preferencesStore.motionMode === opt.id"
            class="rounded-xl border px-3.5 py-2 text-xs font-medium"
            :class="
              preferencesStore.motionMode === opt.id
                ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
                : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]'
            "
            @click="preferencesStore.setMotionMode(opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
      </article>

      <!-- Privacidad GPS y PWA -->
      <article class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6">
        <div class="flex items-center gap-2 text-[#7A9E7E]">
          <ShieldCheck :size="16" aria-hidden="true" />
          <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            Privacidad por Defecto
          </h2>
        </div>

        <div
          class="flex items-center justify-between gap-3 rounded-xl border border-[#2E2924] bg-[#211E1B] p-3.5"
        >
          <div class="flex items-center gap-2.5">
            <EyeOff :size="15" class="text-[#D4A373]" aria-hidden="true" />
            <span class="text-xs text-[#F5F0E8]">Ocultar coordenadas GPS exactas en interfaz</span>
          </div>
          <button
            type="button"
            data-testid="settings-gps-toggle"
            class="rounded-full border px-3 py-1 font-['JetBrains_Mono'] text-[11px]"
            :class="
              preferencesStore.gpsPrivacyHidden
                ? 'border-[#7A9E7E] bg-[#7A9E7E]/15 text-[#7A9E7E]'
                : 'border-[#2E2924] bg-[#0E0D0C] text-[#A69D91]'
            "
            @click="preferencesStore.toggleGpsPrivacy()"
          >
            {{ preferencesStore.gpsPrivacyHidden ? 'OCULTO' : 'VISIBLE' }}
          </button>
        </div>

        <p class="font-['JetBrains_Mono'] text-[11px] leading-relaxed text-[#A69D91]">
          Service Worker restringido exclusivamente al shell estático público; fotos, videos y
          tickets firmados usan siempre Cache-Control: no-store.
        </p>
      </article>
    </div>
  </section>
</template>
