<script setup lang="ts">
import { FolderHeart } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import EventsHighlightSection from '@/features/events/components/EventsHighlightSection.vue';

const curatedAlbums = [
  {
    id: 'alb-cotidiano',
    title: 'Pequeños Rituales Cotidianos',
    coverTone: 'Portada editorial · Luz cálida',
    meta: 'Colección curada compartida',
  },
  {
    id: 'alb-arquitectura',
    title: 'Ciudades Caminadas de Noche',
    coverTone: 'Portada editorial · Cine Noche',
    meta: 'Orden manual & notas al pie',
  },
  {
    id: 'alb-analogico',
    title: 'Texturas & Retratos Cercanos',
    coverTone: 'Portada editorial · Grano suave',
    meta: 'Derivados del Estudio Creativo',
  },
];
</script>

<template>
  <section aria-labelledby="albums-heading" data-testid="albums-view" class="space-y-8">
    <header class="space-y-2 border-b border-[#2E2924] pb-5">
      <PhaseArchitectureBadge phase="Fase 4" label="Álbumes &amp; Capítulos Curados" tone="amber" />
      <h1
        id="albums-heading"
        class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
      >
        Álbumes &amp; Eventos
      </h1>
      <p class="text-sm text-[#A69D91]">
        Colecciones editoriales con portada propia y capítulos narrativos para fechas clave.
      </p>
    </header>

    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="album in curatedAlbums"
        :key="album.id"
        class="rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 hover:border-[#D4A373]/40"
      >
        <div
          class="flex aspect-4/3 flex-col justify-between rounded-[14px] border border-[#2E2924] bg-[#211E1B] p-4"
        >
          <FolderHeart :size="18" class="text-[#D4A373]" aria-hidden="true" />
          <span class="font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">{{
            album.coverTone
          }}</span>
        </div>
        <h2 class="mt-4 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
          {{ album.title }}
        </h2>
        <p class="mt-1 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">{{ album.meta }}</p>
      </article>
    </div>

    <EventsHighlightSection />
  </section>
</template>
