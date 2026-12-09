import { expect, test } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ID, EVENT_ROW, TYPES, realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };

// Volvió de Mercado Pago con "atrás" sin pagar: su compra anterior sigue reservada y tiene que poder seguir pagando o cancelarla.
test('checkout: una compra de Mercado Pago sin terminar se puede retomar o cancelar', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), ['t-ent']);
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  const pending = { id: 'cccccccc-0000-0000-0000-0000000000a1', event_id: EVENT_ID, buyer_id: USERS.cliente.id, buyer_name: 'Lucía', buyer_dni: '40123456', buyer_email: 'lucia@example.com', channel: 'online', status: 'pendiente', subtotal: 20000, fees: 0, total: 20000, pay_method: 'mp', mp_preference_id: 'pref-123', reserved_until: new Date(Date.now() + 600e3).toISOString(), created_by: USERS.cliente.id, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: EVENT_ROW, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches), orders: [pending], tickets: [], wallets: [], secrets: {}, roles: [],
  }) }));
  let cancelled: Record<string, unknown> | null = null;
  await page.route(/rpc\/cancel_pending_order/, (r) => { cancelled = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.goto('/checkout');
  const notice = page.getByRole('group', { name: 'Compra sin terminar' });
  await expect(notice).toContainText('Tenés una compra sin terminar');
  await expect(notice.getByRole('link', { name: 'Seguir pagando' })).toHaveAttribute('href', /mercadopago\.com\.ar\/checkout\/v1\/redirect\?pref_id=pref-123/);
  await notice.getByRole('button', { name: 'Cancelar y empezar de nuevo' }).click();
  await expect.poll(() => cancelled).toMatchObject({ p_order: pending.id });
});
