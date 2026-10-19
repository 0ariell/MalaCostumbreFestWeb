import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';

test('barra simple: efectivo o transferencia, sin señal queda en cola y se sube sin duplicar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([
    { id: 'p1', event_id: EVENT, name: 'Fernet Branca', category: 'aperitivos', price: 10000, active: true, updated_at: new Date().toISOString() },
    { id: 'p2', event_id: EVENT, name: 'Absolut + 4 Speed', category: 'botellas', price: 150000, active: true, updated_at: new Date().toISOString() },
  ]) }));
  const calls: Record<string, any>[] = [];
  await page.route(/rpc\/bar_charge_v2/, (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    calls.push(b);
    const total = b.p_items.reduce((a: number, i: any) => a + (i.product_id === 'p1' ? 10000 : 150000) * i.quantity, 0);
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ sale_id: 's' + calls.length, total, discount: 0, from_wallet: 0, extra: total, balance: null }) });
  });

  let caja: Record<string, unknown> | null = null;
  await page.route(/rpc\/bar_me/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ encargado: false, caja, pedidos: [], por_resolver: 0 }) }));
  await page.route(/rpc\/bar_shift_open/, (r) => { const b = JSON.parse(r.request().postData() || '{}'); caja = { id: 'shift-1', station: b.p_station, opening_float: b.p_float, opened_at: new Date().toISOString(), ventas: 0, retiros: [] }; return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(caja) }); });

  await page.goto('/staff/barra');
  // Antes de cobrar hay que abrir la caja con el fondo.
  await expect(page.getByRole('heading', { name: 'Abrí tu caja' })).toBeVisible();
  await page.getByLabel('Plata con la que abrís').fill('20000');
  await page.getByRole('button', { name: 'Abrir caja' }).click();
  await expect(page.getByRole('heading', { name: 'Botellas' })).toBeVisible();
  await page.getByRole('button', { name: /^Fernet Branca/ }).click();
  await page.getByRole('button', { name: /^Fernet Branca/ }).click();
  await page.getByRole('button', { name: 'Transferencia', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '$20.000 en Transferencia' })).toBeVisible();
  expect(calls[0].p_method).toBe('qr_mp');

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('button', { name: /^Absolut/ }).click();
  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await expect(page.getByText(/Registrado sin señal/)).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toBeVisible();
  expect(calls).toHaveLength(1);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1].p_method).toBe('efectivo');
  expect(calls[1].p_at).toBeTruthy();
});
