import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const T1 = 'dddddddd-0000-0000-0000-000000000001';
const T2 = 'dddddddd-0000-0000-0000-000000000002';

test('la puerta sigue funcionando sin señal y sube los ingresos al volver', async ({ page, context }) => {
  await login(context, 'owner');
  const calls: string[] = [];
  await install(page, { persona: 'owner', latency: 50 });
  await page.route(/rpc\/(door_list|door_guests|check_in_token|door_sync|door_admit)/, async (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop()!;
    calls.push(fn);
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (fn === 'door_list') return json([
      { ticket_id: T1, holder_name: 'Lucía Fernández', holder_dni: '40123456', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
      { ticket_id: T2, holder_name: 'Sofía Pérez', holder_dni: '41222333', type_name: 'General', status: 'valida', blocked: false, verify_key: K, used_at: null },
    ]);
    if (fn === 'door_guests') return json([]);
    if (fn === 'door_sync') return json({ ok: JSON.parse(route.request().postData() || '{}').p_items.length, conflicts: [] });
    return json({ ok: true, name: 'Lucía Fernández', dni: '40123456', manual: true });
  });

  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista: 2 entradas')).toBeVisible();

  await page.getByRole('button', { name: 'Imprimir lista' }).click();
  const printed = await page.locator('iframe[srcdoc]').getAttribute('srcdoc');
  expect(printed).toContain('Lucía Fernández');
  expect(printed).toContain('41222333');

  await page.fill('#door-q', '40123');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('PASA', { exact: true })).toBeVisible();
  expect(calls).toContain('door_admit');

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.fill('#door-q', 'Sofía');
  await page.getByRole('button', { name: 'Dar ingreso' }).click();
  await expect(page.getByText('Registrado sin señal')).toBeVisible();
  await expect(page.getByText(/1 por subir/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Esta puerta' })).toBeVisible();
  const queued = await page.evaluate(() => JSON.parse(localStorage.getItem('mc-door-v1') || '{}').queue.length);
  expect(queued).toBe(1);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => calls.filter((c) => c === 'door_sync').length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('mc-door-v1') || '{}').queue.length)).toBe(0);
});
