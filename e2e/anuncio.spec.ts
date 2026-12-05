import { expect, test } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';
import { webPublic } from './fixtures/webContent';

// La vista previa del anuncio de Instagram muestra solo el principio de la web (unos 360 px de alto).
// Decisión 015 (05/12): por defecto el botón va debajo del logo; para una fecha con anuncios el dueño elige
// "Arriba del logo" en Editar la web, y entonces fecha, precio y compra tienen que entrar en esos 360 px.
const OUT = process.env.OUT;

test('fecha, precio y compra entran en la vista previa del anuncio', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await webPublic(page, { marca: null, fecha: { hero: { mobileOrder: 'action-first' } } });
  await page.goto('/');
  const buy = page.getByRole('button', { name: 'Comprar', exact: true });
  await expect(page.getByText('Incluye $10.000 para la barra').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Vie 20.11 · Sucht' })).toBeVisible();
  expect((await buy.boundingBox())!.y + (await buy.boundingBox())!.height).toBeLessThan(360);
  if (OUT) await page.screenshot({ path: `${OUT}/anuncio.png` });
  await buy.click();
  await expect(page.getByRole('button', { name: 'Entradas', exact: true }).first()).toHaveAttribute('aria-current', 'step');
});
