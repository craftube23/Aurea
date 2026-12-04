<script setup lang="ts">
import { Scissors } from '@lucide/vue';
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-12" data-testid="studio-tab-video-panel">
    <div
      class="flex min-h-[320px] flex-col items-center justify-center rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 text-center lg:col-span-8"
    >
      <Scissors :size="26" class="text-[#D4A373]" aria-hidden="true" />
      <h2 class="mt-3 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
        Mesa de Montaje &amp; Recorte de Video (D11)
      </h2>
      <p class="mt-1.5 max-w-md text-xs leading-relaxed text-[#A69D91]">
        Detección real de capacidades nativas en
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">MediaRecorder</code> (WebM vs MP4 según
        navegador) y alternativa opcional
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">FFmpeg.wasm</code>
        bajo carga diferida en Fase 5.
      </p>
    </div>

    <aside class="space-y-3 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 lg:col-span-4">
      <p class="font-['JetBrains_Mono'] text-xs text-[#D4A373]">ARQUITECTURA DE VIDEO D11</p>
      <div class="rounded-xl border border-[#2E2924] bg-[#211E1B] p-3.5 text-xs text-[#A69D91]">
        <p class="font-medium text-[#F5F0E8]">1. Recorte ligero en cliente</p>
        <p class="mt-1">
          Puntos de entrada/salida y fundido suave sin recodificación pesada innecesaria.
        </p>
      </div>
      <div class="rounded-xl border border-[#2E2924] bg-[#211E1B] p-3.5 text-xs text-[#A69D91]">
        <p class="font-medium text-[#F5F0E8]">2. Carga diferida de FFmpeg.wasm</p>
        <p class="mt-1">
          No penaliza el bundle inicial; se descarga solo al solicitar transcodificación explícita.
        </p>
      </div>
    </aside>
  </div>
</template>
