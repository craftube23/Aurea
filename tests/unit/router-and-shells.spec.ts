import { describe, expect, it, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import { createAureaRouter, aureaRoutes } from '@/router';
import { useNavigationStore, SIDEBAR_SECTIONS } from '@/stores/navigation';
import App from '@/App.vue';

describe('ÁUREA Router & Responsive Shells', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('registers all core workspace and auth routes', () => {
    const router = createAureaRouter(createMemoryHistory());
    const routeNames = router
      .getRoutes()
      .map((r) => r.name)
      .filter(Boolean);

    expect(aureaRoutes.length).toBeGreaterThanOrEqual(3);
    expect(routeNames).toEqual(
      expect.arrayContaining([
        'login',
        'dashboard',
        'gallery',
        'upload',
        'timeline',
        'albums',
        'memories-player',
        'memory-map',
        'creative-studio',
        'letters',
        'calendar',
        'bucket-list',
        'storage-manager',
        'settings',
      ]),
    );
  });

  it('redirects root path "/" to "/inicio" and updates document title', async () => {
    const router = createAureaRouter(createMemoryHistory());
    await router.push('/');
    await router.isReady();

    expect(router.currentRoute.value.path).toBe('/inicio');
    expect(document.title).toContain('ÁUREA');
  });

  it('tracks active navigation section and mobile Nosotros grouping in Pinia', () => {
    const nav = useNavigationStore();
    expect(SIDEBAR_SECTIONS).toHaveLength(11);

    nav.setActivePath('/almacenamiento');
    expect(nav.currentSection?.id).toBe('storage');
    expect(nav.isNosotrosRouteActive).toBe(true);

    nav.setActivePath('/galeria');
    expect(nav.currentSection?.id).toBe('gallery');
    expect(nav.isNosotrosRouteActive).toBe(false);
  });

  it('mounts App with RouterView and navigates between Login and Storage Manager', async () => {
    const pinia = createPinia();
    const router = createAureaRouter(createMemoryHistory());
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    });
    await flushPromises();
    expect(wrapper.text()).toContain('ÁUREA');

    await router.push('/almacenamiento');
    await flushPromises();
    expect(wrapper.text()).toContain('Almacenamiento');
  });
});
