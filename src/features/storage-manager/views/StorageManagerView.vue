<script setup lang="ts">
import { AlertCircle, Cloud, Database, HardDrive, ServerOff, ShieldCheck } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

const storageNodes = [
  {
    id: 'drive-1',
    name: 'Google Drive · Cuenta 1 (Principal)',
    tier: 'Standard Tier ($0 · Sin Cloud Billing)',
    statusLabel: 'PENDIENTE OAUTH FASE 3/4',
    tone: 'amber' as const,
    reserve: 'Reserva personal protegida: 2.0 GB',
    detail:
      'Scope mínimo drive.file con PKCE S256. Tokens refresh_token tratados como revocables (manejo explícito de invalid_grant).',
    icon: HardDrive,
  },
  {
    id: 'drive-2',
    name: 'Google Drive · Cuenta 2 (Pareja)',
    tier: 'Standard Tier ($0 · Sin Cloud Billing)',
    statusLabel: 'PENDIENTE OAUTH FASE 3/4',
    tone: 'amber' as const,
    reserve: 'Reserva personal protegida: 2.0 GB',
    detail:
      'Segundo nodo de almacenamiento compartido sin mezclar archivos personales externos a la carpeta de ÁUREA.',
    icon: HardDrive,
  },
  {
    id: 'supabase-meta',
    name: 'Supabase PostgreSQL (Metadatos & Auth)',
    tier: 'Free Tier ($0 · Solo texto e índices)',
    statusLabel: 'SIN PINGS ARTIFICIALES',
    tone: 'sage' as const,
    reserve: 'Respaldo periódico de metadatos JSON/SQL',
    detail:
      'Almacena catálogo, cartas selladas y reservas atómicas upload_sessions (FOR UPDATE). Incluye detección honesta de estado project_paused.',
    icon: Database,
  },
  {
    id: 'backblaze-b2',
    name: 'Backblaze B2 (Respaldo Secundario Opcional)',
    tier: 'Opcional · Deshabilitado inicialmente',
    statusLabel: 'OPCIONAL CON DAILY CAPS $0',
    tone: 'muted' as const,
    reserve: 'Límite diario estricto en $0 USD',
    detail:
      'Solo se habilita manualmente si algún día se requiere espejo adicional sin tarjeta expuesta a cargos automáticos.',
    icon: Cloud,
  },
  {
    id: 'cloudflare-r2',
    name: 'Cloudflare R2',
    tier: 'Bloqueado por gobernanza de costos',
    statusLabel: 'DESHABILITADO · EXIGE TARJETA',
    tone: 'rose' as const,
    reserve: 'No elegible en modo cero facturación',
    detail:
      'Deshabilitado permanentemente en la arquitectura por exigir método de pago vinculado en cuenta Cloudflare.',
    icon: ServerOff,
  },
];
</script>

<template>
  <section aria-labelledby="storage-heading" data-testid="storage-manager-view" class="space-y-6">
    <header class="space-y-2 border-b border-[#2E2924] pb-5">
      <PhaseArchitectureBadge
        phase="Diseño D17"
        label="Gobernanza $0, Cuota Sin Doble Conteo &amp; Reserva 2 GB"
        tone="sage"
      />
      <h1
        id="storage-heading"
        class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
      >
        Almacenamiento &amp; Cuota ($0 Mode)
      </h1>
      <p class="max-w-3xl text-sm leading-relaxed text-[#A69D91]">
        Panel estructural fiel a <strong>D17</strong>. Objetivo operativo de
        <strong class="text-[#F5F0E8]">$0 USD</strong> sin vincular cuentas de facturación ni
        prometer gratuidad perpetua garantizada ante cambios externos de proveedores.
      </p>
    </header>

    <!-- Fórmula exacta sin doble conteo -->
    <div
      class="rounded-[20px] border border-[#D4A373]/35 bg-[#171513] p-6"
      data-testid="quota-formula-card"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span
          class="inline-flex items-center gap-1.5 font-['JetBrains_Mono'] text-xs text-[#D4A373]"
        >
          <ShieldCheck :size="15" aria-hidden="true" />
          <span>FÓRMULA QUOTASNAPSHOT · SIN DOBLE CONTEO</span>
        </span>
        <span class="font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">
          RESERVA PERSONAL MÍNIMA: 2 GB / CUENTA
        </span>
      </div>

      <p class="mt-3 text-xs leading-relaxed text-[#A69D91]">
        Como el campo <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">usage</code> de Google
        Drive API ya incluye los bytes subidos por ÁUREA, el cálculo descuenta primero
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]"
          >externalUsage = max(0, driveUsage - aureaCommittedBytes)</code
        >
        para no restar dos veces los recuerdos propios, y deduce además las reservas activas
        <code class="font-['JetBrains_Mono'] text-[#F5F0E8]">upload_sessions</code> más los
        <strong class="text-[#F5F0E8]">2 GB de margen personal intocable</strong>.
      </p>

      <div
        class="mt-4 flex items-start gap-2.5 rounded-xl border border-[#2E2924] bg-[#211E1B] p-3.5 text-xs text-[#A69D91]"
      >
        <AlertCircle :size="15" class="mt-0.5 shrink-0 text-[#D4A373]" aria-hidden="true" />
        <p>
          <strong class="text-[#F5F0E8]"
            >Nota regulatoria Google Drive API (1 de abril de 2027):</strong
          >
          permanecer estrictamente en <em>Standard Tier</em> sin vincular Cloud Billing (jamás
          activar <em>Scaled Tier</em> de pago). En migraciones entre cuentas, nunca borrar origen
          sin verificar hash SHA-256 íntegro en destino.
        </p>
      </div>
    </div>

    <!-- Tarjetas de Proveedores -->
    <div class="grid gap-4 md:grid-cols-2">
      <article
        v-for="node in storageNodes"
        :key="node.id"
        :data-testid="`storage-node-${node.id}`"
        class="flex flex-col justify-between rounded-[20px] border border-[#2E2924] bg-[#171513] p-5"
      >
        <div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span
              class="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2E2924] bg-[#211E1B] text-[#D4A373]"
            >
              <component :is="node.icon" :size="17" aria-hidden="true" />
            </span>
            <span
              class="rounded-full border px-2.5 py-1 font-['JetBrains_Mono'] text-[10px]"
              :class="{
                'border-[#D4A373]/40 bg-[#D4A373]/10 text-[#D4A373]': node.tone === 'amber',
                'border-[#7A9E7E]/40 bg-[#7A9E7E]/10 text-[#7A9E7E]': node.tone === 'sage',
                'border-[#C97B63]/40 bg-[#C97B63]/15 text-[#C97B63]': node.tone === 'rose',
                'border-[#2E2924] bg-[#211E1B] text-[#A69D91]': node.tone === 'muted',
              }"
            >
              {{ node.statusLabel }}
            </span>
          </div>

          <h2 class="mt-3 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            {{ node.name }}
          </h2>
          <p class="font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]">{{ node.tier }}</p>
          <p class="mt-2 text-xs leading-relaxed text-[#A69D91]">{{ node.detail }}</p>
        </div>

        <p
          class="mt-4 border-t border-[#2E2924] pt-3 font-['JetBrains_Mono'] text-[11px] text-[#A69D91]"
        >
          {{ node.reserve }}
        </p>
      </article>
    </div>
  </section>
</template>
