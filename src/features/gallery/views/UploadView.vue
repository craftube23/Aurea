<script setup lang="ts">
import { ref } from 'vue';
import { EyeOff, FileText, HardDrive, ShieldCheck, Upload } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const stripGpsBeforeUpload = ref<boolean>(true);

const pipelineStages = [
  {
    step: '01',
    title: 'Lectura EXIF local & Privacidad GPS',
    detail:
      'Extracción de fecha de captura original, cámara/lente y limpieza opcional de coordenadas antes de salir del dispositivo.',
  },
  {
    step: '02',
    title: 'SHA-256 incremental por chunks (Web Worker)',
    detail: 'Cálculo sin bloquear el hilo principal ni agotar RAM móvil en videos grandes.',
  },
  {
    step: '03',
    title: 'Reserva atómica de cuota (upload_sessions FOR UPDATE)',
    detail:
      'Verifica espacio libre respetando la reserva personal intocable de 2 GB por cuenta de Google Drive.',
  },
  {
    step: '04',
    title: 'Subida reanudable + Verificación de propiedad en servidor',
    detail:
      'Sesión firmada hacia Google Drive Standard Tier ($0) y confirmación de integridad antes de indexar.',
  },
];
</script>

<template>
  <section aria-labelledby="upload-heading" data-testid="upload-view" class="space-y-6">
    <header class="space-y-2 border-b border-[#2E2924] pb-5">
      <PhaseArchitectureBadge
        phase="Fase 4/5"
        label="Cola EXIF, Web Worker SHA-256 &amp; Subida Reanudable"
        tone="amber"
      />
      <h1
        id="upload-heading"
        class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
      >
        Subir Recuerdo al Archivo
      </h1>
      <p class="max-w-2xl text-sm text-[#A69D91]">
        Estructura real de la bandeja de ingesta e inspección EXIF. En Fase 2 no se simulan
        transferencias falsas: el transporte binario reanudable hacia Google Drive API se habilita
        tras el PoC técnico obligatorio de Fase 4.
      </p>
    </header>

    <div class="grid gap-6 lg:grid-cols-12">
      <!-- Zona de selección deshabilitada honestamente -->
      <div class="space-y-4 lg:col-span-7">
        <div
          class="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-[#D4A373]/45 bg-[#171513] px-6 py-12 text-center"
        >
          <span
            class="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2E2924] bg-[#211E1B] text-[#D4A373]"
          >
            <Upload :size="22" aria-hidden="true" />
          </span>
          <h2 class="mt-4 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            Bandeja de ingesta multimedia preparada
          </h2>
          <p class="mt-2 max-w-md text-xs leading-relaxed text-[#A69D91]">
            Formatos contemplados: JPEG, HEIC/AVIF, PNG, WebP, MP4 y WebM con verificación de hash
            SHA-256 por bloques y renovación de tickets en sesiones largas.
          </p>
          <span
            class="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-[#2E2924] bg-[#211E1B] px-4 py-2 font-['JetBrains_Mono'] text-[11px] text-[#D4A373]"
          >
            TRANSPORTE DRIVE API PENDIENTE DE FASE 4
          </span>
        </div>

        <!-- Control real de preferencia pre-subida -->
        <div
          class="flex items-center justify-between gap-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-5"
        >
          <div class="flex items-start gap-3">
            <EyeOff :size="18" class="mt-0.5 shrink-0 text-[#7A9E7E]" aria-hidden="true" />
            <div>
              <p class="text-sm font-medium text-[#F5F0E8]">
                Limpiar coordenadas EXIF GPS al ingerir
              </p>
              <p class="mt-0.5 text-xs text-[#A69D91]">
                Protege ubicaciones sensibles antes de almacenar el archivo original.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            :aria-checked="stripGpsBeforeUpload"
            data-testid="upload-gps-strip-switch"
            class="shrink-0 rounded-full border px-3 py-1 font-['JetBrains_Mono'] text-[11px]"
            :class="
              stripGpsBeforeUpload
                ? 'border-[#7A9E7E] bg-[#7A9E7E]/15 text-[#7A9E7E]'
                : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]'
            "
            @click="stripGpsBeforeUpload = !stripGpsBeforeUpload"
          >
            {{ stripGpsBeforeUpload ? 'ACTIVO' : 'CONSERVAR GPS' }}
          </button>
        </div>
      </div>

      <!-- Cola EXIF & Pipeline de Integridad -->
      <aside
        class="space-y-4 rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 lg:col-span-5"
      >
        <div class="flex items-center justify-between">
          <span
            class="inline-flex items-center gap-1.5 font-['JetBrains_Mono'] text-xs text-[#D4A373]"
          >
            <FileText :size="14" aria-hidden="true" />
            <span>ARQUITECTURA DE COLA EXIF</span>
          </span>
          <span class="font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">0 EN COLA</span>
        </div>

        <ol class="space-y-3">
          <li
            v-for="stage in pipelineStages"
            :key="stage.step"
            class="rounded-[14px] border border-[#2E2924] bg-[#211E1B] p-3.5"
          >
            <div class="flex items-center gap-2">
              <span class="font-['JetBrains_Mono'] text-[11px] text-[#D4A373]">{{
                stage.step
              }}</span>
              <h3 class="text-xs font-semibold text-[#F5F0E8]">{{ stage.title }}</h3>
            </div>
            <p class="mt-1 text-xs leading-relaxed text-[#A69D91]">{{ stage.detail }}</p>
          </li>
        </ol>

        <div
          class="flex items-center gap-2 border-t border-[#2E2924] pt-3 font-['JetBrains_Mono'] text-[11px] text-[#A69D91]"
        >
          <HardDrive :size="13" class="text-[#D4A373]" aria-hidden="true" />
          <span>Reserva mínima respetada: 2 GB libres por cuenta</span>
          <ShieldCheck :size="13" class="ml-auto text-[#7A9E7E]" aria-hidden="true" />
        </div>
      </aside>
    </div>
  </section>
</template>
