<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, Lock, ShieldCheck } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const email = ref<string>('');
const accessPhrase = ref<string>('');
</script>

<template>
  <section aria-labelledby="login-heading" data-testid="login-view" class="space-y-7">
    <header class="space-y-3">
      <PhaseArchitectureBadge phase="Fase 3" label="Auth Real &amp; PKCE Pendiente" tone="amber" />
      <h1
        id="login-heading"
        class="font-['Cormorant_Garamond'] text-4xl font-semibold tracking-tight text-[#F5F0E8]"
      >
        Entrar al refugio
      </h1>
      <p class="text-sm leading-relaxed text-[#A69D91]">
        Espacio reservado exclusivamente para dos cuentas autorizadas en lista blanca. Ninguna
        sesión ni credencial real se simula en Fase 2.
      </p>
    </header>

    <form
      class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      @submit.prevent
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
          type="email"
          autocomplete="email"
          placeholder="miembro@archivo-privado.local"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
        />
      </div>

      <div class="space-y-1.5">
        <label
          for="aurea-access-phrase"
          class="block font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase"
        >
          Contraseña de acceso
        </label>
        <input
          id="aurea-access-phrase"
          v-model="accessPhrase"
          type="password"
          autocomplete="current-password"
          placeholder="••••••••••••"
          class="w-full rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#A69D91]/60 focus:border-[#D4A373] focus:outline-none"
        />
      </div>

      <button
        type="button"
        disabled
        aria-disabled="true"
        class="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-4 py-3 text-sm font-medium text-[#A69D91]"
      >
        <Lock :size="16" aria-hidden="true" />
        <span>Autenticación Supabase + OAuth PKCE se conecta en Fase 3</span>
      </button>

      <div
        class="rounded-xl border border-[#2E2924] bg-[#0E0D0C]/70 p-3.5 text-xs leading-relaxed text-[#A69D91]"
      >
        <p class="flex items-center gap-1.5 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
          <ShieldCheck :size="14" aria-hidden="true" />
          <span>HONESTIDAD DE FASE 2</span>
        </p>
        <p class="mt-1">
          El inicio de sesión real, validación de lista blanca de 2 usuarios, PKCE
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">S256</code> y manejo de
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">invalid_grant</code> se implementan
          en Fase 3 sobre Cloudflare Workers + Supabase Auth.
        </p>
      </div>
    </form>

    <div
      class="flex items-center justify-between rounded-[14px] border border-[#D4A373]/30 bg-[#171513] px-4 py-3.5"
    >
      <div>
        <p class="text-xs font-medium text-[#F5F0E8]">Revisión estructural Fase 2</p>
        <p class="text-[11px] text-[#A69D91]">Inspeccionar shells responsivos y vistas aprobadas</p>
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
