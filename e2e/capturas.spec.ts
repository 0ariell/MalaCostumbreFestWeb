import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

// F8.3 · Capturas de referencia: las pantallas clave se comparan contra una imagen guardada (e2e/capturas.spec.ts-snapshots).
// Si más del 1 % de los puntos cambia, falla: se mira y se decide si fue un arreglo (npm run capturas:actualizar) o un error.
// No corre con `npm run e2e`: solo con `npm run capturas`, y solo en Linux (las letras se dibujan distinto en cada sistema).
test.skip(!process.env.CAPTURAS, 'solo con npm run capturas');
test.skip(process.platform !== 'linux', 'las imágenes base se hicieron en Linux');

const OPTS = { fullPage: true, maxDiffPixelRatio: 0.01, animations: 'disabled' as const };
const PUBLICAS = [['checkout-vacio', '/checkout', 'cliente'], ['cuenta', '/mi-cuenta', 'cliente'], ['login', '/login', ''], ['registro', '/registro', ''], ['terminos', '/terminos', ''], ['404', '/no-existe', '']] as const;
const PANEL = ['', 'ventas', 'entradas', 'evento', 'operacion', 'celulares', 'usuarios'] as const;

test.use({ viewport: { width: 390, height: 844 } });

test('portada · celular', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.goto('/'); await page.locator('main h1:visible').waitFor(); await page.waitForTimeout(1300);
  await expect(page).toHaveScreenshot('portada-m.png', OPTS);
});

for (const [name, url, who] of PUBLICAS) {
  test(`${name} · celular`, async ({ page, context }) => {
    if (who) await login(context, who);
    await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
    await page.goto(url); await page.waitForTimeout(1300);
    await expect(page).toHaveScreenshot(`${name}-m.png`, OPTS);
  });
}

for (const [n, w, h] of [['m', 390, 844], ['d', 1440, 900]] as const) {
  for (const p of PANEL) {
    test(`panel ${p || 'inicio'} · ${n}`, async ({ page, context }) => {
      await page.setViewportSize({ width: w, height: h });
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
      await page.goto(`/panel${p ? `/${p}` : ''}`); await page.waitForTimeout(1500);
      await expect(page).toHaveScreenshot(`panel-${p || 'inicio'}-${n}.png`, OPTS);
    });
  }
}
