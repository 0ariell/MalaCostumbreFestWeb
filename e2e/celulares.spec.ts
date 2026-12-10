import { test, expect, type Page } from '@playwright/test';
import { install, login, TEST_NOW } from './mock';

// F7.3 · Tablero de celulares de puerta y barra: primero lo que necesita atención, los de otras noches aparte.
const at = (minAgo: number) => new Date(TEST_NOW.getTime() - minAgo * 60_000).toISOString();
const row = (over: Record<string, unknown>) => ({
  device: 'cel-x', area: 'puerta', station: 'Puerta 1', operator_name: 'Ana', pending: 0, seen_at: at(0.5), confirmed_at: null,
  battery: 76, charging: false, net: '4g', synced_at: at(0.5), list_at: at(40), ...over,
});
const devices = [
  row({ device: 'a', station: 'Puerta 1', operator_name: 'Ana' }),
  row({ device: 'b', area: 'barra', station: 'Barra principal', operator_name: 'Leo', pending: 3, seen_at: at(8), synced_at: at(20), battery: 41, net: 'wifi' }),
  row({ device: 'c', station: 'Puerta 2', operator_name: 'Sofi', battery: 14 }),
  row({ device: 'd', station: 'Puerta 1', operator_name: 'Mati', seen_at: at(30 * 60), battery: null, net: null }),
];
async function mock(page: Page, rows: unknown[] | 'error') {
  await page.route(/rest\/v1\/rpc\/owner_event_devices(\?|$)/, (r) => rows === 'error'
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"x"}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rows) }));
}

test('Celulares: avisa lo grave primero y separa los de otras noches', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 10 });
  await mock(page, devices);
  await page.goto('/panel/celulares');

  await expect(page.getByRole('heading', { name: 'Celulares' })).toBeVisible();
  await expect(page.getByText('Un celular necesita atención', { exact: true })).toBeVisible();
  const rows = page.locator('section[aria-labelledby="celulares-title"]').getByTestId('celular');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Barra principal');
  await expect(rows.nth(0)).toContainText('3 sin subir, guardados en el celular');
  await expect(rows.nth(1)).toContainText('Batería 14 %');
  await expect(rows.nth(2)).toContainText('Conectado, todo subido');
  await expect(rows.nth(2)).toContainText('4G');
  await expect(page.getByText('Celulares de otras noches (1)')).toBeVisible();
  await page.screenshot({ path: 'test-results/celulares-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(rows).toHaveCount(3);
  await page.screenshot({ path: 'test-results/celulares-desktop.png', fullPage: true });
});

test('Celulares: vacío y error dicen qué pasa', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 10 });
  await mock(page, []);
  await page.goto('/panel/celulares');
  await expect(page.getByText('Ningún celular conectado esta noche')).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await install(page, { persona: 'owner', latency: 10 });
  await mock(page, 'error');
  await page.goto('/panel/celulares');
  await expect(page.getByText('No pudimos consultar los celulares.')).toBeVisible();
  await expect(page.getByText('Revisá la conexión y probá de nuevo.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('Operación resume los celulares y lleva al tablero', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 10 });
  await mock(page, devices);
  await page.route(/rpc\/owner_operations$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    event: { name: 'Mala Costumbre', status: 'en_venta', starts_at: '2026-11-21T02:00:00.000Z' }, incidents: [], reminders: [], active_non_owner_accesses: 0, pending_invitations: 0 }) }));
  await page.goto('/panel/operacion');
  await expect(page.getByText('Un celular necesita atención · 3 sin subir.')).toBeVisible();
  await page.screenshot({ path: 'test-results/operacion-celulares.png', fullPage: true });
  await page.getByRole('link', { name: 'Ver celulares' }).click();
  await expect(page).toHaveURL(/\/panel\/celulares$/);
});

test('Operación: si no se pueden consultar los celulares, lo dice', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 10 });
  await mock(page, 'error');
  await page.route(/rpc\/owner_operations$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    event: { name: 'Mala Costumbre', status: 'en_venta', starts_at: '2026-11-21T02:00:00.000Z' }, incidents: [], reminders: [], active_non_owner_accesses: 0, pending_invitations: 0 }) }));
  await page.goto('/panel/operacion');
  await expect(page.getByText('No pudimos consultar los celulares.')).toBeVisible();
});
