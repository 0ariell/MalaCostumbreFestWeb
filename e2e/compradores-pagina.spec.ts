import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const row = { id: 'af200000-0000-4000-8000-000000000001', order_id: 'af000000-0000-4000-8000-000000000001', event_id: 'e1', ticket_type_id: 'x', batch_id: 'y',
  holder_name: 'Titular De La Base', holder_dni: '30920011', holder_email: 'ana@example.test', status: 'valida', transfers: 0, wallet_id: 'w1', wallet_balance: 3200 };

test('Compradores busca en la base (buyers_page)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const qs: string[] = [];
  await page.route(/rpc\/buyers_page/, (r) => {
    qs.push(JSON.parse(r.request().postData() || '{}').p_q);
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ total: 1234, rows: [row] }) });
  });
  await page.goto('/panel/compradores');
  await expect(page.getByText('Titular De La Base')).toBeVisible();
  await expect(page.getByText('de 1234 entradas emitidas')).toBeVisible();
  await expect(page.getByText('3.200')).toBeVisible();
  await page.getByPlaceholder('Nombre, DNI, mail o código…').fill('Ana ');
  await expect.poll(() => qs.includes('ana')).toBe(true);
});

test('si la búsqueda de la base falla, Compradores avisa y deja reintentar (sin "toda la base")', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let fail = true;
  await page.route(/rpc\/buyers_page/, (r) => fail
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: '{}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ total: 1, rows: [row] }) }));
  await page.goto('/panel/compradores');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Titular De La Base')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Titular De La Base')).toBeVisible();
});

test('bloqueados y arrepentimientos se piden aparte (sin "toda la base")', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rpc\/buyers_page/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ total: 1, rows: [row] }) }));
  await page.route(/rest\/v1\/blacklist/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ dni: '30920011' }]) }));
  let orderQuery = '';
  await page.route(/rest\/v1\/orders\?select=id,total,status/, (r) => { orderQuery = r.request().url();
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ id: 'af000000-0000-4000-8000-000000000001', total: 18000, status: 'pagada' }]) }); });
  await page.route(/rest\/v1\/regret_requests/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([
    { id: 'r1', code: 'ARR-0000AAAA', name: 'Lucía Fernández', dni: '40123456', email: 'lucia@example.com', order_ref: null, order_id: 'af000000-0000-4000-8000-000000000001', in_term: true, status: 'pendiente', note: null, created_at: new Date().toISOString() },
  ]) }));
  await page.goto('/panel/compradores');
  await expect(page.getByText('Bloqueado', { exact: true })).toBeVisible();
  await expect(page.getByText(/compra encontrada \(\$\s?18\.000, pagada\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Devolver' })).toBeVisible();
  expect(decodeURIComponent(orderQuery)).toContain('id=in.(af000000-0000-4000-8000-000000000001)');
});
