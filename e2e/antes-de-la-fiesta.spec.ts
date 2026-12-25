import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID } from './fixtures/ids';

/** Arreglos del 25/12/2026, antes de la fiesta del 16/01 (puerta, registro, compartir, preguntas, premios y analíticas). */
const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
const ANA = 'dddddddd-0000-0000-0000-000000000001';
const GRUPO = 'eeeeeeee-0000-0000-0000-000000000001';

/** Puerta con cámara simulada: `window.__qr` es el QR que está frente a la cámara. */
async function puerta(page: Page, context: BrowserContext, url: string) {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const reads: string[] = [];
  let used = false, left = 5;
  await page.route(/rpc\/door_list_v5/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/pass_check/, (r) => {
    const token: string = r.request().postDataJSON().p_token;
    reads.push(token);
    if (token.includes(GRUPO)) return r.fulfill(json({ ok: true, pending: true, group: true, pass_id: GRUPO, name: 'Grupo Cinco', dni: '30111222', size: 5, used: 5 - left, remaining: left, type: 'Promo 5' }));
    if (used) return r.fulfill(json({ ok: false, reason: 'usada', name: 'Ana Uno', used_at: new Date().toISOString() }));
    used = true;
    return r.fulfill(json({ ok: true, name: 'Ana Uno', dni: '40123456', type: 'General' }));
  });
  await page.route(/rpc\/pass_admit/, (r) => {
    const n: number = r.request().postDataJSON().p_count; left -= n;
    return r.fulfill(json({ ok: true, group: true, pass_id: GRUPO, name: 'Grupo Cinco', dni: '30111222', admitted: n, size: 5, used: 5 - left, remaining: left, type: 'Promo 5' }));
  });
  await page.addInitScript(() => {
    (window as any).BarcodeDetector = class {
      static async getSupportedFormats() { return ['qr_code']; }
      async detect() { const v = (window as any).__qr; return v ? [{ rawValue: v }] : []; }
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const g = c.getContext('2d')!; setInterval(() => g.fillRect(0, 0, 8, 8), 50);
      return (c as any).captureStream(20);
    } } });
  });
  await page.goto(url);
  return reads;
}
const show = (page: Page, qr: string) => page.evaluate((v) => { (window as any).__qr = v; }, qr);

