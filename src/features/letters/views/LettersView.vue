<script setup lang="ts">
import { computed, ref } from 'vue';
import { CalendarClock, FileText, Lock, Mail, X } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';

type LetterStatus = 'draft' | 'sealed' | 'cancelled';
type FilterStatus = 'all' | 'draft' | 'sealed';

interface StructuralLetterItem {
  id: string;
  title: string;
  status: LetterStatus;
  unlockDateLabel?: string;
  excerpt: string;
  attachmentsNote: string;
}

const activeFilter = ref<FilterStatus>('all');

const letters = ref<StructuralLetterItem[]>([
  {
    id: 'letter-draft-01',
    title: 'Borrador: Notas para nuestro próximo invierno',
    status: 'draft',
    excerpt:
      'En estado Borrador (draft), tanto el texto como los archivos adjuntos permanecen editables por quien escribe antes de sellar.',
    attachmentsNote: '1 fotografía adjunta editable',
  },
  {
    id: 'letter-sealed-01',
    title: 'Cápsula sellada: Para abrir en nuestro aniversario',
    status: 'sealed',
    unlockDateLabel: '14 de octubre de 2027 · 08:00',
    excerpt:
      'Contenido y adjuntos bloqueados en servidor (RLS + Worker) hasta unlock_at. Ni siquiera la API devuelve el cuerpo antes de tiempo.',
    attachmentsNote: '2 adjuntos bloqueados hasta apertura',
  },
]);

const visibleLetters = computed<StructuralLetterItem[]>(() => {
  if (activeFilter.value === 'all') return letters.value;
  return letters.value.filter((item) => item.status === activeFilter.value);
});

function cancelSealedLetter(id: string): void {
  const found = letters.value.find((item) => item.id === id);
  if (found && found.status === 'sealed') {
    found.status = 'cancelled';
  }
}
</script>

<template>
  <section aria-labelledby="letters-heading" data-testid="letters-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <PhaseArchitectureBadge
          phase="Fase 6"
          label="Bloqueo en Servidor hasta unlock_at"
          tone="amber"
        />
        <h1
          id="letters-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Cartas &amp; Dedicatorias
        </h1>
        <p class="text-sm text-[#A69D91]">
          Correspondencia íntima con estados diferenciados: <strong>Borrador</strong> editable y
          <strong>Sellada hasta fecha futura</strong> con opción de cancelación por su autor.
        </p>
      </div>

      <div class="flex items-center gap-2" role="group" aria-label="Filtrar estado de cartas">
        <button
          type="button"
          data-testid="letters-filter-all"
          class="rounded-full border px-3.5 py-1.5 text-xs font-medium"
          :class="
            activeFilter === 'all'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="activeFilter = 'all'"
        >
          Todas
        </button>
        <button
          type="button"
          data-testid="letters-filter-draft"
          class="rounded-full border px-3.5 py-1.5 text-xs font-medium"
          :class="
            activeFilter === 'draft'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="activeFilter = 'draft'"
        >
          Borradores
        </button>
        <button
          type="button"
          data-testid="letters-filter-sealed"
          class="rounded-full border px-3.5 py-1.5 text-xs font-medium"
          :class="
            activeFilter === 'sealed'
              ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#171513] text-[#A69D91]'
          "
          @click="activeFilter = 'sealed'"
        >
          Selladas
        </button>
      </div>
    </header>

    <div class="grid gap-5 lg:grid-cols-2">
      <article
        v-for="letter in visibleLetters"
        :key="letter.id"
        :data-testid="`letter-card-${letter.id}`"
        class="flex flex-col justify-between rounded-[20px] border border-[#2E2924] bg-[#171513] p-6"
      >
        <div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span
              v-if="letter.status === 'draft'"
              class="inline-flex items-center gap-1.5 rounded-full border border-[#D4A373]/40 bg-[#D4A373]/10 px-3 py-1 font-['JetBrains_Mono'] text-[11px] text-[#D4A373]"
            >
              <FileText :size="12" aria-hidden="true" />
              <span>BORRADOR EDITABLE (DRAFT)</span>
            </span>

            <span
              v-else-if="letter.status === 'sealed'"
              class="inline-flex items-center gap-1.5 rounded-full border border-[#C97B63]/40 bg-[#C97B63]/15 px-3 py-1 font-['JetBrains_Mono'] text-[11px] text-[#C97B63]"
            >
              <Lock :size="12" aria-hidden="true" />
              <span>SELLADA HASTA FECHA FUTURA</span>
            </span>

            <span
              v-else
              class="inline-flex items-center gap-1.5 rounded-full border border-[#2E2924] bg-[#211E1B] px-3 py-1 font-['JetBrains_Mono'] text-[11px] text-[#A69D91]"
            >
              <Mail :size="12" aria-hidden="true" />
              <span>ENVÍO SELLADO CANCELADO</span>
            </span>

            <span
              v-if="letter.unlockDateLabel && letter.status === 'sealed'"
              class="inline-flex items-center gap-1 font-['JetBrains_Mono'] text-[11px] text-[#7A9E7E]"
            >
              <CalendarClock :size="13" aria-hidden="true" />
              <span>{{ letter.unlockDateLabel }}</span>
            </span>
          </div>

          <h2 class="mt-4 font-['Cormorant_Garamond'] text-2xl font-semibold text-[#F5F0E8]">
            {{ letter.title }}
          </h2>
          <p class="mt-2 text-xs leading-relaxed text-[#A69D91]">
            {{ letter.excerpt }}
          </p>
        </div>

        <div
          class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#2E2924] pt-4"
        >
          <span class="font-['JetBrains_Mono'] text-[11px] text-[#A69D91]">
            {{ letter.attachmentsNote }}
          </span>

          <button
            v-if="letter.status === 'sealed'"
            type="button"
            :data-testid="`cancel-sealed-${letter.id}`"
            class="inline-flex items-center gap-1.5 rounded-xl border border-[#C97B63]/50 bg-[#211E1B] px-3 py-1.5 text-xs font-medium text-[#C97B63] hover:bg-[#C97B63]/15"
            @click="cancelSealedLetter(letter.id)"
          >
            <X :size="13" aria-hidden="true" />
            <span>Cancelar carta sellada</span>
          </button>
        </div>
      </article>
    </div>
  </section>
</template>
