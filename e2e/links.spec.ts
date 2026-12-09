import { test, expect } from '@playwright/test';
import { install, login, USERS } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';
import { EVENT_ID } from './fixtures/ids';
const cors = { 'access-control-allow-origin': '*' };

test('una pública arma una mesa y el comprador recibe el carrito con código y precio vigente', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await realCatalog(page);
  // Misma cuenta de la fixture, con permisos reales de pública (sin permisos de dueño).
  await page.route(/rest\/v1\/event_roles/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(new URL(r.request().url()).searchParams.get('select') === 'role' ? [{ role: 'rrpp' }] : [{ user_id: USERS.owner.id, event_id: EVENT_ID, role: 'rrpp', active: true }]) }));
  await page.route(/rest\/v1\/promoters/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ user_id: USERS.owner.id, event_id: EVENT_ID, slug: 'juana', code: 'JUANA', can_sell: true }]) }));
  await page.goto('/panel/links');
  await expect(page.getByRole('link', { name: 'Links', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mesas y VIP', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Agregar RAKATA', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Agregar GASOLINA', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Agregar GASOLINA', exact: true })).toBeDisabled();
  const link = await page.getByLabel('Link de compra').inputValue();
  expect(new URL(link).searchParams.get('r')).toBe('juana');
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Tu compra', exact: true })).toBeVisible();
  await expect(page.getByText('1× GASOLINA', { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/un QR para 10/).first()).toBeVisible();
  await expect(page.getByText(/Código de pública: JUANA/)).toBeVisible();
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await expect(page.getByRole('button', { name: /Pagar.*200.000.*con tarjeta/ })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Código de pública: JUANA/)).toBeVisible();
  let request: Record<string, unknown> = {};
  await page.route(/functions\/v1\/crear-pago/, (r) => { request = JSON.parse(r.request().postData()!); return r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'Prueba validada.' }) }); });
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await page.getByRole('button', { name: /Pagar.*con tarjeta/ }).click();
  await expect.poll(() => request?.promoterCode).toBe('JUANA');
  expect(request?.items).toEqual([{ ticketTypeId: 't-m5', quantity: 1 }]);
});

test('el link se guarda antes del login y no reserva ni acepta productos agotados', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  const query = new URLSearchParams({ r: 'juana', carrito: JSON.stringify([['t-ent', 2]]) });
  await page.goto(`/checkout?${query}`);
  await expect(page.getByRole('link', { name: 'Crear cuenta', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/login\?next=%2Fcheckout/);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem(`mc-cart:${localStorage.getItem('mc-principal')}`)!))).toEqual({ 't-ent': 2 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(`mc-ref:${localStorage.getItem('mc-principal')}`)!).slug)).toBe('juana');
  await page.goto(`/checkout?carrito=${encodeURIComponent(JSON.stringify([['t-m4', 1]]))}`);
  await expect(page.getByRole('alert')).toContainText('ya no está disponible');
  await expect(page.getByRole('link', { name: 'Ingresar', exact: true })).toHaveCount(0);
});

test('PC muestra entradas junto al flyer y el celular no lleva encuesta ni esquinas', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Agregar Entrada', exact: true })).toBeVisible();
  const title = await page.getByRole('heading', { name: /Viernes 20.11/ }).boundingBox();
  const tickets = await page.getByRole('heading', { name: 'Entradas', exact: true }).boundingBox();
  expect(tickets!.x).toBeGreaterThan(title!.x + title!.width / 2);
  await page.getByRole('button', { name: 'Mesas y VIP', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reservar GASOLINA', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Encuesta', exact: true })).toHaveCount(0);
  // La portada actual ya no usa el marco con esquinas; si vuelve a aparecer, en el celular no lleva esquinas.
  const frames = page.locator('.board-frame');
  if (await frames.count()) expect(await frames.first().evaluate((el) => getComputedStyle(el, '::before').display)).toBe('none');
  await page.getByText('Acceder', { exact: true }).click();
  await expect(page.getByRole('link', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Registrarme', exact: true })).toBeVisible();
});

test('si una mesa deja de venderse mientras se arma el link, se puede limpiar la selección', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  let removed = false;
  await page.route(/rpc\/sync_markers/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ events: '2026-10-14T10:00:00Z|1', ticket_types: `${removed ? '2026-10-14T10:01:00Z' : '2026-10-14T10:00:00Z'}|6` }) }));
  await page.route(/rest\/v1\/ticket_types/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(TYPES.map(({ batches, ...t }) => removed && t.id === 't-m5' ? { ...t, sellable: false } : t)) }));
  await page.route(/rest\/v1\/promoters/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ user_id: USERS.owner.id, event_id: EVENT_ID, slug: 'juana', code: 'JUANA', can_sell: true }]) }));
  await page.goto('/panel/links');
  await page.getByRole('button', { name: 'Mesas y VIP', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar GASOLINA', exact: true }).click();
  removed = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert')).toContainText('Cambió la disponibilidad');
  await expect(page.getByRole('button', { name: 'Limpiar selección', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar link', exact: true })).toHaveCount(0);
  if (process.env.REVIEW_CAPTURE) {
    for (const v of [{ name: 'mobile', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 1000 }]) {
      await page.setViewportSize(v);
      await page.screenshot({ path: `.impeccable/review/links-stale-${v.name}.png`, fullPage: true });
    }
  }
  await page.getByRole('button', { name: 'Limpiar selección', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('El cliente recibe esto')).toHaveCount(0);
});
