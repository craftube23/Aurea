<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ArrowLeft, Film, Maximize2, Play, ShieldCheck, Volume2 } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
</script>

<template>
  <section
    aria-labelledby="memories-player-heading"
    data-testid="memories-player-view"
    class="space-y-6"
  >
    <header
      class="flex flex-wrap items-center justify-between gap-4 border-b border-[#2E2924] pb-4"
    >
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <RouterLink
            to="/galeria"
            class="inline-flex items-center gap-1 font-['JetBrains_Mono'] text-xs text-[#D4A373] hover:underline"
          >
            <ArrowLeft :size="13" aria-hidden="true" />
            <span>Volver a Galería</span>
          </RouterLink>
          <PhaseArchitectureBadge
            phase="Fase 4"
            label="HTTP Range 206/416 &amp; Seeking Privado"
            tone="amber"
          />
        </div>
        <h1
          id="memories-player-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8]"
        >
          Sala de Proyección · Recuerdos
        </h1>
      </div>
    </header>

    <!-- Lienzo Cinematográfico 16:9 -->
    <div
      class="overflow-hidden rounded-[20px] border border-[#2E2924] bg-[#171513] shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
    >
      <div
        class="flex aspect-video flex-col items-center justify-center bg-[#0E0D0C] p-6 text-center"
      >
        <span
          class="flex h-16 w-16 items-center justify-center rounded-full border border-[#D4A373]/50 bg-[#211E1B] text-[#D4A373]"
        >
          <Play :size="24" aria-hidden="true" />
        </span>
        <p class="mt-4 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
          Visor inmersivo preparado para streaming autenticado
        </p>
        <p class="mt-1.5 max-w-lg text-xs leading-relaxed text-[#A69D91]">
          En Fase 4 reproducirá secuencias fotográficas y video por rangos parciales (<code
            class="font-['JetBrains_Mono'] text-[#F5F0E8]"
            >206 Partial Content</code
          >) con renovación automática de tickets firmados.
        </p>
      </div>

      <!-- Barra de Controles Estructural -->
      <div
        class="flex flex-wrap items-center justify-between gap-4 border-t border-[#2E2924] bg-[#171513] px-5 py-3.5"
      >
        <div class="flex items-center gap-3 text-xs text-[#A69D91]">
          <Film :size="15" class="text-[#D4A373]" aria-hidden="true" />
          <span class="font-['JetBrains_Mono']">00:00 / --:--</span>
        </div>

        <div class="flex items-center gap-3 text-xs text-[#7A9E7E]">
          <ShieldCheck :size="14" aria-hidden="true" />
          <span class="font-['JetBrains_Mono'] text-[11px]"
            >SW BYPASS · CACHE-CONTROL: NO-STORE</span
          >
        </div>

        <div class="flex items-center gap-2 text-[#A69D91]">
          <Volume2 :size="16" aria-hidden="true" />
          <Maximize2 :size="16" aria-hidden="true" />
        </div>
      </div>
    </div>
  </section>
</template>
