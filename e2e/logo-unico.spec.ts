import { test, expect } from '@playwright/test';
import { install } from './mock';

// F4.6: la pantalla de carga y la portada (las versiones de celular y de compu están las dos en la página) piden el
// mismo archivo del logo, en AVIF. Antes se bajaban dos tamaños (620 y 840: 221 KB).
for (const [name, opts] of [
  ['celular', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true }],
  ['compu', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
] as const) {
  test(`portada en ${name}: el logo se baja una sola vez`, async ({ browser }) => {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const logos: string[] = [];
    page.on('request', (r) => { if (/\/brand\/logo-alfa/.test(r.url())) logos.push(new URL(r.url()).pathname); });
    await install(page);
    await page.goto('/');
    await expect(page.locator('[data-hero-logo] img').filter({ visible: true })).toBeVisible({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    expect([...new Set(logos)]).toHaveLength(1);
    expect(logos[0]).toMatch(/\.avif$/);
    await context.close();
  });
}
