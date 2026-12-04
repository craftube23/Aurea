<script setup lang="ts">
import { RouterView } from 'vue-router';
import { Lock, ShieldCheck } from '@lucide/vue';
</script>

<template>
  <div
    class="grid min-h-screen bg-[#0E0D0C] font-['Plus_Jakarta_Sans'] text-[#F5F0E8] lg:grid-cols-12"
    data-testid="auth-layout"
  >
    <!-- Panel Visual Editorial Izquierdo (D01 Desktop / Cabecera M01 Mobile) -->
    <section
      class="relative flex flex-col justify-between overflow-hidden border-b border-[#2E2924] bg-[#171513] px-6 py-8 sm:px-10 lg:col-span-7 lg:border-r lg:border-b-0 lg:p-14"
      aria-label="Presentación editorial de ÁUREA"
    >
      <div
        class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(212,163,115,0.14),transparent_55%),radial-gradient(circle_at_80%_85%,rgba(201,123,99,0.12),transparent_50%)]"
        aria-hidden="true"
      />

      <!-- Sello Superior -->
      <div class="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p
            class="font-['Cormorant_Garamond'] text-3xl font-semibold tracking-[0.24em] text-[#F5F0E8]"
          >
            ÁUREA
          </p>
          <p class="mt-1 font-['JetBrains_Mono'] text-[11px] tracking-[0.16em] text-[#D4A373]">
            ARCHIVO PRIVADO · DOS PERSONAS · $0 MODE
          </p>
        </div>

        <span
          class="inline-flex items-center gap-1.5 rounded-full border border-[#2E2924] bg-[#211E1B]/90 px-3 py-1 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]"
        >
          <Lock :size="12" aria-hidden="true" />
          <span> ACCESO EXCLUSIVO 2 MIEMBROS </span>
        </span>
      </div>

      <!-- Cita Editorial Central -->
      <blockquote class="relative z-10 my-10 max-w-xl lg:my-0">
        <p
          class="font-['Cormorant_Garamond'] text-3xl leading-snug font-normal text-[#F5F0E8] italic sm:text-4xl lg:text-[44px]"
        >
          «Un refugio silencioso para guardar la luz de nuestros días, lejos del ruido y sin
          entregar nuestra memoria a ningún algoritmo.»
        </p>
        <footer class="mt-5 flex items-center gap-3 text-sm text-[#A69D91]">
          <span class="h-px w-8 bg-[#D4A373]" aria-hidden="true" />
          <span>Cine Íntimo &amp; Editorial · Diseño D01 / M01</span>
        </footer>
      </blockquote>

      <!-- Metadatos de Gobernanza y Seguridad -->
      <div
        class="relative z-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#2E2924] pt-5 font-['JetBrains_Mono'] text-[11px] text-[#A69D91]"
      >
        <span class="inline-flex items-center gap-1.5 text-[#7A9E7E]">
          <ShieldCheck :size="14" aria-hidden="true" />
          <span>PKCE S256 · DRIVE.FILE SCOPE</span>
        </span>
        <span>CACHE-CONTROL: NO-STORE EN MEDIOS</span>
        <span>SIN CLOUD BILLING ($0)</span>
      </div>
    </section>

    <!-- Panel de Acceso Derecho -->
    <main
      class="flex items-center justify-center bg-[#0E0D0C] px-6 py-10 sm:px-10 lg:col-span-5 lg:p-12"
    >
      <div class="w-full max-w-md">
        <slot>
          <RouterView />
        </slot>
      </div>
    </main>
  </div>
</template>
