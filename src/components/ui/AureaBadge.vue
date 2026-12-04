<script setup lang="ts">
import type { AureaBadgeProps, AureaBadgeTone } from './types';

const props = withDefaults(defineProps<AureaBadgeProps>(), {
  tone: 'amber',
});

const toneClasses: Record<AureaBadgeTone, string> = {
  amber: 'border-[#D4A373]/40 bg-[#D4A373]/12 text-[#D4A373]',
  sage: 'border-[#7A9E7E]/40 bg-[#7A9E7E]/12 text-[#7A9E7E]',
  rose: 'border-[#C97B63]/40 bg-[#C97B63]/12 text-[#C97B63]',
  danger: 'border-[#D96B6B]/40 bg-[#D96B6B]/12 text-[#D96B6B]',
  muted: 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]',
};
</script>

<template>
  <span
    :data-tone="props.tone"
    :class="[
      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-wide',
      toneClasses[props.tone],
    ]"
  >
    <slot />
  </span>
</template>
