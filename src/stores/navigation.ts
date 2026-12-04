import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

export type NavIconKey =
  | 'sparkles'
  | 'images'
  | 'clock'
  | 'folder-heart'
  | 'map-pin'
  | 'wand'
  | 'mail'
  | 'calendar'
  | 'compass'
  | 'hard-drive'
  | 'settings'
  | 'play';

export type StudioTab = 'photo' | 'collage' | 'video';

export interface NavigationSection {
  id: string;
  label: string;
  shortLabel: string;
  to: string;
  icon: NavIconKey;
  group: 'memories' | 'creative' | 'intimate' | 'system';
  inMobileNosotros?: boolean;
}

export const SIDEBAR_SECTIONS: readonly NavigationSection[] = [
  {
    id: 'dashboard',
    label: 'Inicio · Recuerdos',
    shortLabel: 'Inicio',
    to: '/inicio',
    icon: 'sparkles',
    group: 'memories',
  },
  {
    id: 'gallery',
    label: 'Galería Multimedia',
    shortLabel: 'Galería',
    to: '/galeria',
    icon: 'images',
    group: 'memories',
  },
  {
    id: 'timeline',
    label: 'Línea de Tiempo',
    shortLabel: 'Tiempo',
    to: '/linea-de-tiempo',
    icon: 'clock',
    group: 'memories',
    inMobileNosotros: true,
  },
  {
    id: 'albums',
    label: 'Álbumes & Eventos',
    shortLabel: 'Álbumes',
    to: '/albumes',
    icon: 'folder-heart',
    group: 'memories',
    inMobileNosotros: true,
  },
  {
    id: 'map',
    label: 'Mapa de Recuerdos',
    shortLabel: 'Mapa',
    to: '/mapa',
    icon: 'map-pin',
    group: 'memories',
    inMobileNosotros: true,
  },
  {
    id: 'studio',
    label: 'Estudio Creativo',
    shortLabel: 'Estudio',
    to: '/estudio',
    icon: 'wand',
    group: 'creative',
  },
  {
    id: 'letters',
    label: 'Cartas & Dedicatorias',
    shortLabel: 'Cartas',
    to: '/cartas',
    icon: 'mail',
    group: 'intimate',
    inMobileNosotros: true,
  },
  {
    id: 'calendar',
    label: 'Calendario',
    shortLabel: 'Calendario',
    to: '/calendario',
    icon: 'calendar',
    group: 'intimate',
    inMobileNosotros: true,
  },
  {
    id: 'bucket-list',
    label: 'Sueños & Planes',
    shortLabel: 'Sueños',
    to: '/suenos',
    icon: 'compass',
    group: 'intimate',
    inMobileNosotros: true,
  },
  {
    id: 'storage',
    label: 'Almacenamiento ($0)',
    shortLabel: 'Cuota $0',
    to: '/almacenamiento',
    icon: 'hard-drive',
    group: 'system',
    inMobileNosotros: true,
  },
  {
    id: 'settings',
    label: 'Configuración',
    shortLabel: 'Ajustes',
    to: '/configuracion',
    icon: 'settings',
    group: 'system',
    inMobileNosotros: true,
  },
];

export const MOBILE_NOSOTROS_PATHS: readonly string[] = [
  '/cartas',
  '/calendario',
  '/suenos',
  '/mapa',
  '/almacenamiento',
  '/configuracion',
  '/linea-de-tiempo',
  '/albumes',
  '/recuerdos',
];

export const useNavigationStore = defineStore('navigation', () => {
  const activePath = ref<string>('/inicio');
  const isTabletRailExpanded = ref<boolean>(false);
  const isMobileNosotrosOpen = ref<boolean>(false);
  const activeStudioTab = ref<StudioTab>('photo');

  const sections = computed<readonly NavigationSection[]>(() => SIDEBAR_SECTIONS);

  const mobileNosotrosSections = computed<readonly NavigationSection[]>(() =>
    SIDEBAR_SECTIONS.filter((section) => section.inMobileNosotros),
  );

  const currentSection = computed<NavigationSection | undefined>(() =>
    SIDEBAR_SECTIONS.find(
      (section) =>
        activePath.value === section.to || activePath.value.startsWith(`${section.to}/`),
    ),
  );

  const isNosotrosRouteActive = computed<boolean>(() =>
    MOBILE_NOSOTROS_PATHS.some(
      (prefix) => activePath.value === prefix || activePath.value.startsWith(`${prefix}/`),
    ),
  );

  function setActivePath(path: string): void {
    activePath.value = path;
    isMobileNosotrosOpen.value = false;
  }

  function toggleTabletRail(): void {
    isTabletRailExpanded.value = !isTabletRailExpanded.value;
  }

  function setTabletRailExpanded(expanded: boolean): void {
    isTabletRailExpanded.value = expanded;
  }

  function toggleMobileNosotros(): void {
    isMobileNosotrosOpen.value = !isMobileNosotrosOpen.value;
  }

  function closeMobileNosotros(): void {
    isMobileNosotrosOpen.value = false;
  }

  function setStudioTab(tab: StudioTab): void {
    activeStudioTab.value = tab;
  }

  return {
    activePath,
    isTabletRailExpanded,
    isMobileNosotrosOpen,
    activeStudioTab,
    sections,
    mobileNosotrosSections,
    currentSection,
    isNosotrosRouteActive,
    setActivePath,
    toggleTabletRail,
    setTabletRailExpanded,
    toggleMobileNosotros,
    closeMobileNosotros,
    setStudioTab,
  };
});
