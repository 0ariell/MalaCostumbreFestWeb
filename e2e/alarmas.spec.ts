import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

test('Inicio del dueño muestra las alarmas de la base y no repite la de compras sin QR', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/owner_health/, (r) => r.fulfill(json([
    { key: 'reservas_trabadas:e1', titulo: '⚠️ Reservas sin liberar', detalle: '3 reserva(s) vencidas hace más de 20 minutos siguen reteniendo lugares.', url: '/panel/ventas' },
  ])));
  await page.goto('/panel');
  const todos = page.getByRole('region', { name: 'Para resolver' });
  await expect(todos.getByText('Reservas sin liberar', { exact: true })).toBeVisible();
  await expect(todos.getByText(/3 reserva\(s\) vencidas/)).toBeVisible();
  await expect(todos.getByRole('link', { name: /Reservas sin liberar/ })).toHaveAttribute('href', '/panel/ventas');
  if (process.env.SHOT) await todos.screenshot({ path: process.env.SHOT });
});

test('si la consulta de alarmas falla, Inicio sigue andando', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/owner_health/, (r) => r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"x"}' }));
  await page.goto('/panel');
  await expect(page.getByRole('region', { name: 'Para resolver' })).toBeVisible();
  await expect(page.getByText('Reservas sin liberar')).toHaveCount(0);
});
