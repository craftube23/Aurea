<script setup lang="ts">
import { EyeOff, MapPin, ShieldCheck } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { usePreferencesStore } from '@/stores/preferences';

const preferencesStore = usePreferencesStore();

const pinnedChapters = [
  {
    id: 'loc-01',
    name: 'Café del Centro Histórico',
    city: 'Ciudad natal',
    coordsExact: 'Coordenadas aproximadas protegidas',
    coordsRevealed: 'Lat/Lon bajo sesión autenticada (Fase 6)',
  },
  {
    id: 'loc-02',
    name: 'Sendero de Niebla & Mirador',
    city: 'Escapada de otoño',
    coordsExact: 'Coordenadas aproximadas protegidas',
    coordsRevealed: 'Cluster MapLibre GL (Fase 6)',
  },
];
</script>

<template>
  <section aria-labelledby="map-heading" data-testid="memory-map-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <PhaseArchitectureBadge
            phase="Fase 6"
            label="MapLibre GL &amp; Clusters Privados (D18)"
            tone="amber"
          />
          <span
            data-testid="gps-privacy-seal"
            class="inline-flex items-center gap-1.5 rounded-full border border-[#7A9E7E]/40 bg-[#7A9E7E]/10 px-3 py-1 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]"
          >
            <ShieldCheck :size="12" aria-hidden="true" />
            <span>SELLO PRIVACIDAD GPS OPCIONAL</span>
          </span>
        </div>
        <h1
          id="map-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Mapa de Recuerdos
        </h1>
        <p class="text-sm text-[#A69D91]">
          Cartografía íntima opcional (Diseño D18). Ningún recuerdo exige GPS y puedes ocultar
          coordenadas exactas en cualquier momento.
        </p>
      </div>

      <button
        type="button"
        data-testid="toggle-gps-privacy-btn"
        :aria-pressed="preferencesStore.gpsPrivacyHidden"
        class="inline-flex items-center gap-2 rounded-[14px] border border-[#2E2924] bg-[#171513] px-4 py-2.5 text-xs font-medium text-[#F5F0E8] hover:border-[#D4A373]/50"
        @click="preferencesStore.toggleGpsPrivacy()"
      >
        <EyeOff :size="15" class="text-[#7A9E7E]" aria-hidden="true" />
        <span>
          {{
            preferencesStore.gpsPrivacyHidden
              ? 'Coordenadas exactas ocultas'
              : 'Coordenadas visibles en sesión'
          }}
        </span>
      </button>
    </header>

    <div class="grid gap-6 lg:grid-cols-12">
      <!-- Lienzo Cartográfico D18 -->
      <div
        class="relative flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 text-center lg:col-span-8"
      >
        <div
          class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(212,163,115,0.09),transparent_65%)]"
          aria-hidden="true"
        />
        <span
          class="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2E2924] bg-[#211E1B] text-[#D4A373]"
        >
          <MapPin :size="22" aria-hidden="true" />
        </span>
        <h2
          class="relative z-10 mt-4 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]"
        >
          Lienzo Cartográfico Oscuro · MapLibre GL
        </h2>
        <p class="relative z-10 mt-2 max-w-md text-xs leading-relaxed text-[#A69D91]">
          El motor vectorial con teselas oscuras libres de rastreo comercial se monta con carga
          diferida en Fase 6 únicamente cuando visitas esta vista.
        </p>
      </div>

      <!-- Lugares Recordados -->
      <aside
        class="space-y-3 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 lg:col-span-4"
      >
        <h2 class="font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
          Lugares con historia
        </h2>
        <div
          v-for="place in pinnedChapters"
          :key="place.id"
          class="rounded-[14px] border border-[#2E2924] bg-[#211E1B] p-3.5"
        >
          <p class="text-sm font-medium text-[#F5F0E8]">{{ place.name }}</p>
          <p class="text-xs text-[#A69D91]">{{ place.city }}</p>
          <p class="mt-2 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
            {{ preferencesStore.gpsPrivacyHidden ? place.coordsExact : place.coordsRevealed }}
          </p>
        </div>
      </aside>
    </div>
  </section>
</template>
