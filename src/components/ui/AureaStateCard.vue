<script setup lang="ts">
import { computed } from 'vue';
import { CircleAlert, CirclePause, LoaderCircle, Sparkles } from '@lucide/vue';
import AureaBadge from './AureaBadge.vue';
import AureaButton from './AureaButton.vue';
import type { AureaBadgeTone, AureaButtonVariant, AureaStateCardProps } from './types';

const props = defineProps<AureaStateCardProps>();

const emit = defineEmits<{
  action: [];
}>();

const badgeMeta = computed<{ label: string; tone: AureaBadgeTone }>(() => {
  switch (props.state) {
    case 'loading':
      return { label: 'CARGANDO ARCHIVO', tone: 'amber' };
    case 'paused':
      return { label: 'MODO REPOSO · SUPABASE PAUSADO', tone: 'rose' };
    case 'error':
      return { label: 'ATENCIÓN REQUERIDA', tone: 'danger' };
    case 'empty':
    default:
      return { label: 'LIENZO EN CALMA', tone: 'muted' };
  }
});

const buttonVariant = computed<AureaButtonVariant>(() => {
  if (props.state === 'error') return 'danger';
  if (props.state === 'paused') return 'primary';
  return 'secondary';
});
</script>

<template>
  <section
    :role="props.state === 'error' ? 'alert' : 'status'"
    :aria-live="props.state === 'error' ? 'assertive' : 'polite'"
    :aria-busy="props.state === 'loading' ? 'true' : 'false'"
    :data-state="props.state"
    :class="[
      'flex flex-col items-center justify-center rounded-[20px] border bg-[#171513] px-6 py-10 text-center shadow-[0_12px_32px_rgba(0,0,0,0.45)]',
      props.state === 'error'
        ? 'border-[#D96B6B]/45'
        : props.state === 'paused'
          ? 'border-[#C97B63]/45'
          : 'border-[#2E2924]',
    ]"
  >
    <div
      :class="[
        'mb-4 flex h-12 w-12 items-center justify-center rounded-full border',
        props.state === 'error'
          ? 'border-[#D96B6B]/40 bg-[#D96B6B]/12 text-[#D96B6B]'
          : props.state === 'paused'
            ? 'border-[#C97B63]/40 bg-[#C97B63]/12 text-[#C97B63]'
            : 'border-[#D4A373]/35 bg-[#211E1B] text-[#D4A373]',
      ]"
    >
      <LoaderCircle
        v-if="props.state === 'loading'"
        :size="22"
        class="animate-spin"
        aria-hidden="true"
      />
      <CirclePause v-else-if="props.state === 'paused'" :size="22" aria-hidden="true" />
      <CircleAlert v-else-if="props.state === 'error'" :size="22" aria-hidden="true" />
      <Sparkles v-else :size="22" aria-hidden="true" />
    </div>

    <AureaBadge :tone="badgeMeta.tone" class="mb-3">
      {{ badgeMeta.label }}
    </AureaBadge>

    <h3 class="font-display text-2xl font-semibold tracking-wide text-[#F5F0E8]">
      {{ props.title }}
    </h3>

    <p class="mt-2 max-w-md text-sm leading-relaxed text-[#A69D91]">
      {{ props.description }}
    </p>

    <div
      v-if="props.state === 'loading'"
      data-testid="aurea-state-shimmer"
      aria-hidden="true"
      class="mt-6 flex w-full max-w-sm flex-col gap-2.5"
    >
      <div class="aurea-shimmer h-2.5 w-full rounded-full" />
      <div class="aurea-shimmer mx-auto h-2.5 w-4/5 rounded-full" />
      <div class="aurea-shimmer mx-auto h-2.5 w-3/5 rounded-full" />
    </div>

    <div v-if="props.actionLabel && props.state !== 'loading'" class="mt-6">
      <AureaButton :variant="buttonVariant" @click="emit('action')">
        {{ props.actionLabel }}
      </AureaButton>
    </div>

    <slot />
  </section>
</template>
