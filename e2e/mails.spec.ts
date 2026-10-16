import { test, expect } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ROW, TYPES } from './fixtures/catalog';

const token = 'MC1.aaaaaaaa-0000-0000-0000-000000000001.S.123456789abc';
test('el QR del mail abre sin cuenta, se descarga y no viaja a servidores', async ({ page }) => {
  await install(page, { latency: 0 });
  const requests: string[] = [];
  page.on('request', r => requests.push(r.url()));
  await page.goto(`/qr#${token}`);
  await expect(page.getByRole('img', { name: 'QR de tu entrada para mostrar en la puerta' })).toBeVisible();
  await expect(page.getByText(/No necesitás una cuenta/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar QR en el celular' }).click();
  expect((await download).suggestedFilename()).toBe('mala-costumbre-entrada.png');
  expect(requests.some(url => url.includes('MC1.'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('enlace incompleto muestra cómo recuperar el QR', async ({ page }) => {
  await install(page, { latency: 0 });
  await page.goto('/qr#incorrecto');
  await expect(page.getByRole('alert')).toContainText('Abrí el enlace original del mail');
  await expect(page.getByRole('button', { name: 'Guardar QR en el celular' })).toHaveCount(0);
});
test('Mis entradas pide reenvío y muestra el destinatario', async ({ page, context }) => {
  await login(context, 'cliente'); await install(page, { latency: 0 });
  await page.route(/rpc\/my_bootstrap/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
    event: EVENT_ROW, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap(t => t.batches), orders: [], wallets: [], roles: [],
    tickets: [{ id: 'aaaaaaaa-0000-0000-0000-000000000001', event_id: EVENT_ROW.id, order_id: 'o1', ticket_type_id: 't-ent', batch_id: 't-ent-b2', owner_id: '11111111-1111-1111-1111-111111111111', holder_name: 'Lucía Fernández', holder_dni: '40123456', status: 'valida', transfers: 0 }],
    secrets: { 'aaaaaaaa-0000-0000-0000-000000000001': 'key' },
  }) }));
  await page.route(/rpc\/resend_ticket_mail/, async r => {
    expect(r.request().postDataJSON()).toHaveProperty('p_ticket');
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '"lucia@example.com"' });
  });
  await page.goto('/mi-cuenta');
  await page.locator('article details > summary').first().click();
  await page.getByRole('button', { name: 'Reenviar QR por mail' }).first().click();
  await expect(page.getByText('Pedimos el envío a lucia@example.com. Revisá también Spam o Promociones.')).toBeVisible();
});
test('panel distingue correo pendiente y permite consultar nuevamente', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/mail_status/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ configured: false, checked_at: null, last_error: null, sent: 0, pending: 3, failed: 0, last_sent_at: null, last_failure: null }) }));
  await page.goto('/panel/estado');
  await expect(page.getByText(/3 pendientes/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mandarme un mail de prueba' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Actualizar estado' })).toBeEnabled();
});
