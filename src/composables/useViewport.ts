import { computed, getCurrentInstance, onMounted, onUnmounted, ref } from 'vue';

export type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export const BREAKPOINT_DESKTOP = 1100;
export const BREAKPOINT_TABLET = 768;

const sharedWidth = ref<number>(
  typeof window !== 'undefined' ? window.innerWidth : BREAKPOINT_DESKTOP,
);

let activeListeners = 0;

function syncWindowWidth(): void {
  if (typeof window !== 'undefined') {
    sharedWidth.value = window.innerWidth;
  }
}

export function resolveViewportMode(width: number): ViewportMode {
  if (width >= BREAKPOINT_DESKTOP) {
    return 'desktop';
  }
  if (width >= BREAKPOINT_TABLET) {
    return 'tablet';
  }
  return 'mobile';
}

export function setViewportWidth(width: number): void {
  sharedWidth.value = Math.max(0, Math.round(width));
}

export function useViewport() {
  if (typeof window !== 'undefined') {
    sharedWidth.value = window.innerWidth;
  }

  const instance = getCurrentInstance();

  if (instance) {
    onMounted(() => {
      syncWindowWidth();
      if (activeListeners === 0 && typeof window !== 'undefined') {
        window.addEventListener('resize', syncWindowWidth, { passive: true });
      }
      activeListeners += 1;
    });

    onUnmounted(() => {
      activeListeners = Math.max(0, activeListeners - 1);
      if (activeListeners === 0 && typeof window !== 'undefined') {
        window.removeEventListener('resize', syncWindowWidth);
      }
    });
  }

  const mode = computed<ViewportMode>(() => resolveViewportMode(sharedWidth.value));
  const isDesktop = computed<boolean>(() => mode.value === 'desktop');
  const isTablet = computed<boolean>(() => mode.value === 'tablet');
  const isMobile = computed<boolean>(() => mode.value === 'mobile');
  const usesDesktopShell = computed<boolean>(
    () => mode.value === 'desktop' || mode.value === 'tablet',
  );

  return {
    width: computed<number>(() => sharedWidth.value),
    mode,
    isDesktop,
    isTablet,
    isMobile,
    usesDesktopShell,
    setViewportWidth,
  };
}
