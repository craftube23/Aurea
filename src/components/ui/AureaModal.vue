<script setup lang="ts">
import { computed, onBeforeUnmount, useId, watch } from 'vue';
import { X } from '@lucide/vue';
import type { AureaModalProps } from './types';

const props = withDefaults(defineProps<AureaModalProps>(), {
  subtitle: undefined,
  closeLabel: 'Cerrar ventana',
  teleport: false,
});

const emit = defineEmits<{
  close: [];
  'update:open': [value: boolean];
}>();

const baseId = useId();
const titleId = computed(() => `aurea-modal-title-${baseId}`);
const subtitleId = computed(() => `aurea-modal-subtitle-${baseId}`);

function requestClose(): void {
  emit('update:open', false);
  emit('close');
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) {
    event.preventDefault();
    requestClose();
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof window === 'undefined') return;
    if (isOpen) {
      window.addEventListener('keydown', handleKeydown);
    } else {
      window.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown);
  }
});
</script>

<template>
  <Teleport to="body" :disabled="!props.teleport">
    <div
      v-if="props.open"
      class="fixed inset-0 z-50 flex items-end justify-center bg-[#0E0D0C]/80 backdrop-blur-xs sm:items-center sm:p-6"
      data-testid="aurea-modal-backdrop"
      @click.self="requestClose"
    >
      <div
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="props.subtitle ? subtitleId : undefined"
        class="relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[20px] border border-[#2E2924] bg-[#171513] text-[#F5F0E8] shadow-[0_12px_32px_rgba(0,0,0,0.45)] sm:max-w-lg sm:rounded-[20px]"
      >
        <div class="flex justify-center pt-3 sm:hidden" aria-hidden="true">
          <span class="h-1 w-10 rounded-full bg-[#2E2924]" />
        </div>

        <header class="flex items-start justify-between gap-4 border-b border-[#2E2924] px-6 py-4">
          <div class="min-w-0">
            <h2
              :id="titleId"
              class="font-display text-2xl font-semibold tracking-wide text-[#F5F0E8]"
            >
              {{ props.title }}
            </h2>
            <p v-if="props.subtitle" :id="subtitleId" class="mt-1 text-xs text-[#A69D91]">
              {{ props.subtitle }}
            </p>
          </div>

          <button
            type="button"
            :aria-label="props.closeLabel"
            data-testid="aurea-modal-close"
            class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2E2924] bg-[#211E1B] text-[#A69D91] transition-colors hover:border-[#D4A373]/60 hover:text-[#F5F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373] active:scale-[0.97]"
            @click="requestClose"
          >
            <X :size="16" aria-hidden="true" />
          </button>
        </header>

        <div class="overflow-y-auto px-6 py-5 text-sm text-[#F5F0E8]">
          <slot />
        </div>

        <footer
          v-if="$slots.footer"
          class="flex items-center justify-end gap-3 border-t border-[#2E2924] bg-[#211E1B]/50 px-6 py-4"
        >
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
