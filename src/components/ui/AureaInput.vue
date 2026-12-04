<script setup lang="ts">
import { computed, useId } from 'vue';
import { CircleAlert, CircleCheck } from '@lucide/vue';
import type { AureaInputProps } from './types';

const props = withDefaults(defineProps<AureaInputProps>(), {
  modelValue: '',
  label: undefined,
  id: undefined,
  type: 'text',
  placeholder: undefined,
  error: undefined,
  success: undefined,
  hint: undefined,
  disabled: false,
  required: false,
  name: undefined,
  autocomplete: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  focus: [event: FocusEvent];
  blur: [event: FocusEvent];
}>();

const fallbackId = useId();
const inputId = computed(() => props.id || `aurea-input-${fallbackId}`);
const errorId = computed(() => `${inputId.value}-error`);
const successId = computed(() => `${inputId.value}-success`);
const hintId = computed(() => `${inputId.value}-hint`);

const hasError = computed(() => Boolean(props.error));
const hasSuccess = computed(() => !hasError.value && Boolean(props.success));

const describedBy = computed(() => {
  const ids: string[] = [];
  if (props.error) {
    ids.push(errorId.value);
  } else if (props.success) {
    ids.push(successId.value);
  }
  if (props.hint) {
    ids.push(hintId.value);
  }
  return ids.length > 0 ? ids.join(' ') : undefined;
});

const stateClasses = computed(() => {
  if (hasError.value) {
    return 'border-[#D96B6B] focus-visible:border-[#D96B6B] focus-visible:ring-[#D96B6B]';
  }
  if (hasSuccess.value) {
    return 'border-[#7A9E7E] focus-visible:border-[#7A9E7E] focus-visible:ring-[#7A9E7E]';
  }
  return 'border-[#2E2924] enabled:hover:border-[#D4A373]/45 focus-visible:border-[#D4A373] focus-visible:ring-[#D4A373]';
});

function handleInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  emit('update:modelValue', target.value);
}
</script>

<template>
  <div class="flex w-full flex-col gap-2">
    <label
      v-if="props.label"
      :for="inputId"
      class="font-mono text-xs font-medium tracking-[0.14em] uppercase text-[#D4A373]"
    >
      {{ props.label }}
      <span v-if="props.required" class="ml-0.5 text-[#C97B63]" aria-hidden="true">*</span>
    </label>

    <div class="relative flex items-center">
      <input
        :id="inputId"
        :name="props.name"
        :type="props.type"
        :value="props.modelValue"
        :placeholder="props.placeholder"
        :disabled="props.disabled"
        :required="props.required"
        :autocomplete="props.autocomplete"
        :aria-invalid="hasError ? 'true' : 'false'"
        :aria-describedby="describedBy"
        :class="[
          'w-full rounded-[14px] border bg-[#171513] px-4 py-2.5 text-sm text-[#F5F0E8] placeholder:text-[#6E665C] transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0E0D0C]',
          'disabled:cursor-not-allowed disabled:bg-[#171513]/60 disabled:text-[#6E665C] disabled:opacity-60',
          hasError || hasSuccess ? 'pr-10' : '',
          stateClasses,
        ]"
        @input="handleInput"
        @focus="emit('focus', $event)"
        @blur="emit('blur', $event)"
      />

      <CircleAlert
        v-if="hasError"
        :size="16"
        class="pointer-events-none absolute right-3.5 text-[#D96B6B]"
        aria-hidden="true"
      />
      <CircleCheck
        v-else-if="hasSuccess"
        :size="16"
        class="pointer-events-none absolute right-3.5 text-[#7A9E7E]"
        aria-hidden="true"
      />
    </div>

    <p v-if="props.error" :id="errorId" role="alert" class="text-xs font-medium text-[#D96B6B]">
      {{ props.error }}
    </p>
    <p
      v-else-if="props.success"
      :id="successId"
      role="status"
      class="text-xs font-medium text-[#7A9E7E]"
    >
      {{ props.success }}
    </p>
    <p v-if="props.hint" :id="hintId" class="text-xs text-[#A69D91]">
      {{ props.hint }}
    </p>
  </div>
</template>
