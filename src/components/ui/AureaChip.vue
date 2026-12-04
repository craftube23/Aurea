<script setup lang="ts">
import { computed } from 'vue';
import type { AureaChipProps } from './types';

const props = withDefaults(defineProps<AureaChipProps>(), {
  active: false,
  count: undefined,
  disabled: false,
});

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const hasCount = computed(() => props.count !== undefined && props.count !== '');

function handleClick(event: MouseEvent): void {
  if (props.disabled) {
    event.preventDefault();
    return;
  }
  emit('click', event);
}
</script>

<template>
  <button
    type="button"
    :disabled="props.disabled"
    :aria-pressed="props.active ? 'true' : 'false'"
    :class="[
      'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all duration-150 select-none',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E0D0C]',
      'enabled:active:scale-[0.97] motion-reduce:transform-none',
      'disabled:cursor-not-allowed disabled:opacity-45',
      props.active
        ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#F5F0E8]'
        : 'border-[#2E2924] bg-[#171513] text-[#A69D91] enabled:hover:border-[#D4A373]/45 enabled:hover:bg-[#211E1B] enabled:hover:text-[#F5F0E8]',
    ]"
    @click="handleClick"
  >
    <span><slot /></span>
    <span
      v-if="hasCount"
      data-testid="aurea-chip-count"
      :class="[
        'inline-flex items-center justify-center rounded-full px-1.5 py-0.2 font-mono text-[11px] leading-4',
        props.active ? 'bg-[#D4A373]/25 text-[#D4A373]' : 'bg-[#211E1B] text-[#6E665C]',
      ]"
    >
      {{ props.count }}
    </span>
  </button>
</template>
