<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { Camera, Film, Heart, LayoutGrid, MapPin, Play, Plus } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

type MediaFilter = 'all' | 'photo' | 'video' | 'favorites' | 'located';
type GridDensity = 'editorial' | 'compact';

interface StructuralMediaSlot {
  id: string;
  title: string;
  season: string;
  kind: 'photo' | 'video';
  favorite: boolean;
  hasLocation: boolean;
  aspect: string;
  codecNote: string;
}

const activeFilter = ref<MediaFilter>('all');
const density = ref<GridDensity>('editorial');

const structuralSlots: readonly StructuralMediaSlot[] = [
  {
    id: 'slot-01',
    title: 'Luz de tarde sobre la ventana norte',
    season: 'Otoño · Slot estructural #01',
    kind: 'photo',
    favorite: true,
    hasLocation: true,
    aspect: '35mm · 4032×3024 · EXIF preservado',
    codecNote: 'Ticket firmado HMAC corto (Fase 4)',
  },
  {
    id: 'slot-02',
    title: 'Caminata nocturna bajo lluvia suave',
    season: 'Invierno · Slot estructural #02',
    kind: 'video',
    favorite: true,
    hasLocation: false,
    aspect: '1080p · HTTP Range 206 Streaming',
    codecNote: 'Seeking sin caché SW (Fase 4)',
  },
  {
    id: 'slot-03',
    title: 'Sobremesa de domingo y café recién molido',
    season: 'Primavera · Slot estructural #03',
    kind: 'photo',
    favorite: false,
    hasLocation: false,
    aspect: 'Formato medio · Sin coordenadas GPS',
    codecNote: 'Miniatura privada bajo demanda (Fase 4)',
  },
  {
    id: 'slot-04',
    title: 'Mirador frente al mar al amanecer',
    season: 'Verano · Slot estructural #04',
    kind: 'photo',
    favorite: true,
    hasLocation: true,
    aspect: '24mm · Ubicación opcional protegida',
    codecNote: 'Drive Standard Tier · $0 Mode',
  },
];

const filterOptions: readonly { id: MediaFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'photo', label: 'Fotografías' },
  { id: 'video', label: 'Videos' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'located', label: 'Con mapa' },
];

const filteredSlots = computed<readonly StructuralMediaSlot[]>(() => {
  return structuralSlots.filter((slot) => {
    if (activeFilter.value === 'photo') return slot.kind === 'photo';
    if (activeFilter.value === 'video') return slot.kind === 'video';
    if (activeFilter.value === 'favorites') return slot.favorite;
    if (activeFilter.value === 'located') return slot.hasLocation;
    return true;
  });
});
</script>

<template>
  <section aria-labelledby="gallery-heading" data-testid="gallery-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <PhaseArchitectureBadge phase="Fase 4" label="Streaming &amp; Tickets HMAC" tone="amber" />
        <h1
          id="gallery-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Galería Multimedia
        </h1>
        <p class="text-sm text-[#A69D91]">
          Retícula editorial con filtros reactivos de interfaz. Los binarios reales se servirán vía
          Worker privado con encabezados
          <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">no-store</code>.
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <RouterLink
          to="/recuerdos"
          class="inline-flex items-center gap-1.5 rounded-[14px] border border-[#2E2924] bg-[#171513] px-3.5 py-2 text-xs font-medium text-[#F5F0E8] hover:border-[#D4A373]/40"
        >
          <Play :size="14" class="text-[#D4A373]" aria-hidden="true" />
          <span>Proyectar</span>
        </RouterLink>
        <RouterLink
          to="/subir"
          class="inline-flex items-center gap-1.5 rounded-[14px] bg-[#D4A373] px-3.5 py-2 text-xs font-semibold text-[#0E0D0C]"
        >
          <Plus :size="15" aria-hidden="true" />
          <span>Subir recuerdo</span>
        </RouterLink>
      </div>
    </header>

    <!-- Barra de Filtros Interactivos -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar recuerdos">
        <button
          v-for="option in filterOptions"
          :key="option.id"
          type="button"
          :data-testid="`gallery-filter-${option.id}`"
          :aria-pressed="activeFilter === option.id"
          class="rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
          :class="
            activeFilter === option.id
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91] hover:text-[#F5F0E8]'
          "
          @click="activeFilter = option.id"
        >
          {{ option.label }}
        </button>
      </div>

      <button
        type="button"
        data-testid="gallery-density-toggle"
        class="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2924] bg-[#171513] px-3 py-1.5 font-['JetBrains_Mono'] text-[11px] text-[#A69D91] hover:text-[#F5F0E8]"
        @click="density = density === 'editorial' ? 'compact' : 'editorial'"
      >
        <LayoutGrid :size="13" class="text-[#D4A373]" aria-hidden="true" />
        <span>Vista: {{ density === 'editorial' ? 'Editorial' : 'Compacta' }}</span>
      </button>
    </div>

    <!-- Retícula Estructural -->
    <div
      class="grid gap-4"
      :class="
        density === 'editorial' ? 'sm:grid-cols-2 lg:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'
      "
      data-testid="gallery-grid"
    >
      <article
        v-for="slot in filteredSlots"
        :key="slot.id"
        class="group flex flex-col justify-between rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 hover:border-[#D4A373]/40"
      >
        <div>
          <div
            class="flex aspect-16/10 flex-col justify-between rounded-[14px] border border-[#2E2924] bg-[#211E1B] p-4"
          >
            <div class="flex items-center justify-between text-xs text-[#A69D91]">
              <span
                class="inline-flex items-center gap-1.5 font-['JetBrains_Mono'] text-[11px] text-[#D4A373]"
              >
                <Camera v-if="slot.kind === 'photo'" :size="13" aria-hidden="true" />
                <Film v-else :size="13" aria-hidden="true" />
                <span>{{ slot.kind === 'photo' ? 'FOTOGRAFÍA' : 'CLIP DE VIDEO' }}</span>
              </span>
              <div class="flex items-center gap-2">
                <MapPin
                  v-if="slot.hasLocation"
                  :size="13"
                  class="text-[#7A9E7E]"
                  aria-label="Con ubicación opcional"
                />
                <Heart
                  v-if="slot.favorite"
                  :size="13"
                  class="text-[#C97B63]"
                  aria-label="Favorito"
                />
              </div>
            </div>

            <p class="font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">
              {{ slot.aspect }}
            </p>
          </div>

          <p
            class="mt-4 font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#A69D91] uppercase"
          >
            {{ slot.season }}
          </p>
          <h2 class="mt-1 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            {{ slot.title }}
          </h2>
        </div>

        <p
          class="mt-3 border-t border-[#2E2924] pt-2.5 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]"
        >
          {{ slot.codecNote }}
        </p>
      </article>
    </div>
  </section>
</template>
