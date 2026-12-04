<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ChevronLeft, ChevronRight, Lock, Play, Plus } from '@lucide/vue';
import { useViewport } from '@/composables/useViewport';
import { useNavigationStore } from '@/stores/navigation';
import { usePreferencesStore } from '@/stores/preferences';
import NavSectionIcon from './NavSectionIcon.vue';

const route = useRoute();
const { isTablet } = useViewport();
const navigationStore = useNavigationStore();
const preferencesStore = usePreferencesStore();

const isCompactRail = computed<boolean>(
  () => isTablet.value && !navigationStore.isTabletRailExpanded,
);

const sidebarWidthClass = computed<string>(() =>
  isCompactRail.value ? 'w-[72px]' : 'w-[240px]',
);

const transitionClass = computed<string>(() =>
  preferencesStore.prefersReducedMotion ? '' : 'transition-all duration-200 ease-out',
);

function isSectionActive(targetPath: string): boolean {
  return route.path === targetPath || route.path.startsWith(`${targetPath}/`);
}
</script>

<template>
  <div
    class="flex min-h-screen bg-[#0E0D0C] font-['Plus_Jakarta_Sans'] text-[#F5F0E8]"
    data-testid="app-shell-desktop"
    :data-shell-mode="isTablet ? 'tablet-rail' : 'desktop-sidebar'"
  >
    <aside
      :class="[sidebarWidthClass, transitionClass]"
      class="sticky top-0 flex h-screen shrink-0 flex-col border-r border-[#2E2924] bg-[#171513] select-none"
      aria-label="Navegación principal de ÁUREA"
      data-testid="desktop-sidebar"
    >
      <!-- Cabecera Editorial -->
      <div
        class="flex items-center justify-between border-b border-[#2E2924] px-4 py-5"
        :class="isCompactRail ? 'justify-center px-2' : ''"
      >
        <RouterLink
          to="/inicio"
          class="group flex min-w-0 flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373]"
          :title="isCompactRail ? 'ÁUREA — Archivo Privado · $0 Mode' : undefined"
        >
          <span
            v-if="!isCompactRail"
            class="font-['Cormorant_Garamond'] text-2xl font-semibold tracking-[0.22em] text-[#F5F0E8]"
          >
            ÁUREA
          </span>
          <span
            v-else
            class="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4A373]/40 bg-[#211E1B] font-['Cormorant_Garamond'] text-xl font-semibold text-[#D4A373]"
          >
            Á
          </span>
          <span
            v-if="!isCompactRail"
            class="mt-1 flex items-center gap-1.5 font-['JetBrains_Mono'] text-[10px] tracking-[0.14em] text-[#D4A373]"
          >
            <Lock :size="10" aria-hidden="true" />
            <span>ARCHIVO PRIVADO · $0 MODE</span>
          </span>
        </RouterLink>

        <button
          v-if="isTablet"
          type="button"
          class="ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2E2924] bg-[#211E1B] text-[#A69D91] hover:border-[#D4A373]/50 hover:text-[#F5F0E8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373]"
          :aria-expanded="navigationStore.isTabletRailExpanded"
          :aria-label="
            navigationStore.isTabletRailExpanded
              ? 'Contraer barra lateral a modo rail'
              : 'Expandir barra lateral completa'
          "
          data-testid="tablet-rail-toggle"
          @click="navigationStore.toggleTabletRail()"
        >
          <ChevronLeft v-if="navigationStore.isTabletRailExpanded" :size="15" />
          <ChevronRight v-else :size="15" />
        </button>
      </div>

      <!-- Acción primaria ámbar: + Subir recuerdo -->
      <div class="px-3 pt-4 pb-2">
        <RouterLink
          to="/subir"
          class="flex items-center justify-center gap-2 rounded-[14px] bg-[#D4A373] px-3 py-2.5 text-sm font-semibold text-[#0E0D0C] shadow-[0_8px_24px_rgba(212,163,115,0.2)] hover:bg-[#dfB285] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F0E8]"
          :aria-label="isCompactRail ? 'Subir recuerdo' : undefined"
          :title="isCompactRail ? '+ Subir recuerdo' : undefined"
          data-testid="desktop-upload-cta"
        >
          <Plus :size="18" aria-hidden="true" class="shrink-0" />
          <span v-if="!isCompactRail">Subir recuerdo</span>
        </RouterLink>
      </div>

      <!-- Secciones de Navegación -->
      <nav class="flex-1 space-y-1 overflow-y-auto px-2.5 py-2" aria-label="Secciones del archivo">
        <RouterLink
          v-for="section in navigationStore.sections"
          :key="section.id"
          :to="section.to"
          :aria-current="isSectionActive(section.to) ? 'page' : undefined"
          :aria-label="isCompactRail ? section.label : undefined"
          :title="isCompactRail ? section.label : undefined"
          :data-testid="`nav-link-${section.id}`"
          class="group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373]"
          :class="[
            isCompactRail ? 'justify-center px-0' : '',
            isSectionActive(section.to)
              ? 'bg-[#211E1B] text-[#F5F0E8] shadow-[inset_2px_0_0_#D4A373]'
              : 'text-[#A69D91] hover:bg-[#211E1B]/60 hover:text-[#F5F0E8]',
          ]"
        >
          <span
            :class="
              isSectionActive(section.to)
                ? 'text-[#D4A373]'
                : 'text-[#A69D91] group-hover:text-[#D4A373]'
            "
          >
            <NavSectionIcon :name="section.icon" :size="18" />
          </span>
          <span v-if="!isCompactRail" class="truncate">{{ section.label }}</span>
        </RouterLink>
      </nav>

      <!-- Acceso rápido al Visor Cinematográfico + Estado $0 -->
      <div class="border-t border-[#2E2924] p-3">
        <RouterLink
          to="/recuerdos"
          :title="isCompactRail ? 'Modo Cine · Reproductor' : undefined"
          :aria-label="isCompactRail ? 'Modo Cine · Reproductor' : undefined"
          data-testid="desktop-player-link"
          class="flex items-center gap-2.5 rounded-xl border border-[#2E2924] bg-[#211E1B]/75 px-3 py-2 text-xs text-[#A69D91] hover:border-[#D4A373]/40 hover:text-[#F5F0E8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A373]"
          :class="isCompactRail ? 'justify-center px-0' : ''"
        >
          <Play :size="14" class="shrink-0 text-[#D4A373]" aria-hidden="true" />
          <div v-if="!isCompactRail" class="min-w-0 flex-1">
            <p class="truncate font-medium text-[#F5F0E8]">Sala de Proyección</p>
            <p class="truncate font-['JetBrains_Mono'] text-[10px] text-[#7A9E7E]">
              STANDARD TIER · $0
            </p>
          </div>
        </RouterLink>
      </div>
    </aside>

    <!-- Área Principal -->
    <div class="flex min-w-0 flex-1 flex-col">
      <main class="mx-auto w-full max-w-[1360px] flex-1 px-6 py-7 lg:px-10 lg:py-8">
        <slot />
      </main>
    </div>
  </div>
</template>
