import { getActivePinia, type Pinia } from 'pinia';
import type { RouteLocationNormalized, RouteLocationRaw, Router } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useNavigationStore } from '@/stores/navigation';

export function isPrivateWorkspaceRoute(to: RouteLocationNormalized): boolean {
  return to.matched.some((record) => record.meta.requiresAuth === true);
}

/**
 * Registra el guardia de navegación de Fase 3 para ÁUREA:
 * - Si `!authStore.isConfigured` (sin variables `.env.local`), mantiene el modo honesto
 *   de inspección estructural sin fingir sesión ni bloquear vistas locales.
 * - Si `authStore.isConfigured === true`, exige sesión autorizada de pareja (`user_1`/`user_2`),
 *   eleva a `/verificacion-2fa` cuando existe factor TOTP verificado en `aal1`, y redirige
 *   a `/login` ante ausencia de sesión, 3er usuario no autorizado o base en pausa.
 */
export function installAuthGuards(router: Router, pinia?: Pinia): void {
  router.beforeEach(async (to): Promise<boolean | RouteLocationRaw> => {
    const activePinia = pinia ?? getActivePinia();
    if (!activePinia) {
      return true;
    }

    const authStore = useAuthStore(activePinia);

    if (authStore.status === 'initializing') {
      await authStore.initialize();
    }

    if (!authStore.isConfigured || authStore.status === 'unconfigured') {
      return true;
    }

    const isPrivate = isPrivateWorkspaceRoute(to);

    if (authStore.status === 'mfa_required') {
      if (to.name === 'two-factor-challenge') {
        return true;
      }
      return {
        name: 'two-factor-challenge',
        query: isPrivate ? { redirect: to.fullPath } : undefined,
      };
    }

    if (authStore.status === 'unauthorized_member') {
      if (to.name === 'login') {
        return true;
      }
      return {
        name: 'login',
        query: { reason: 'unauthorized_member' },
      };
    }

    if (authStore.status === 'database_paused') {
      if (!isPrivate && to.name !== 'two-factor-challenge') {
        return true;
      }
      return {
        name: 'login',
        query: { reason: 'database_paused' },
      };
    }

    if (authStore.status === 'authenticated') {
      if (to.name === 'login' || to.name === 'two-factor-challenge') {
        return { path: '/inicio' };
      }
      return true;
    }

    // Estado `unauthenticated`
    if (isPrivate) {
      return {
        name: 'login',
        query: to.fullPath && to.fullPath !== '/inicio' ? { redirect: to.fullPath } : undefined,
      };
    }

    if (to.name === 'two-factor-challenge') {
      return { name: 'login' };
    }

    return true;
  });

  router.afterEach((to) => {
    const activePinia = pinia ?? getActivePinia();
    if (activePinia) {
      const navigationStore = useNavigationStore(activePinia);
      navigationStore.setActivePath(to.path);
    }
  });
}
