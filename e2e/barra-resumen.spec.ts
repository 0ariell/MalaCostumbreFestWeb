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