test('puerta: con el QR quieto frente a la cámara, el verde no pasa a rojo; al volver a mostrarlo, sí avisa', async ({ page, context }) => {
  const reads = await puerta(page, context, '/staff/puerta');
  await page.getByRole('button', { name: 'Escanear con la cámara' }).click();
  await show(page, `MC1.${ANA}.S.0123456789ab`);
  await expect(page.getByText('PASA', { exact: true })).toBeVisible();
  await page.waitForTimeout(4000);
  // El QR que cambia cada 30 s sigue siendo la misma entrada.
  await show(page, `MC1.${ANA}.12345.abcdef012345`);
  // El verde se borra solo (no aprueba al que sigue) y nunca pasa a rojo.
  await expect(page.getByText('LISTO', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByText('NO PASA')).toHaveCount(0);
  expect(reads).toHaveLength(1);
  await show(page, '');
  await page.waitForTimeout(3300);
  await show(page, `MC1.${ANA}.S.0123456789ab`);
  await expect(page.getByText('NO PASA', { exact: true })).toBeVisible();
});

test('escáner: con el QR quieto no se relee después del verde', async ({ page, context }) => {
  const reads = await puerta(page, context, '/staff/escaner');
  await page.getByRole('button', { name: /Abrir (en pantalla|escáner)/ }).click();
  await show(page, `MC1.${ANA}.S.0123456789ab`);
  await expect(page.getByText('PASA', { exact: true })).toBeVisible();
  await page.waitForTimeout(7000);
  await expect(page.getByText('NO PASA')).toHaveCount(0);
  expect(reads).toHaveLength(1);
});

test('puerta: la cantidad elegida de un grupo no vuelve al total aunque se relea el QR', async ({ page, context }) => {
  await puerta(page, context, '/staff/puerta');
  await page.getByRole('button', { name: 'Escanear con la cámara' }).click();
  const qr = `MC1.${GRUPO}.S.0123456789ab`;
  await show(page, qr);
  const count = page.locator('#door-group-count');
  await count.selectOption('2');
  await page.waitForTimeout(4000);
  await show(page, '');
  await page.waitForTimeout(3300);
  await show(page, qr); // el celular se movió y volvió a ver el mismo QR
  await page.waitForTimeout(1000);
  await expect(count).toHaveValue('2');
  await page.getByRole('button', { name: 'Entran 2' }).click();
  await expect(page.getByText('Entran 2 · quedan 3')).toBeVisible();
});

test('Compradores: un dueño deshace un ingreso marcado por error', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let undone = '';
  await page.route(/rpc\/buyers_page/, (r) => r.fulfill(json({ total: 1, rows: [{ id: ANA, order_id: 'o1', event_id: EVENT_ID, ticket_type_id: 'x', batch_id: 'y', holder_name: 'Ana Uno', holder_dni: '40123456',
    status: undone ? 'valida' : 'usada', used_at: undone ? null : '2026-11-10T20:00:00Z', transfers: 0 }] })));
  await page.route(/rpc\/undo_checkin/, (r) => { undone = r.request().postDataJSON().p_ticket; return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.goto('/panel/compradores');
  await page.getByRole('button', { name: 'Deshacer ingreso' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deshacer ingreso' }).click();
  await expect.poll(() => undone).toBe(ANA);
  await expect(page.getByText('Válida')).toBeVisible();
});

test('registro: la edad se cuenta al día de la próxima fiesta, en hora argentina', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 20 });
  // sáb 16/01/2027 a las 22 h: en UTC ya es 17.
  await page.route(/rest\/v1\/events\?.*status=in/, (r) => r.fulfill(json([{ id: EVENT_ID, name: 'Mala Costumbre X', starts_at: '2027-01-17T01:00:00Z', venue: 'X', status: 'en_venta', cover: null }])));
  await page.goto('/registro');
  const birth = page.locator('#auth-birth');
  for (const [day, ok] of [['16/01/2009', true], ['17/01/2009', false]] as const) {
    await birth.fill(day);
    await birth.blur();
    await expect(page.getByText('La fiesta es para mayores de 18 el día del evento.')).toHaveCount(ok ? 0 : 1);
  }
});

test('preguntas: sin barra propia no se habla de la barra', async ({ page }) => {
  for (const bar of [false, true]) {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await install(page, { persona: 'cliente', latency: 20, settings: { bar_enabled: bar } });
    await page.goto('/');
    await expect(page.locator('#preguntas summary').first()).toBeAttached();
    await expect(page.locator('#preguntas details:not([hidden])', { hasText: /en la barra|consumición/ })).toHaveCount(bar ? 1 : 0);
    await expect(page.locator('#preguntas details:not([hidden])', { hasText: '¿Cómo pago?' })).toHaveCount(1);
  }
});

test('un regalo vencido no queda guardado para reintentarlo en Premios', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state: 'vencido', title: 'Sorteo', kind: 'entrada', quantity: 1, type_name: 'General' })));
  await page.goto('/beneficio?c=abc123');
  await expect(page.getByText('Se venció el plazo para reclamarlo.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('mc-beneficio'))).toBeNull();
  // Uno que venció después de guardarlo: se avisa una vez y no vuelve.
  await page.evaluate(() => localStorage.setItem('mc-beneficio', 'abc123'));
  await page.route(/rpc\/claim_benefit/, (r) => r.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: '22023', message: 'Se venció el plazo para reclamarlo.' }) }));
  await page.route(/rest\/v1\/benefit_links/, (r) => r.fulfill(json([])));
  await page.goto('/premios');
  await expect(page.getByText('Se venció el plazo para reclamarlo.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Todavía no tenés premios')).toBeVisible();
  await expect(page.getByText('Se venció el plazo para reclamarlo.')).toHaveCount(0);
});

test('compartir el link de venta dice el día de la fecha', async ({ page, context }) => {
  await page.addInitScript(() => { (navigator as any).share = async (d: unknown) => { (window as any).__shared = d; }; });
  await login(context, 'rrpp');
  await install(page, { persona: 'rrpp', latency: 20 });
  await page.route(/rest\/v1\/events\?select=\*/, async (r) => {
    await r.fulfill(json([{ id: EVENT_ID, name: 'Mala Costumbre X', starts_at: '2027-01-17T01:00:00Z', venue: 'General Rodríguez', address: '', doors_open: '22:00', min_age: 18, capacity: 300, status: 'en_venta', settings: {} }]));
  });
  await page.goto('/panel');
  await page.getByRole('button', { name: /^Compartir/ }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__shared?.text)).toBe('Sacá tu entrada para Mala Costumbre X · sábado 16 de enero en General Rodríguez');
});

test('analíticas: sin saber todavía de qué fiesta es, no se manda una visita vacía', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 20 });
  const sent: string[] = [];
  let ready = false;
  await page.route(/rpc\/principal_event/, (r) => ready ? r.fulfill(json(EVENT_ID)) : r.abort());
  await page.route(/rpc\/track_page_events/, (r) => { sent.push(r.request().postDataJSON().p_event); return r.fulfill(json(1)); });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.goto('/terminos');
  await page.waitForTimeout(500);
  await page.clock.runFor(25_000);
  expect(sent).toEqual([]);
  ready = true;
  await page.reload();
  await expect.poll(async () => { await page.clock.runFor(2000); return sent; }).toContain(EVENT_ID);
  expect(sent).not.toContain('');
});
