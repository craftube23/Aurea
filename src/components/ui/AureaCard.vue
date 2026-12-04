<script setup lang="ts">
import type { AureaCardPadding, AureaCardProps } from './types';

const props = withDefaults(defineProps<AureaCardProps>(), {
  elevated: false,
  interactive: false,
  accentBorder: false,
  padding: 'md',
  as: 'div',
});

const paddingClasses: Record<AureaCardPadding, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-5',
  lg: 'p-7',
};
</script>

<template>
  <component
    :is="props.as"
    :class="[
      'rounded-[20px] border transition-all duration-200',
      props.elevated ? 'bg-[#211E1B] shadow-[0_12px_32px_rgba(0,0,0,0.45)]' : 'bg-[#171513]',
      props.accentBorder ? 'border-[#D4A373]/70' : 'border-[#2E2924]',
      props.interactive
        ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[#D4A373]/60 hover:shadow-[0_12px_32px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373] motion-reduce:transform-none'
        : '',
      paddingClasses[props.padding],
    ]"
  >
    <header v-if="$slots.header" class="mb-4 border-b border-[#2E2924] pb-3">
      <slot name="header" />
    </header>
    <slot />
    <footer v-if="$slots.footer" class="mt-4 border-t border-[#2E2924] pt-3">
      <slot name="footer" />
    </footer>
  </component>
</template>
