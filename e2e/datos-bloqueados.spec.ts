import { expect, test } from '@playwright/test';
import { install } from './mock';

test.use({ viewport: { width: 390, height: 844 } });

// Con las cookies y los datos del sitio bloqueados, leer el almacenamiento tira error; en algunas apps directamente es null.
for (const [caso, romper] of [
  ['tira error', () => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); }],
  ['es null', () => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get: () => null }); }],
] as const) {
  test(`datos del sitio bloqueados (${caso}): avisa qué hacer en vez de quedar cargando`, async ({ page, context }, info) => {
    await install(page, { persona: 'cliente', latency: 0 });
    await context.addInitScript(romper);
    for (const path of ['/checkout', '/login', '/registro', '/mi-cuenta', '/premios', '/beneficio', '/cornudos', '/panel', '/staff/puerta']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Tu navegador bloquea los datos de esta página' }), path).toBeVisible();
      await expect(page.getByText('Cargando').filter({ visible: true }), path).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Volver al inicio' }), path).toBeVisible();
    }
    await page.goto('/checkout');
    await page.screenshot({ path: info.outputPath('datos-bloqueados.png') });
    await page.goto('/terminos');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('#sin-datos')).toHaveCount(0);
  });
}

test('con los datos habilitados el aviso no aparece', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 0 });
  await page.goto('/login');
  await expect(page.getByLabel('Mail', { exact: true })).toBeVisible();
  await expect(page.locator('#sin-datos')).toBeHidden();
});
