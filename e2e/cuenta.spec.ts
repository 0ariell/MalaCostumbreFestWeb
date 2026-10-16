import { test, expect, type Page } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ROW, TYPES } from './fixtures/catalog';

const lead = 'aaaaaaaa-0000-0000-0000-000000000001';
const json = (data: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data) });

async function account(page: Page, { used = false, pending = false, prizes = false } = {}) {
  await install(page, { latency: 0 });
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill(json({
    event: EVENT_ROW, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches),
    orders: [{ id: 'order-1', buyer_id: USERS.cliente.id, status: pending ? 'pendiente' : 'pagada', pay_method: 'transferencia', total: 10000, created_at: '2026-10-15T20:00:00Z', items: [{ ticket_type_id: 't-ent', quantity: 1, unit_price: 10000, unit_fee: 0 }] }],
    tickets: pending ? [] : [{ id: lead, owner_id: USERS.cliente.id, order_id: 'order-1', ticket_type_id: 't-ent', batch_id: 't-ent-b2', holder_name: 'Lucía Fernández', holder_dni: '40123456', status: used ? 'usada' : 'valida', used_at: used ? '2026-11-21T03:00:00Z' : null }],
    wallets: [], secrets: { [lead]: 'secret-de-prueba' },
  })));
  await page.route(/rest\/v1\/benefit_links\?/, (r) => r.fulfill(json(prizes ? [{ id: 'prize-1', revoked: false, redeemed_at: null, benefits: { title: 'Sorteo', kind: 'saldo', amount: 15000, quantity: 1 } }] : [])));
}

test('cuenta: QR ampliado, pestañas, datos y foco por teclado', async ({ page, context }, info) => {
  await login(context, 'cliente'); await account(page, { prizes: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/mi-cuenta');
  await expect(page.getByRole('heading', { name: 'Mi cuenta', exact: true })).toBeVisible();
  await expect(page.getByText('Tenés 1 premio para canjear')).toBeVisible();
  await expect(page.getByText('Tus compras', { exact: true })).not.toBeVisible();
  const show = page.getByRole('button', { name: 'Mostrar QR', exact: true });
  await show.click();
  const dialog = page.getByRole('dialog', { name: 'QR para ingresar' });
  await expect(dialog.locator('[data-qr-token]')).toHaveAttribute('data-qr-token', /^MC1\./);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(show).toBeFocused();
  await page.screenshot({ path: info.outputPath('cuenta-desktop.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Compras', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tus compras' })).toBeVisible();
  await expect(show).not.toBeVisible();
  await page.getByRole('tab', { name: 'Compras', exact: true }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Datos', exact: true })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Datos' })).toContainText(USERS.cliente.email);
  await page.getByRole('link', { name: 'Recuperar contraseña' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
  await expect(page.getByLabel('Mail', { exact: true })).toHaveValue(USERS.cliente.email);
});

test('cuenta móvil: compras pendientes y navegación directa por hash', async ({ page, context }, info) => {
  await login(context, 'cliente'); await account(page, { pending: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/mi-cuenta');
  await expect(page.getByText('Tenés una compra pendiente')).toBeVisible();
  await page.getByRole('button', { name: 'Ver compras' }).click();
  await page.locator('#panel-compras summary').click();
  await expect(page.getByRole('link', { name: 'Ver cómo transferir' })).toHaveAttribute('href', '/checkout?orden=order-1&estado=transferencia');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/mi-cuenta#datos');
  await expect(page.getByRole('tab', { name: 'Datos', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Entradas', exact: true }).click();
  await page.screenshot({ path: info.outputPath('cuenta-vacia-mobile.png'), fullPage: true });
});

test('cuenta: pases usados contraídos y QR vigente en móvil sin desbordes', async ({ page, context }, info) => {
  await login(context, 'cliente'); await account(page, { used: true });
  await page.goto('/mi-cuenta');
  await page.locator('#panel-entradas > details > summary').click();
  await expect(page.getByText('Ya entraste', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mostrar QR' })).toHaveCount(0);
  await account(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Mostrar QR' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('cuenta-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Mostrar QR' }).click();
  await expect(page.getByRole('dialog', { name: 'QR para ingresar' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('cuenta-qr-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'QR para ingresar' })).not.toBeVisible();
});
