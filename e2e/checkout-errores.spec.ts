import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };

test.use({ viewport: { width: 390, height: 844 } });

// En el celular el error no puede quedar arriba, fuera de la vista: tiene que aparecer junto al botón de pagar.
test('checkout en celular: el aviso de términos queda a la vista y enfoca la casilla', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click(); // la transferencia viene elegida: este caso paga con MP
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  const error = page.locator('#co-error');
  await expect(error).toContainText('aceptá los términos');
  await expect(error).toBeInViewport();
  await expect(page.locator('#co-terms')).toBeFocused();
});

test('checkout en celular: un error del servidor aparece pegado al botón y a la vista', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.route(/functions\/v1\/crear-pago/, (r) => r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'Quedan 2 de Entrada.' }) }));
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click(); // la transferencia viene elegida: este caso paga con MP
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  const error = page.locator('#co-error');
  await expect(error).toContainText('Quedan 2 de Entrada.');
  await expect(error).toBeInViewport();
});

test('la transferencia va primera, elegida y con su brillito; la tarjeta se puede elegir igual', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/checkout');
  const options = page.getByRole('radiogroup').filter({ has: page.getByRole('radio', { name: /^Tarjeta/ }) }).getByRole('radio');
  await expect(options.first()).toContainText('Transferencia');
  await expect(options.first()).toContainText('Recomendado');
  await expect(options.first()).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: /Reservar y transferir/ })).toBeVisible();
  await page.locator('fieldset').filter({ hasText: 'Cómo pagás' }).screenshot({ path: process.env.OUT ? `${process.env.OUT}/checkout-transferencia.png` : 'test-results/checkout-transferencia.png' });
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await expect(page.getByRole('button', { name: /con tarjeta/ })).toBeVisible();
  await expect(options.first()).toHaveAttribute('aria-checked', 'false');
});

test('al tocar tarjeta se ofrece transferir: "Mejor transfiero" vuelve y "Sigo con tarjeta" deja pagar', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/checkout');
  const card = page.getByRole('radio', { name: /^Tarjeta/ });
  await card.click();
  const ask = page.getByRole('group', { name: 'Antes de pagar con tarjeta' });
  await expect(ask).toContainText('¿Y si transferís?');
  await expect(card).toHaveAttribute('aria-checked', 'false');
  await page.locator('fieldset').filter({ hasText: 'Cómo pagás' }).screenshot({ path: process.env.OUT ? `${process.env.OUT}/checkout-tarjeta-pregunta.png` : 'test-results/checkout-tarjeta-pregunta.png' });
  await ask.getByRole('button', { name: 'Mejor transfiero' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Reservar y transferir/ })).toBeVisible();
  await card.click();
  await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: /^Pagar .* con tarjeta$/ })).toBeVisible();
});

test('si el precio cambia con la compra abierta, al pagar se ve el total nuevo y se puede seguir', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  const totals: number[] = [];
  await page.route(/functions\/v1\/crear-pago/, (r) => {
    totals.push(r.request().postDataJSON().expectedTotal);
    return r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: totals.at(-1) === 12000 ? 'Llegó con el total nuevo.' : 'Cambió el total. Revisá el carrito y volvé a intentar.' }) });
  });
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.check('#co-terms');
  const pay = page.getByRole('button', { name: /Reservar y transferir/ });
  await expect(pay).toContainText('10.000');
  await realCatalog(page, TYPES.map((t) => (t.id === 't-ent' ? { ...t, batches: t.batches.map((b) => (b.free ? b : { ...b, price: 12000 })) } : t)));
  await pay.click();
  await expect(page.locator('#co-error')).toContainText('El precio cambió: ahora el total es', { timeout: 5000 });
  await expect(page.locator('#co-error')).toContainText('12.000');
  await expect(pay).toContainText('12.000');
  await expect(page.locator('#co-name')).toHaveValue('Lucía Fernández');
  await pay.click();
  await expect(page.locator('#co-error')).toContainText('Llegó con el total nuevo.');
  expect(totals).toEqual([10000, 12000]);
});

test('si se corta al pagar, la compra sigue en pantalla y no se vuelve a pedir el catálogo', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/checkout');
  await page.locator('#co-name').fill('Lucía Fernández');
  await page.locator('#co-dni').fill('40123456');
  await page.locator('#co-email').fill('lucia@example.com');
  await page.check('#co-terms');
  const attempts: string[] = [];
  let reloads = 0;
  await page.route(/functions\/v1\/crear-pago/, (r) => { attempts.push(r.request().postDataJSON().attemptId); return r.abort(); });
  await page.route(/rpc\/(my_bootstrap|ticket_catalog)/, (r) => { reloads++; return r.abort(); });
  const pay = page.getByRole('button', { name: /Reservar y transferir/ });
  await pay.click();
  await expect(page.locator('#co-error')).toContainText('No hay conexión');
  await pay.click();
  await expect.poll(() => attempts.length).toBe(2);
  // El mismo pedido, con el mismo intento: si la primera llegó a reservar, se recupera en vez de duplicarse.
  expect(attempts[0]).toBe(attempts[1]);
  expect(reloads).toBe(0);
});
