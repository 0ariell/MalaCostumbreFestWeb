import { test, expect } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ID } from './fixtures/ids';

const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const T1 = 'dddddddd-0000-0000-0000-000000000001';
const T2 = 'dddddddd-0000-0000-0000-000000000002';
const G1 = 'eeeeeeee-0000-0000-0000-000000000001';
const G2 = 'eeeeeeee-0000-0000-0000-000000000002';
const G3 = 'eeeeeeee-0000-0000-0000-000000000003';

test('la puerta sigue funcionando sin señal y sube los ingresos al volver', async ({ page, context }) => {
  await login(context, 'owner');
  const calls: string[] = [];
  await install(page, { persona: 'owner', latency: 50 });
  await page.route(/rpc\/(door_list_v2|pass_check|pass_admit|door_sync|door_admit)/, async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    calls.push(fn);
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (fn === 'door_list_v2') return json([
      { ticket_id: T1, holder_name: 'Lucía Fernández', holder_dni: '40123456', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
      { ticket_id: T2, holder_name: 'Sofía Pérez', holder_dni: '41222333', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
      { ticket_id: G1, pass_id: G1, holder_name: 'Mesa Martina', holder_dni: '30111222', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
      { ticket_id: G2, pass_id: G1, holder_name: 'Acompañante 1 de Mesa', holder_dni: '—', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
      { ticket_id: G3, pass_id: G1, holder_name: 'Acompañante 2 de Mesa', holder_dni: '—', type_name: 'Mesa 4', status: 'valida', blocked: false, verify_key: K, used_at: null, vip: true, balance_due: 300000 },
    ]);
    if (fn === 'door_sync') return json({ ok: JSON.parse(route.request().postData() || '{}').p_items.length, conflicts: [] });
    return json({ ok: true, name: 'Lucía Fernández', dni: '40123456', manual: true });
  });

  // Vibración espiada: aprobado = una corta; rechazado = tres.
  await page.addInitScript(() => { (window as any).__vib = []; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => { (window as any).__vib.push(p); return true; } }); });
  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista con 5 entradas')).toBeVisible();

  await page.getByRole('button', { name: 'Imprimir lista' }).click();
  const printed = await page.locator('iframe[srcdoc]').getAttribute('srcdoc');
  expect(printed).toContain('Lucía Fernández');
  expect(printed).toContain('41222333');

  await page.fill('#door-q', '40123');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('PASA', { exact: true })).toBeVisible();
  expect(calls).toContain('door_admit');
  expect(await page.evaluate(() => (window as any).__vib)).toEqual([80]);
  await expect(page.getByText('QR escaneados')).toBeVisible();
  await expect(page.getByText(/Pedí el DNI/)).toHaveCount(0);

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.fill('#door-q', 'Sofía');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('Registrado sin señal')).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toBeVisible();

  // Grupo sin señal: se busca al titular, se elige cuántos entran (2 de 3) y quedan en cola.
  await page.fill('#door-q', 'Martina');
  await page.getByRole('button', { name: /Grupo · quedan 3/ }).click();
  await expect(page.getByText('GRUPO DE 3')).toBeVisible();
  await expect(page.getByText('Faltan $300.000 para completar la mesa')).toBeVisible();
  await page.getByLabel('Cantidad que entra').selectOption('2');
  await page.getByRole('button', { name: 'Entran 2', exact: true }).click();
  await expect(page.getByText('Entran 2 · quedan 1')).toBeVisible();
  await expect(page.getByText('Faltan $300.000 para completar la mesa')).toBeVisible();
  await expect(page.getByText('VIP', { exact: true })).toBeVisible();
  await expect(page.getByText(/3 por subir/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /Ingresos \(según la lista/ })).toBeVisible();
  const queued = await page.evaluate(([ev, id]) => JSON.parse(localStorage.getItem(`mc-door-v1:${ev}:${id}`) || '{}').queue.length, [EVENT_ID, USERS.owner.id]);
  expect(queued).toBe(3);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => calls.filter((c) => c === 'door_sync').length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(([ev, id]) => JSON.parse(localStorage.getItem(`mc-door-v1:${ev}:${id}`) || '{}').queue.length, [EVENT_ID, USERS.owner.id])).toBe(0);
});

test('escáner solo: abre a pantalla completa con lo justo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rpc\/door_list_v2/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await page.goto('/staff/escaner');
  await expect(page.getByRole('heading', { name: 'Preparar escáner' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lista para trabajar sin señal' })).toBeVisible();
  await page.getByRole('button', { name: /Abrir (en pantalla completa|escáner)/ }).click();
  await expect(page.getByText(/Adentro:/)).toBeVisible();
  const exit = page.getByRole('button', { name: /Mantené para buscar por DNI/ });
  await expect(exit).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/staff/escaner.webmanifest');
  await exit.focus();
  await exit.press('Enter');
  await expect(page).toHaveURL(/\/staff\/puerta$/);
});
