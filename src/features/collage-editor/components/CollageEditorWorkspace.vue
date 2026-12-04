<script setup lang="ts">
import { ref } from 'vue';
import { LayoutGrid } from '@lucide/vue';

const selectedTemplate = ref<string>('Díptico Editorial');
const paperTone = ref<'noche' | 'marfil'>('noche');

const templates = ['Díptico Editorial', 'Tríptico 35mm', 'Pliego Polaroid', 'Cuadrícula Íntima'];
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-12" data-testid="studio-tab-collage-panel">
    <div
      class="flex min-h-[320px] flex-col items-center justify-center rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 text-center lg:col-span-8"
    >
      <LayoutGrid :size="26" class="text-[#D4A373]" aria-hidden="true" />
      <h2 class="mt-3 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
        Compositor de Collage Editorial (D10)
      </h2>
      <p class="mt-1.5 max-w-md text-xs leading-relaxed text-[#A69D91]">
        Retículas tipográficas con pies de foto en Cormorant Garamond y exportación de alta
        resolución mediante
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">konva + vue-konva</code>
        en Fase 5.
      </p>
      <p class="mt-3 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
        PLANTILLA ACTIVA: {{ selectedTemplate.toUpperCase() }} · PAPEL {{ paperTone.toUpperCase() }}
      </p>
    </div>

    <aside class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 lg:col-span-4">
      <p class="font-['JetBrains_Mono'] text-xs text-[#D4A373]">RETÍCULAS D10</p>
      <div class="grid grid-cols-1 gap-2">
        <button
          v-for="tpl in templates"
          :key="tpl"
          type="button"
          class="rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium"
          :class="
            selectedTemplate === tpl
              ? 'border-[#D4A373] bg-[#211E1B] text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#211E1B]/60 text-[#A69D91]'
          "
          @click="selectedTemplate = tpl"
        >
          {{ tpl }}
        </button>
      </div>

      <div class="border-t border-[#2E2924] pt-3">
        <p class="mb-2 font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">FONDO DE PLIEGO</p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 rounded-xl border px-3 py-2 text-xs"
            :class="
              paperTone === 'noche'
                ? 'border-[#D4A373] bg-[#0E0D0C] text-[#F5F0E8]'
                : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]'
            "
            @click="paperTone = 'noche'"
          >
            Cine Noche
          </button>
          <button
            type="button"
            class="flex-1 rounded-xl border px-3 py-2 text-xs"
            :class="
              paperTone === 'marfil'
                ? 'border-[#D4A373] bg-[#F5F0E8] text-[#0E0D0C]'
                : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]'
            "
            @click="paperTone = 'marfil'"
          >
            Papel Cálido
          </button>
        </div>
      </div>
    </aside>
  </div>
</template>
