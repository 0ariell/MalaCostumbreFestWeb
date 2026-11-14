import { expect, test } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';

// La vista previa del anuncio de Instagram muestra solo el principio de la web (unos 360 px de alto).
const OUT = process.env.OUT;

test('desde la publicidad, fecha y compra entran en la vista previa', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.goto('/?desde=ig&utm_medium=paid');
  const buy = page.getByRole('button', { name: 'Comprar', exact: true });
  await expect(page.getByText('Incluye $10.000 para la barra').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Vie 20.11 · Sucht' })).toBeVisible();
  expect((await buy.boundingBox())!.y + (await buy.boundingBox())!.height).toBeLessThan(360);
  if (OUT) await page.screenshot({ path: `${OUT}/anuncio.png` });
  await buy.click();
  await expect(page.getByRole('button', { name: 'Entradas', exact: true }).first()).toHaveAttribute('aria-current', 'step');
});

test('la web normal no cambia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /Vie 20\.11\s*Sucht/ })).toBeVisible();
  const buy = page.getByRole('button', { name: /^Sacá tu entrada a partir de|^Sacar mi QR|^Ver entradas/ });
  expect((await buy.boundingBox())!.y).toBeGreaterThan(600);
  if (OUT) await page.screenshot({ path: `${OUT}/normal.png` });
});
