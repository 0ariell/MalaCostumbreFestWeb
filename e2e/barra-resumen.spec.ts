import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

// El resumen de la barra del panel no pasa por la app de barra: antes decía "Tu sesión venció" aunque la sesión estuviera bien.
test('panel: el resumen de la barra carga con la sesión activa', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.route(/rpc\/bar_summary/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
    total: 52000, sales: 9, cash: 20000, digital: 12000, wallet: 15000, discount: 5000, stations: [], products: [],
  }) }));
  await page.goto('/panel/barra');
  await expect(page.getByText('Vendido en barra')).toBeVisible();
  await expect(page.getByText('No pudimos cargar el resumen de la barra.')).toHaveCount(0);
});

// F5.4: el crédito de barra lo suma la base (bar_stats); si falla, se avisa y se puede reintentar.
test('panel: crédito de barra desde la base, con reintento si falla', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  let fail = true;
  await page.route(/rpc\/bar_stats/, (r) => fail
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ wallets: 2, sold: 9000, used: 1800, units: {} }) }));
  await page.goto('/panel/barra');
  await expect(page.getByText('No pudimos traer el crédito de barra.')).toBeVisible({ timeout: 15_000 });
  fail = false;
  await page.getByText('No pudimos traer el crédito de barra.').locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('2 billeteras')).toBeVisible();
  await expect(page.getByText(/\$\s?7\.200/)).toBeVisible();
});
