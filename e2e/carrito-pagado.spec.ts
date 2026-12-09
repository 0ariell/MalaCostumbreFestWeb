import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const ORDEN = 'cccccccc-0000-0000-0000-0000000000c1';

// Pagó en Mercado Pago y nunca volvió al sitio: al abrir la portada, el carrito de esa compra ya no tiene que seguir lleno.
for (const [estado, vacia] of [['pagada', true], ['pendiente', false]] as const) {
  test(`portada: con la compra ${estado}, el carrito ${vacia ? 'se vacía solo' : 'se conserva'}`, async ({ page, context }) => {
    await login(context, 'cliente');
    await context.addInitScript(([id, orden]) => { sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })); sessionStorage.setItem(`mc-pending-order:${localStorage.getItem('mc-principal')}`, JSON.stringify(orden)); }, ['t-ent', ORDEN]);
    await install(page, { persona: 'cliente', latency: 0 });
    await realCatalog(page);
    await page.route(/rest\/v1\/orders\?id=eq/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ status: estado, total: 20000, buyer_email: 'lucia@example.com', pay_method: 'mp', short_code: 'MC-00009', reserved_until: null, transfer_reported_at: null }]) }));
    // Se espera a que la portada pregunte por la compra (no un tiempo fijo: la portada tarda distinto según la carga).
    const asked = page.waitForResponse(/rest\/v1\/orders\?id=eq/);
    await page.goto('/');
    await asked;
    const cart = () => page.evaluate(() => JSON.parse(sessionStorage.getItem(`mc-cart:${localStorage.getItem('mc-principal')}`) || '{}'));
    if (vacia) await expect.poll(cart).toEqual({});
    else { await page.waitForTimeout(300); expect(await cart()).toEqual({ 't-ent': 1 }); }
  });
}
