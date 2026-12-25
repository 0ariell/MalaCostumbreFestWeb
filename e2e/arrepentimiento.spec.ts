import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };

test('arrepentimiento sin cuenta: valida, envía y muestra el código de trámite', async ({ page }) => {
  let body: Record<string, unknown> = {};
  await install(page, { persona: 'cliente', latency: 20 });
  await page.route(/rpc\/regret_request/, (r) => {
    body = JSON.parse(r.request().postData() || '{}');
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: 'ARR-1A2B3C4D', at: new Date().toISOString() }) });
  });
  await page.goto('/arrepentimiento');
  await page.getByRole('button', { name: 'Quiero arrepentirme' }).click();
  await expect(page.locator('#rg-name')).toBeFocused();
  await page.fill('#rg-name', 'Lucía Fernández');
  await page.fill('#rg-dni', '40.123.456');
  await page.fill('#rg-email', 'lucia@example.com');
  await page.getByRole('button', { name: 'Quiero arrepentirme' }).click();
  await expect(page.getByText('ARR-1A2B3C4D')).toBeVisible();
  expect(body.p_email).toBe('lucia@example.com');
  expect(body.p_event).toBeTruthy();
});

test('el dueño ve el pedido de arrepentimiento y lo resuelve', async ({ page, context }) => {
  await login(context, 'owner');
  let resolved = '';
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/regret_requests/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(resolved ? [] : [
    { id: 'r1', code: 'ARR-0000AAAA', name: 'Lucía Fernández', dni: '40123456', email: 'lucia@example.com', order_ref: null, order_id: null, in_term: true, status: 'pendiente', note: null, created_at: new Date().toISOString() },
  ]) }));
  await page.route(/rpc\/regret_resolve/, (r) => { resolved = r.request().postData() || ''; return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.goto('/panel/compradores');
  await expect(page.getByText('Hay 1 pedido de arrepentimiento')).toBeVisible();
  // El mail promete la devolución: primero pregunta si ya está hecha.
  await page.getByRole('button', { name: 'Resuelto' }).click();
  await expect(page.getByRole('dialog').getByText('¿Ya devolviste la plata?')).toBeVisible();
  expect(resolved).toBe('');
  await page.getByRole('button', { name: 'Ya está, avisarle' }).click();
  await expect.poll(() => resolved).toContain('resuelto');
});

test('devolver desde el arrepentimiento dice qué compra es y cuánto', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/regret_requests/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([
    { id: 'r1', code: 'ARR-0000AAAA', name: 'Lucía Fernández', dni: '40123456', email: 'lucia@example.com', order_ref: 'mc 90856', order_id: 'o1', in_term: true, status: 'pendiente', note: null, created_at: new Date().toISOString() },
  ]) }));
  await page.route(/rest\/v1\/orders\?select=id,total,status,short_code/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ id: 'o1', total: 18000, status: 'pagada', short_code: 'MC-90856' }]) }));
  await page.goto('/panel/compradores');
  await expect(page.getByText(/compra MC-90856 \(\$18\.000, pagada\) · escribió: mc 90856/)).toBeVisible();
  await page.getByRole('button', { name: 'Devolver', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('¿Devolver $18.000?')).toBeVisible();
  await expect(dialog.getByText(/la compra MC-90856 a Lucía Fernández/)).toBeVisible();
});
