import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };

// Llegó por el link de una pública a la que después le apagaron las ventas: no puede quedar atrapado con ese código.
// La web lo reconoce por el código MC101 (docs/errores.md); el texto viejo queda de respaldo.
const RESPUESTAS = {
  'por el código MC101': { error: 'Un texto cualquiera que la web no tiene que leer.', code: 'MC101' },
  'por el texto (respuesta vieja)': { error: 'Este codigo de publica tiene las ventas deshabilitadas. Podes continuar sin codigo.' },
};
for (const [caso, respuesta] of Object.entries(RESPUESTAS))
test(`checkout: si la pública ya no vende, se suelta el código y se puede comprar sin él (${caso})`, async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => {
    sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 }));
    localStorage.setItem(`mc-ref:${localStorage.getItem('mc-principal')}`, JSON.stringify({ slug: 'juana', at: Date.now() }));
  }, ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  const sent: Record<string, unknown>[] = [];
  await page.route(/functions\/v1\/crear-pago/, (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    sent.push(body);
    if (body.promoterCode) return r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify(respuesta) });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ orderId: 'cccccccc-0000-0000-0000-0000000000b1', initPoint: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=x', total: 20000 }) });
  });
  await page.route(/mercadopago\.com\.ar\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'MP' }));
  await page.goto('/checkout');
  await expect(page.getByText('Código de pública:')).toBeVisible();
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click(); // la transferencia viene elegida: este caso paga con MP
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ese código de pública ya no está activo' })).toBeVisible();
  await expect(page.getByText('Código de pública:')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => localStorage.getItem(`mc-ref:${localStorage.getItem('mc-principal')}`))).toBeNull();
  // La tarjeta sigue elegida: no vuelve a preguntar.
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).not.toHaveProperty('promoterCode');
});
