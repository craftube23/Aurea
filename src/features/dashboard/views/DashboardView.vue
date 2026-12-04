<script setup lang="ts">
import { RouterLink } from 'vue-router';
import {
  ArrowRight,
  CalendarDays,
  HardDrive,
  Images,
  Mail,
  Play,
  Sparkles,
  WandSparkles,
} from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const quickModules = [
  {
    title: 'Galería Multimedia',
    subtitle: 'Fotografías y clips curados con tickets firmados HMAC',
    to: '/galeria',
    meta: 'FASE 4 · MEDIA STREAM',
    icon: Images,
  },
  {
    title: 'Estudio Creativo',
    subtitle: 'Revelado no destructivo, collages editoriales y corte de video',
    to: '/estudio',
    meta: 'FASE 5 · KONVA & VIDEO',
    icon: WandSparkles,
  },
  {
    title: 'Cartas & Cápsulas',
    subtitle: 'Borradores íntimos y cartas selladas hasta una fecha futura',
    to: '/cartas',
    meta: 'FASE 6 · BLOQUEO SERVIDOR',
    icon: Mail,
  },
  {
    title: 'Almacenamiento ($0)',
    subtitle: 'Cuota combinada sin doble conteo y reserva personal de 2 GB',
    to: '/almacenamiento',
    meta: 'STANDARD TIER · $0',
    icon: HardDrive,
  },
];
</script>

<template>
  <section aria-labelledby="dashboard-heading" data-testid="dashboard-view" class="space-y-8">
    <!-- Hero Editorial -->
    <header
      class="relative overflow-hidden rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 shadow-[0_12px_32px_rgba(0,0,0,0.45)] sm:p-8"
    >
      <div
        class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(212,163,115,0.13),transparent_50%)]"
        aria-hidden="true"
      />
      <div class="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div class="max-w-2xl space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="inline-flex items-center gap-1.5 font-['JetBrains_Mono'] text-[11px] tracking-[0.16em] text-[#D4A373] uppercase"
            >
              <Sparkles :size="13" aria-hidden="true" />
              <span>Inicio · Recuerdos Compartidos</span>
            </span>
            <PhaseArchitectureBadge
              phase="Fase 2"
              label="Shell &amp; Arquitectura Base"
              tone="sage"
            />
          </div>

          <h1
            id="dashboard-heading"
            class="font-['Cormorant_Garamond'] text-3xl leading-tight font-semibold text-[#F5F0E8] sm:text-5xl"
          >
            Nuestra memoria íntima, preservada con calma editorial
          </h1>

          <p class="text-sm leading-relaxed text-[#A69D91]">
            Estructura base de ÁUREA en modo presupuesto objetivo
            <span class="font-['JetBrains_Mono'] text-[#F5F0E8]">$0 USD</span>. Los metadatos reales
            desde Supabase y los flujos binarios hacia Google Drive Standard Tier se enlazan
            progresivamente a partir de Fase 3.
          </p>
        </div>

        <div class="flex flex-wrap gap-3">
          <RouterLink
            to="/subir"
            class="inline-flex items-center gap-2 rounded-[14px] bg-[#D4A373] px-4 py-2.5 text-sm font-semibold text-[#0E0D0C] hover:bg-[#dfb285]"
          >
            <span>+ Subir recuerdo</span>
          </RouterLink>
          <RouterLink
            to="/recuerdos"
            class="inline-flex items-center gap-2 rounded-[14px] border border-[#2E2924] bg-[#211E1B] px-4 py-2.5 text-sm font-medium text-[#F5F0E8] hover:border-[#D4A373]/50"
          >
            <Play :size="15" class="text-[#D4A373]" aria-hidden="true" />
            <span>Sala de Proyección</span>
          </RouterLink>
        </div>
      </div>
    </header>

    <!-- En un día como hoy + Próxima fecha -->
    <div class="grid gap-5 lg:grid-cols-12">
      <article
        class="rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 lg:col-span-7"
        aria-label="Cápsula En un día como hoy"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-['JetBrains_Mono'] text-[11px] tracking-wider text-[#D4A373] uppercase">
            EN UN DÍA COMO HOY · MAQUETA ESTRUCTURAL
          </span>
          <PhaseArchitectureBadge phase="Fase 4" label="Consulta Cronológica" tone="muted" />
        </div>
        <h2 class="mt-3 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
          Aquí aparecerán las memorias capturadas en esta misma fecha en años anteriores
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-[#A69D91]">
          Sin inventar recuerdos falsos: al conectar el catálogo real en Fase 4, este bloque
          priorizará fotografías y cartas desbloqueadas con reproducción directa sin caché pública.
        </p>
        <div class="mt-5">
          <RouterLink
            to="/linea-de-tiempo"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4A373] hover:underline"
          >
            <span>Explorar Línea de Tiempo</span>
            <ArrowRight :size="14" aria-hidden="true" />
          </RouterLink>
        </div>
      </article>

      <article
        class="rounded-[20px] border border-[#2E2924] bg-[#171513] p-6 lg:col-span-5"
        aria-label="Resumen de hitos y almacenamiento"
      >
        <div class="flex items-center gap-2 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
          <CalendarDays :size="14" aria-hidden="true" />
          <span>ESTADO ARQUITECTÓNICO · $0 MODE</span>
        </div>
        <ul class="mt-4 space-y-3 text-xs text-[#A69D91]">
          <li
            class="flex items-center justify-between rounded-xl border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5"
          >
            <span>Reserva personal protegida por Drive</span>
            <span class="font-['JetBrains_Mono'] text-[#F5F0E8]">2.0 GB mín.</span>
          </li>
          <li
            class="flex items-center justify-between rounded-xl border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5"
          >
            <span>Caché PWA para fotos/videos privados</span>
            <span class="font-['JetBrains_Mono'] text-[#7A9E7E]">no-store</span>
          </li>
          <li
            class="flex items-center justify-between rounded-xl border border-[#2E2924] bg-[#211E1B] px-3.5 py-2.5"
          >
            <span>Cloudflare R2 (requiere tarjeta)</span>
            <span class="font-['JetBrains_Mono'] text-[#C97B63]">Deshabilitado</span>
          </li>
        </ul>
      </article>
    </div>

    <!-- Módulos Principales -->
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <RouterLink
        v-for="item in quickModules"
        :key="item.to"
        :to="item.to"
        class="group flex flex-col justify-between rounded-[20px] border border-[#2E2924] bg-[#171513] p-5 hover:border-[#D4A373]/50"
      >
        <div>
          <div class="flex items-center justify-between">
            <span
              class="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2E2924] bg-[#211E1B] text-[#D4A373]"
            >
              <component :is="item.icon" :size="18" aria-hidden="true" />
            </span>
            <span class="font-['JetBrains_Mono'] text-[10px] text-[#A69D91]">{{ item.meta }}</span>
          </div>
          <h3 class="mt-4 font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
            {{ item.title }}
          </h3>
          <p class="mt-1.5 text-xs leading-relaxed text-[#A69D91]">
            {{ item.subtitle }}
          </p>
        </div>
        <span
          class="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#D4A373] group-hover:translate-x-0.5"
        >
          <span>Abrir sección</span>
          <ArrowRight :size="13" aria-hidden="true" />
        </span>
      </RouterLink>
    </div>
  </section>
</template>
