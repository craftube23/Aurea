<script setup lang="ts">
import { computed } from 'vue';
import { LoaderCircle } from '@lucide/vue';
import type { AureaButtonProps, AureaButtonSize, AureaButtonVariant } from './types';

const props = withDefaults(defineProps<AureaButtonProps>(), {
  variant: 'primary',
  size: 'md',
  loading: false,
  disabled: false,
  type: 'button',
  fullWidth: false,
});

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const isUnavailable = computed(() => props.disabled || props.loading);

const variantClasses: Record<AureaButtonVariant, string> = {
  primary:
    'border border-[#D4A373] bg-[#D4A373] text-[#0E0D0C] font-semibold enabled:hover:bg-[#dfB387] enabled:hover:border-[#dfB387]',
  secondary:
    'border border-[#2E2924] bg-[#211E1B] text-[#F5F0E8] font-medium enabled:hover:border-[#D4A373]/60 enabled:hover:bg-[#2a2622]',
  ghost:
    'border border-transparent bg-transparent text-[#A69D91] font-medium enabled:hover:bg-[#211E1B] enabled:hover:text-[#F5F0E8]',
  danger:
    'border border-[#D96B6B]/45 bg-[#D96B6B]/15 text-[#D96B6B] font-medium enabled:hover:bg-[#D96B6B]/25 enabled:hover:border-[#D96B6B]',
};

const sizeClasses: Record<AureaButtonSize, string> = {
  sm: 'min-h-8 px-3 py-1.5 text-xs gap-1.5 rounded-[8px]',
  md: 'min-h-10 px-4 py-2.5 text-sm gap-2 rounded-[14px]',
  lg: 'min-h-12 px-6 py-3 text-base gap-2.5 rounded-[14px]',
};

const spinnerSizes: Record<AureaButtonSize, number> = {
  sm: 14,
  md: 16,
  lg: 18,
};

function handleClick(event: MouseEvent): void {
  if (isUnavailable.value) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  emit('click', event);
}
</script>

<template>
  <button
    :type="props.type"
    :disabled="isUnavailable"
    :aria-busy="props.loading ? 'true' : undefined"
    :aria-disabled="isUnavailable ? 'true' : undefined"
    :data-variant="props.variant"
    :data-size="props.size"
    :class="[
      'inline-flex items-center justify-center select-none font-sans transition-all duration-150',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E0D0C]',
      'enabled:active:scale-[0.97] motion-reduce:transform-none',
      'disabled:cursor-not-allowed disabled:opacity-50',
      variantClasses[props.variant],
      sizeClasses[props.size],
      props.fullWidth ? 'w-full' : '',
    ]"
    @click="handleClick"
  >
    <LoaderCircle
      v-if="props.loading"
      :size="spinnerSizes[props.size]"
      class="shrink-0 animate-spin"
      aria-hidden="true"
      data-testid="aurea-button-spinner"
    />
    <span v-if="props.loading" class="sr-only">Cargando</span>
    <span class="inline-flex items-center gap-2">
      <slot />
    </span>
  </button>
</template>
