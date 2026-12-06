import { test, expect } from '@playwright/test';
import { install, login } from './mock';

test('el panel cambia de sección sin recargar ni pedir datos de nuevo, y Atrás cierra la hoja', async ({ page, context }) => {
  await login(context, 'owner');
  const log: string[] = [];
  let documents = 0;
  page.on('request', (r) => { if (r.resourceType() === 'document') documents++; });
  await install(page, { persona: 'owner', latency: 100, log });
  await page.goto('/panel');
  await expect(page.locator('main#contenido h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const before = log.length;

  await page.locator('nav.fixed').getByText('Ventas').click();
  await expect(page).toHaveURL(/\/panel\/ventas$/);
  await expect(page.locator('main#contenido h1')).toContainText('Todas las ventas');
  expect(documents).toBe(1);
  // Sin volver a bajar tablas enteras: Ventas solo pide lo suyo a la base (funciones `rpc/`).
  expect(log.slice(before).filter((l) => !l.includes('/rpc/')).length).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Más' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/panel\/ventas$/);

  await page.getByRole('button', { name: 'Más' }).click();
  await page.locator('dialog').getByText('Datos del evento').click();
  await expect(page).toHaveURL(/\/panel\/evento$/);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/panel\/ventas$/);
  expect(documents).toBe(1);
});

test('los campos de plata se ven con formato y guardan el número limpio', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.goto('/panel/entradas');
  // Las tandas se ven sin abrir nada: tocar la fila abre su hoja (único lugar para el precio).
  await page.getByRole('button', { name: /^Editar Tanda 1/ }).first().click();
  const price = page.getByRole('textbox', { name: /^Precio / }).first();
  await expect(price).toHaveValue('18.000');
  await price.fill('');
  await price.pressSequentially('25500');
  await expect(price).toHaveValue('25.500');
});

test('todas las secciones del menú tienen ícono', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.goto('/panel');
  await page.getByRole('button', { name: 'Más' }).click();
  const links = page.locator('dialog[open] a');
  await expect(links.first()).toBeVisible();
  const sinIcono = await links.evaluateAll((as) => as.filter((a) => a.querySelectorAll('svg').length < 1).map((a) => a.textContent?.trim()));
  expect(sinIcono).toEqual([]);
  await page.screenshot({ path: 'test-results/menu-mas.png' });
});

test('archivar una entrada con ventas conserva su historial y lo saca de venta', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const writes: { url: string; body: Record<string, any> }[] = [];
  await page.route(/rest\/v1\/(ticket_types|events)\?/, async (r) => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    writes.push({ url: r.request().url(), body: JSON.parse(r.request().postData() || '{}') });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[{"id":"x"}]' });
  });
  await page.goto('/panel/entradas');
  await page.getByRole('button', { name: 'Opciones de General' }).click();
  await page.getByRole('menuitem', { name: /Archivar/ }).click();
  const ask = page.getByRole('dialog', { name: '¿Archivar General?' });
  await expect(ask).toContainText('siguen valiendo');
  await ask.getByRole('button', { name: 'Archivar' }).click();
  await expect.poll(() => writes.find((w) => w.url.includes('ticket_types'))?.body).toMatchObject({ active: false, sellable: false });
  await expect.poll(() => writes.find((w) => w.url.includes('ticket_types'))?.body?.archived_at).toEqual(expect.any(String));
});

test('ventas: una compra confirmada se anula sin devolver (dos toques) y se filtra por estado', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let call: Record<string, unknown> | null = null;
  await page.route(/rpc\/void_order/, (r) => { call = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '"anulada"' }); });
  await page.goto('/panel/ventas');
  await page.getByRole('button', { name: /^Confirmadas/ }).click();
  await page.getByRole('button', { name: /Ver compra de Lucía/ }).click();
  await page.getByLabel('Motivo (opcional)').fill('compra de prueba');
  await page.getByRole('button', { name: 'Anular sin devolver' }).click();
  await page.getByRole('button', { name: /¿Anular\? Las entradas dejan de valer/ }).click();
  await expect.poll(() => call).toMatchObject({ p_refunded: false, p_note: 'compra de prueba' });
});
