import { test, expect } from '@playwright/test';

test.describe('ÁUREA Phase 2 — Responsive Shells & Navigation', () => {
  test('renders Dashboard and navigates core modules', async ({ page }, testInfo) => {
    await page.goto('/inicio');
    await expect(page).toHaveTitle(/ÁUREA/);
    await expect(page.locator('body')).toContainText('ÁUREA');

    if (testInfo.project.name === 'desktop-chromium') {
      await page.screenshot({
        path: 'test-results/phase2-desktop-dashboard.png',
        fullPage: false,
      });

      await page.goto('/almacenamiento');
      await expect(page.locator('body')).toContainText('Almacenamiento');
      await page.screenshot({
        path: 'test-results/phase2-desktop-storage.png',
        fullPage: false,
      });

      await page.goto('/estudio');
      await expect(page.locator('body')).toContainText('Estudio');
      await page.screenshot({
        path: 'test-results/phase2-desktop-studio.png',
        fullPage: false,
      });

      await page.goto('/login');
      await expect(page.locator('body')).toContainText('ÁUREA');
      await page.screenshot({
        path: 'test-results/phase2-desktop-login.png',
        fullPage: false,
      });
    } else {
      await page.screenshot({
        path: 'test-results/phase2-mobile-dashboard.png',
        fullPage: false,
      });

      await page.goto('/galeria');
      await expect(page.locator('body')).toContainText('Galería');
      await page.screenshot({
        path: 'test-results/phase2-mobile-gallery.png',
        fullPage: false,
      });
    }
  });
});
