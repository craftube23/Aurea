<script setup lang="ts">
import { ref } from 'vue';
import { Clock } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const selectedYear = ref<string>('2026');
const years = ['2026', '2025', '2024'];

const chapters = [
  {
    period: ' Capítulo I · Invierno & Silencio',
    summary:
      'Agrupación cronológica automática por fecha EXIF verificada o fecha narrativa asignada.',
    countLabel: 'Estructura de capítulo editorial',
  },
  {
    period: 'Capítulo II · Días de Carretera',
    summary:
      'Cruza fotografías, videos cortos y cartas desbloqueadas en una sola secuencia continua.',
    countLabel: 'Índice paginado por cursor (Fase 4)',
  },
];
</script>

<template>
  <section aria-labelledby="timeline-heading" data-testid="timeline-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <PhaseArchitectureBadge
          phase="Fase 4"
          label="Cronología Indexada por Cursor"
          tone="amber"
        />
        <h1
          id="timeline-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Línea de Tiempo
        </h1>
        <p class="text-sm text-[#A69D91]">
          Recorrido editorial año por año y estación por estación de nuestra historia compartida.
        </p>
      </div>

      <div class="flex items-center gap-2" role="group" aria-label="Seleccionar año">
        <button
          v-for="year in years"
          :key="year"
          type="button"
          :aria-pressed="selectedYear === year"
          class="rounded-full border px-3.5 py-1.5 font-['JetBrains_Mono'] text-xs"
          :class="
            selectedYear === year
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="selectedYear = year"
        >
          {{ year }}
        </button>
      </div>
    </header>

    <div class="relative space-y-5 border-l border-[#2E2924] pl-6">
      <article
        v-for="chapter in chapters"
        :key="chapter.period"
        class="relative rounded-[20px] border border-[#2E2924] bg-[#171513] p-6"
      >
        <span
          class="absolute top-7 -left-[31px] flex h-4 w-4 items-center justify-center rounded-full border border-[#D4A373] bg-[#0E0D0C]"
          aria-hidden="true"
        />
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span
            class="inline-flex items-center gap-1.5 font-['JetBrains_Mono'] text-[11px] text-[#D4A373]"
          >
            <Clock :size="13" aria-hidden="true" />
            <span>AÑO {{ selectedYear }}</span>
          </span>
          <span class="font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">{{
            chapter.countLabel
          }}</span>
        </div>
        <h2 class="mt-2 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
          {{ chapter.period }}
        </h2>
        <p class="mt-1.5 text-sm text-[#A69D91]">{{ chapter.summary }}</p>
      </article>
    </div>
  </section>
</template>
