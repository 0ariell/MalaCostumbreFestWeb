import { test, expect, type Page } from '@playwright/test';
import { TEST_NOW, install, login } from './mock';
import { realCatalog, EVENT_ROW, TYPES } from './fixtures/catalog';
import { EVENT_ID } from './fixtures/ids';

// Plan 14 §3: un QR por grupo. Transferir y repartir cierran juntos, 24 h antes de la fiesta.
const cors = { 'access-control-allow-origin': '*' };
const U = '11111111-1111-1111-1111-111111111111', E = EVENT_ID, LEAD = 'aaaaaaaa-0000-0000-0000-000000000001';

async function groupOf3(page: Page, startsAt: string) {
  const now = TEST_NOW.toISOString();
  const tk = (id: string, extra: Record<string, unknown> = {}) => ({ id, order_id: 'o1', event_id: E, ticket_type_id: 't-ent', batch_id: 't-ent-b2', owner_id: U, holder_name: 'Lucía Fernández', holder_dni: '40123456', status: 'valida', transfers: 0, pass_id: null, wallet_id: null, updated_at: now, ...extra });
  const tickets = [tk(LEAD), ...[2, 3].map((i) => tk(`aaaaaaaa-0000-0000-0000-00000000000${i}`, { pass_id: LEAD, holder_name: 'Acompañante', holder_dni: '—' }))];
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: { ...EVENT_ROW, starts_at: startsAt }, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches),
    orders: [], tickets, wallets: [], secrets: Object.fromEntries(tickets.map((t) => [t.id, 'secret-' + t.id])), roles: [] }) }));
}

test('antes del límite: se puede repartir o transferir el grupo, y dice hasta cuándo', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await groupOf3(page, '2026-11-21T02:00:00.000Z');
  await page.goto('/mi-cuenta');
  await expect(page.getByText('Este QR hace entrar a 3')).toBeVisible();
  await expect(page.getByText('hasta el jueves 19/11 a las 23:00')).toBeVisible();
  await page.getByRole('button', { name: 'Transferir el grupo' }).click();
  await expect(page.getByText(/Pasan los 3 lugares/)).toBeVisible();
});

test('pasado el límite: no se ofrece transferir ni repartir', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await groupOf3(page, new Date(TEST_NOW.getTime() + 10 * 3600e3).toISOString());
  await page.goto('/mi-cuenta');
  await expect(page.getByText(/cerraron 24 horas antes/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Transferir|Repartir/ })).toHaveCount(0);
});

test('la compra avisa que es un QR por grupo', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(() => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ 't-ent': 3 })));
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.goto('/checkout');
  await expect(page.getByText('un QR para 3').first()).toBeVisible();
});
