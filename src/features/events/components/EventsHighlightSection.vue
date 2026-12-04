<script setup lang="ts">
import { Sparkles } from '@lucide/vue';

const milestoneEvents = [
  {
    id: 'ev-anniversary',
    title: 'Aniversarios & Celebraciones Íntimas',
    dateLabel: 'Hito recurrente',
    note: 'Agrupa recuerdos, dedicatorias y selección musical o visual de cada celebración.',
  },
  {
    id: 'ev-trips',
    title: 'Escapadas & Bitácoras de Viaje',
    dateLabel: 'Capítulos multifecha',
    note: 'Conecta álbumes fotográficos con puntos opcionales del Mapa de Recuerdos.',
  },
];
</script>

<template>
  <div class="space-y-3" data-testid="events-highlight-section">
    <div class="flex items-center gap-2">
      <Sparkles :size="15" class="text-[#D4A373]" aria-hidden="true" />
      <h2 class="font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
        Eventos Especiales
      </h2>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <article
        v-for="ev in milestoneEvents"
        :key="ev.id"
        class="rounded-[20px] border border-[#2E2924] bg-[#171513] p-5"
      >
        <p class="font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#C97B63] uppercase">
          {{ ev.dateLabel }}
        </p>
        <h3 class="mt-1.5 font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
          {{ ev.title }}
        </h3>
        <p class="mt-1.5 text-xs leading-relaxed text-[#A69D91]">{{ ev.note }}</p>
      </article>
    </div>
  </div>
</template>
