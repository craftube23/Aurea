import type { Pinia } from 'pinia';
import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router';
import AuthLayout from '@/layouts/AuthLayout.vue';
import WorkspaceLayout from '@/layouts/WorkspaceLayout.vue';
import { installAuthGuards } from './guards';

export const aureaRoutes: readonly RouteRecordRaw[] = [
  {
    path: '/login',
    component: AuthLayout,
    children: [
      {
        path: '',
        name: 'login',
        component: () => import('@/features/auth/views/LoginView.vue'),
        meta: { title: 'Acceso Privado · ÁUREA', layout: 'auth', requiresAuth: false },
      },
      {
        path: '/recuperar-clave',
        name: 'password-reset',
        component: () => import('@/features/auth/views/PasswordResetView.vue'),
        meta: { title: 'Recuperación de Acceso · ÁUREA', layout: 'auth', requiresAuth: false },
      },
      {
        path: '/verificacion-2fa',
        name: 'two-factor-challenge',
        component: () => import('@/features/auth/views/TwoFactorChallengeView.vue'),
        meta: { title: 'Verificación 2FA TOTP · ÁUREA', layout: 'auth', requiresAuth: false },
      },
    ],
  },
  {
    path: '/',
    redirect: '/inicio',
  },
  {
    path: '/',
    component: WorkspaceLayout,
    meta: { requiresAuth: true },
    children: [
      {
        path: 'inicio',
        name: 'dashboard',
        component: () => import('@/features/dashboard/views/DashboardView.vue'),
        meta: { title: 'Inicio · Recuerdos — ÁUREA', section: 'dashboard', requiresAuth: true },
      },
      {
        path: 'galeria',
        name: 'gallery',
        component: () => import('@/features/gallery/views/GalleryView.vue'),
        meta: { title: 'Galería Multimedia — ÁUREA', section: 'gallery', requiresAuth: true },
      },
      {
        path: 'subir',
        name: 'upload',
        component: () => import('@/features/gallery/views/UploadView.vue'),
        meta: { title: 'Subir Recuerdo — ÁUREA', section: 'upload', requiresAuth: true },
      },
      {
        path: 'linea-de-tiempo',
        name: 'timeline',
        component: () => import('@/features/timeline/views/TimelineView.vue'),
        meta: { title: 'Línea de Tiempo — ÁUREA', section: 'timeline', requiresAuth: true },
      },
      {
        path: 'albumes',
        name: 'albums',
        component: () => import('@/features/albums/views/AlbumsView.vue'),
        meta: { title: 'Álbumes & Eventos — ÁUREA', section: 'albums', requiresAuth: true },
      },
      {
        path: 'recuerdos',
        name: 'memories-player',
        component: () => import('@/features/memories/views/MemoriesPlayerView.vue'),
        meta: { title: 'Sala de Proyección — ÁUREA', section: 'memories', requiresAuth: true },
      },
      {
        path: 'mapa',
        name: 'memory-map',
        component: () => import('@/features/map/views/MemoryMapView.vue'),
        meta: { title: 'Mapa de Recuerdos — ÁUREA', section: 'map', requiresAuth: true },
      },
      {
        path: 'estudio',
        name: 'creative-studio',
        component: () => import('@/features/photo-editor/views/CreativeStudioView.vue'),
        meta: { title: 'Estudio Creativo — ÁUREA', section: 'studio', requiresAuth: true },
      },
      {
        path: 'cartas',
        name: 'letters',
        component: () => import('@/features/letters/views/LettersView.vue'),
        meta: { title: 'Cartas & Dedicatorias — ÁUREA', section: 'letters', requiresAuth: true },
      },
      {
        path: 'calendario',
        name: 'calendar',
        component: () => import('@/features/calendar/views/CalendarView.vue'),
        meta: { title: 'Calendario — ÁUREA', section: 'calendar', requiresAuth: true },
      },
      {
        path: 'suenos',
        name: 'bucket-list',
        component: () => import('@/features/bucket-list/views/BucketListView.vue'),
        meta: { title: 'Sueños & Planes — ÁUREA', section: 'bucket-list', requiresAuth: true },
      },
      {
        path: 'almacenamiento',
        name: 'storage-manager',
        component: () => import('@/features/storage-manager/views/StorageManagerView.vue'),
        meta: { title: 'Almacenamiento ($0) — ÁUREA', section: 'storage', requiresAuth: true },
      },
      {
        path: 'configuracion',
        name: 'settings',
        component: () => import('@/features/settings/views/SettingsView.vue'),
        meta: { title: 'Configuración — ÁUREA', section: 'settings', requiresAuth: true },
      },
      {
        path: 'perfil',
        name: 'profile',
        component: () => import('@/features/settings/views/ProfileAndCoupleView.vue'),
        meta: {
          title: 'Perfil & Espacio de Pareja — ÁUREA',
          section: 'profile',
          requiresAuth: true,
        },
      },
    ],
  },
];

export function createAureaRouter(
  history: RouterHistory = createWebHistory(),
  pinia?: Pinia,
): Router {
  const instance = createRouter({
    history,
    routes: [...aureaRoutes],
    scrollBehavior(_to, _from, savedPosition) {
      if (savedPosition) {
        return savedPosition;
      }
      return { top: 0 };
    },
  });

  installAuthGuards(instance, pinia);

  instance.afterEach((to) => {
    if (typeof document !== 'undefined' && typeof to.meta.title === 'string') {
      document.title = to.meta.title;
    }
  });

  return instance;
}

const router = createAureaRouter();

export default router;
export { installAuthGuards } from './guards';
