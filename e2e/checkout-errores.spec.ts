import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };

test.use({ viewport: { width: 390, height: 844 } });

// En el celular el error no puede quedar arriba, fuera de la vista: tiene que aparecer junto al botón de pagar.
test('checkout en celular: el aviso de términos queda a la vista y enfoca la casilla', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem('mc-cart', JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  const error = page.locator('#co-error');
  await expect(error).toContainText('aceptá los términos');
  await expect(error).toBeInViewport();
  await expect(page.locator('#co-terms')).toBeFocused();
});

test('checkout en celular: un error del servidor aparece pegado al botón y a la vista', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem('mc-cart', JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.route(/functions\/v1\/crear-pago/, (r) => r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'Quedan 2 de Entrada.' }) }));
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.check('#co-terms');
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  const error = page.locator('#co-error');
  await expect(error).toContainText('Quedan 2 de Entrada.');
  await expect(error).toBeInViewport();
});
