import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export type MotionPreferenceMode = 'system' | 'reduce' | 'standard';

export const usePreferencesStore = defineStore('preferences', () => {
  const motionMode = ref<MotionPreferenceMode>('system');
  const systemReducedMotion = ref<boolean>(false);
  const gpsPrivacyHidden = ref<boolean>(true);

  function syncSystemMotionPreference(): void {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      systemReducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  syncSystemMotionPreference();

  const prefersReducedMotion = computed<boolean>(() => {
    if (motionMode.value === 'reduce') {
      return true;
    }
    if (motionMode.value === 'standard') {
      return false;
    }
    return systemReducedMotion.value;
  });

  function setMotionMode(mode: MotionPreferenceMode): void {
    motionMode.value = mode;
  }

  function setSystemReducedMotion(value: boolean): void {
    systemReducedMotion.value = value;
  }

  function toggleGpsPrivacy(): void {
    gpsPrivacyHidden.value = !gpsPrivacyHidden.value;
  }

  function setGpsPrivacyHidden(hidden: boolean): void {
    gpsPrivacyHidden.value = hidden;
  }

  return {
    motionMode,
    systemReducedMotion,
    gpsPrivacyHidden,
    prefersReducedMotion,
    syncSystemMotionPreference,
    setMotionMode,
    setSystemReducedMotion,
    toggleGpsPrivacy,
    setGpsPrivacyHidden,
  };
});
