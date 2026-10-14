import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';

test('la barra cobra, y si se corta la señal reintentar no cobra dos veces', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([
    { id: 'p1', event_id: EVENT, name: 'Fernet', category: 'tragos', price: 6000, active: true, updated_at: new Date().toISOString() },
    { id: 'p2', event_id: EVENT, name: 'Agua', category: 'sin_alcohol', price: 2000, active: true, updated_at: new Date().toISOString() },
  ]) }));
  const refs: string[] = [];
  await page.route(/rpc\/bar_charge/, (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    refs.push(body.p_ref);
    if (refs.length === 1) return r.abort('internetdisconnected');
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ sale_id: 's1', total: 14000, from_wallet: 0, extra: 14000, balance: null }) });
  });

  await page.goto('/staff/barra');
  await page.getByRole('button', { name: /^Fernet/ }).click();
  await page.getByRole('button', { name: /^Fernet/ }).click();
  await page.getByRole('button', { name: /^Agua/ }).click();
  const cobrar = page.getByRole('button', { name: 'Cobrar $14.000' });
  await expect(cobrar).toBeVisible();

  await cobrar.click();
  await expect(page.getByText(/Sin señal: no se cobró/)).toBeVisible();
  await cobrar.click();
  await expect(page.getByRole('status').filter({ hasText: 'Cobrado $14.000' })).toBeVisible();
  expect(refs).toHaveLength(2);
  expect(refs[0]).toBe(refs[1]);
  await expect(page.getByRole('button', { name: 'Elegí productos' })).toBeVisible();
});
