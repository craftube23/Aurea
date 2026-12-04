<script setup lang="ts">
import { CalendarDays, Heart, Lock } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const upcomingDates = [
  {
    id: 'cal-01',
    day: '14 OCT',
    title: 'Aniversario · Apertura de cápsula sellada',
    category: 'Hito anual & Carta futura',
    kind: 'sealed',
  },
  {
    id: 'cal-02',
    day: '28 NOV',
    title: 'Primer viaje juntos frente al mar',
    category: 'Efeméride compartida',
    kind: 'anniversary',
  },
];
</script>

<template>
  <section aria-labelledby="calendar-heading" data-testid="calendar-view" class="space-y-6">
    <header class="space-y-2 border-b border-[#2E2924] pb-5">
      <PhaseArchitectureBadge
        phase="Fase 6"
        label="Efemérides &amp; Aperturas Programadas"
        tone="amber"
      />
      <h1
        id="calendar-heading"
        class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
      >
        Calendario Íntimo
      </h1>
      <p class="text-sm text-[#A69D91]">
        Fechas significativas, aniversarios recurrentes y programación de cartas por desbloquearse.
      </p>
    </header>

    <div class="grid gap-4 md:grid-cols-2">
      <article
        v-for="item in upcomingDates"
        :key="item.id"
        class="flex items-start gap-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5"
      >
        <div
          class="flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-[14px] border border-[#2E2924] bg-[#211E1B] font-['JetBrains_Mono'] text-xs font-semibold text-[#D4A373]"
        >
          <CalendarDays :size="14" class="mb-1" aria-hidden="true" />
          <span>{{ item.day }}</span>
        </div>
        <div class="min-w-0 flex-1">
          <div
            class="flex items-center gap-1.5 font-['JetBrains_Mono'] text-[10px] text-[#7A9E7E] uppercase"
          >
            <Lock v-if="item.kind === 'sealed'" :size="11" aria-hidden="true" />
            <Heart v-else :size="11" aria-hidden="true" />
            <span>{{ item.category }}</span>
          </div>
          <h2 class="mt-1 font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
            {{ item.title }}
          </h2>
        </div>
      </article>
    </div>
  </section>
</template>
