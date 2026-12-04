<script setup lang="ts">
import { Layers } from '@lucide/vue';

withDefaults(
  defineProps<{
    phase: string;
    label: string;
    tone?: 'amber' | 'sage' | 'rose' | 'muted';
  }>(),
  {
    tone: 'amber',
  },
);

const toneClasses: Record<'amber' | 'sage' | 'rose' | 'muted', string> = {
  amber: 'border-[#D4A373]/35 bg-[#D4A373]/10 text-[#D4A373]',
  sage: 'border-[#7A9E7E]/35 bg-[#7A9E7E]/10 text-[#7A9E7E]',
  rose: 'border-[#C97B63]/35 bg-[#C97B63]/10 text-[#C97B63]',
  muted: 'border-[#2E2924] bg-[#211E1B] text-[#A69D91]',
};
</script>

<template>
  <span
    :class="toneClasses[tone]"
    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-['JetBrains_Mono'] text-[11px] tracking-wider uppercase"
    data-testid="phase-architecture-badge"
  >
    <Layers :size="12" aria-hidden="true" />
    <span>{{ phase }} · {{ label }}</span>
  </span>
</template>
