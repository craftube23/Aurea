<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckCircle2, Compass } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

type DreamFilter = 'all' | 'planned' | 'completed';

const filter = ref<DreamFilter>('all');

const dreams = [
  {
    id: 'dream-01',
    title: 'Ver auroras boreales desde una cabaña silenciosa',
    category: 'Viajes',
    status: 'planned' as const,
    note: 'Al cumplirse podrá enlazarse directamente con su álbum de recuerdos.',
  },
  {
    id: 'dream-02',
    title: 'Revelar nuestro primer fotolibro impreso de fin de año',
    category: 'Proyecto creativo',
    status: 'completed' as const,
    note: 'Maqueta conectada a las colecciones del Estudio Creativo.',
  },
];

const filteredDreams = computed(() => {
  if (filter.value === 'all') return dreams;
  return dreams.filter((d) => d.status === filter.value);
});
</script>

<template>
  <section aria-labelledby="bucket-heading" data-testid="bucket-list-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <PhaseArchitectureBadge
          phase="Fase 6"
          label="Lista Compartida &amp; Vínculo a Álbum"
          tone="amber"
        />
        <h1
          id="bucket-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Sueños &amp; Planes
        </h1>
        <p class="text-sm text-[#A69D91]">
          Deseos, rituales y lugares pendientes por vivir juntos, conectables a un recuerdo real al
          cumplirse.
        </p>
      </div>

      <div class="flex items-center gap-2" role="group" aria-label="Filtrar sueños y planes">
        <button
          type="button"
          class="rounded-full border px-3.5 py-1.5 text-xs"
          :class="
            filter === 'all'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="filter = 'all'"
        >
          Todos
        </button>
        <button
          type="button"
          class="rounded-full border px-3.5 py-1.5 text-xs"
          :class="
            filter === 'planned'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="filter = 'planned'"
        >
          Por vivir
        </button>
        <button
          type="button"
          class="rounded-full border px-3.5 py-1.5 text-xs"
          :class="
            filter === 'completed'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="filter = 'completed'"
        >
          Cumplidos
        </button>
      </div>
    </header>

    <div class="grid gap-4 md:grid-cols-2">
      <article
        v-for="dream in filteredDreams"
        :key="dream.id"
        class="rounded-[20px] border border-[#2E2924] bg-[#171513] p-5"
      >
        <div class="flex items-center justify-between">
          <span class="font-['JetBrains_Mono'] text-[11px] text-[#D4A373] uppercase">
            {{ dream.category }}
          </span>
          <span
            class="inline-flex items-center gap-1 font-['JetBrains_Mono'] text-[11px]"
            :class="dream.status === 'completed' ? 'text-[#7A9E7E]' : 'text-[#A69D91]'"
          >
            <CheckCircle2 v-if="dream.status === 'completed'" :size="13" aria-hidden="true" />
            <Compass v-else :size="13" aria-hidden="true" />
            <span>{{ dream.status === 'completed' ? 'CUMPLIDO' : 'POR VIVIR' }}</span>
          </span>
        </div>
        <h2 class="mt-2 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
          {{ dream.title }}
        </h2>
        <p class="mt-1.5 text-xs text-[#A69D91]">{{ dream.note }}</p>
      </article>
    </div>
  </section>
</template>
