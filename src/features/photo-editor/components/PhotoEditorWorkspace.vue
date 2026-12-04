<script setup lang="ts">
import { ref } from 'vue';
import { SlidersHorizontal, SunMedium } from '@lucide/vue';

const warmth = ref<number>(18);
const exposure = ref<number>(4);
const filmGrain = ref<number>(12);
const activePreset = ref<string>('Cine Ámbar');

const presets = ['Original', 'Cine Ámbar', 'Terciopelo Nocturno', 'Blanco & Plata'];
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-12" data-testid="studio-tab-photo-panel">
    <div
      class="flex min-h-[320px] flex-col items-center justify-center rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 text-center lg:col-span-8"
    >
      <SunMedium :size="26" class="text-[#D4A373]" aria-hidden="true" />
      <h2 class="mt-3 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
        Mesa de Revelado Fotográfico (D09)
      </h2>
      <p class="mt-1.5 max-w-md text-xs leading-relaxed text-[#A69D91]">
        Edición no destructiva sobre lienzo
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">konva + vue-konva</code>
        prevista en Fase 5. Guarda siempre el archivo original intacto y genera derivado verificado.
      </p>
      <div class="mt-5 flex flex-wrap justify-center gap-2">
        <button
          v-for="preset in presets"
          :key="preset"
          type="button"
          class="rounded-full border px-3 py-1 text-xs"
          :class="
            activePreset === preset
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]'
          "
          @click="activePreset = preset"
        >
          {{ preset }}
        </button>
      </div>
    </div>

    <aside class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 lg:col-span-4">
      <div class="flex items-center gap-2 font-['JetBrains_Mono'] text-xs text-[#D4A373]">
        <SlidersHorizontal :size="14" aria-hidden="true" />
        <span>PARÁMETROS D09 · {{ activePreset.toUpperCase() }}</span>
      </div>

      <label class="block space-y-1 text-xs text-[#A69D91]">
        <span class="flex justify-between">
          <span>Exposición</span>
          <span class="font-['JetBrains_Mono'] text-[#F5F0E8]">+{{ exposure }}%</span>
        </span>
        <input
          v-model.number="exposure"
          type="range"
          min="-50"
          max="50"
          class="w-full accent-[#D4A373]"
        />
      </label>

      <label class="block space-y-1 text-xs text-[#A69D91]">
        <span class="flex justify-between">
          <span>Calidez Áurea</span>
          <span class="font-['JetBrains_Mono'] text-[#F5F0E8]">+{{ warmth }}</span>
        </span>
        <input
          v-model.number="warmth"
          type="range"
          min="0"
          max="40"
          class="w-full accent-[#D4A373]"
        />
      </label>

      <label class="block space-y-1 text-xs text-[#A69D91]">
        <span class="flex justify-between">
          <span>Grano Editorial 35mm</span>
          <span class="font-['JetBrains_Mono'] text-[#F5F0E8]">{{ filmGrain }}%</span>
        </span>
        <input
          v-model.number="filmGrain"
          type="range"
          min="0"
          max="35"
          class="w-full accent-[#D4A373]"
        />
      </label>
    </aside>
  </div>
</template>
