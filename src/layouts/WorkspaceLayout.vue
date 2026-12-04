<script setup lang="ts">
import { watch } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import { useViewport } from '@/composables/useViewport';
import { useNavigationStore } from '@/stores/navigation';
import AppShellDesktop from './AppShellDesktop.vue';
import AppShellMobile from './AppShellMobile.vue';

const route = useRoute();
const { usesDesktopShell } = useViewport();
const navigationStore = useNavigationStore();

watch(
  () => route.path,
  (newPath) => {
    navigationStore.setActivePath(newPath);
  },
  { immediate: true },
);
</script>

<template>
  <AppShellDesktop v-if="usesDesktopShell">
    <slot>
      <RouterView />
    </slot>
  </AppShellDesktop>
  <AppShellMobile v-else>
    <slot>
      <RouterView />
    </slot>
  </AppShellMobile>
</template>
