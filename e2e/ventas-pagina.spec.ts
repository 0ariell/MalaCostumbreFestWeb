import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const row = (i: number) => ({
  id: `ae000000-0000-4000-8000-00000000000${i}`, event_id: 'e1', buyer_id: 'b', buyer_name: `Comprador Base ${i}`, buyer_dni: `3091000${i}`,
  buyer_email: `c${i}@example.test`, promoter_id: null, channel: 'online', status: 'pagada', subtotal: 1000, fees: 0, total: 1000,
  balance_paid: 0, pay_method: 'mp', created_at: `2026-11-1${i}T22:00:00Z`, created_by: 'b',
  items: [{ order_id: `ae000000-0000-4000-8000-00000000000${i}`, batch_id: 'x', ticket_type_id: 'y', quantity: 1, unit_price: 1000, unit_fee: 0 }],
});
const PAGE = {
  counts: { confirmadas: 41, pendientes: 2, anuladas: 3 },
  paid: { count: 41, gross: 987654, mp: 900000, transfer: 80000, cash: 7654 },
  matching: 41, rows: [row(1), row(2)], next: { created: '2026-11-12T22:00:00Z', id: 'ae000000-0000-4000-8000-000000000002' },
};

test('Ventas muestra la página que arma la base (sales_page)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const bodies: Record<string, unknown>[] = [];
  await page.route(/rpc\/sales_page/, async (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    bodies.push(body);
    // "Ver más" agranda la misma consulta: con 60 vienen las 3 (todas).
    const res = body.p_limit > 30 ? { ...PAGE, matching: 3, rows: [row(1), row(2), row(3)], next: null } : PAGE;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(res) });
  });
  await page.goto('/panel/ventas');
  await expect(page.getByText('987.654')).toBeVisible();
  await expect(page.getByText('Comprador Base 1')).toBeVisible();
  await expect(page.getByText('41 compras')).toBeVisible();
  await expect(page.getByRole('button', { name: /Confirmadas\s*41/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver 30 más' })).toBeVisible();
  // El dueño pide todas (sin recorte de públicas) y con las pendientes.
  expect(bodies.find((b) => b.p_status === '')).toMatchObject({ p_promoters: null, p_owner: true, p_limit: 30 });
  // "Ver más" vuelve a pedir la misma lista, más larga (así se mantiene al día entera).
  await page.getByRole('button', { name: 'Ver 30 más' }).click();
  await expect(page.getByText('Comprador Base 3')).toBeVisible();
  await expect(page.getByText('Comprador Base 1')).toBeVisible();
  expect(bodies.some((b) => b.p_limit === 60 && !b.p_after_id)).toBe(true);
  await expect(page.getByRole('button', { name: /Ver .*más/ })).toHaveCount(0);
  // Buscar pide de nuevo a la base con el texto.
  await page.getByPlaceholder('Nombre, DNI o mail…').fill('base 2');
  await expect.poll(() => bodies.some((b) => b.p_q === 'base 2')).toBe(true);
});

test('si la página de la base falla, Ventas calcula como antes', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rpc\/sales_page/, (r) => r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: '{}' }));
  await page.goto('/panel/ventas');
  await expect(page.getByText(/\d+ compras?$/)).toBeVisible();
  await expect(page.getByText('Comprador Base 1')).toHaveCount(0);
});
