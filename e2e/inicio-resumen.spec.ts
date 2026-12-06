import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const DASH = { people: 40, inside: 7, capacity: 500, gross: 123456, mp: 100000, transfer: 20000, cash: 3456, other: 0, outsideGross: 0, mpFees: 6000,
  barCreditSold: 50000, barCreditUsed: 12000, byPromoter: [], hourly: [] };

test('Inicio muestra los números que calcula la base (owner_dashboard)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let calls = 0;
  await page.route(/rpc\/owner_dashboard/, (r) => { calls++; return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(DASH) }); });
  let outside = 0;
  await page.route(/rpc\/outside_sales_list/, (r) => { outside++; return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' }); });
  await page.goto('/panel');
  await expect(page.locator('.overview-revenue .overview-amount')).toContainText('123.456');
  await expect(page.locator('.overview-capacity')).toContainText('7 adentro · 33 por entrar');
  await expect(page.locator('.overview-capacity .overview-amount')).toContainText('40');
  expect(calls).toBeGreaterThan(0);
  // Con el resumen de la base no hace falta pedir las ventas por fuera aparte.
  expect(outside).toBe(0);
});

test('si el resumen de la base falla, Inicio avisa y deja reintentar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let fail = true;
  await page.route(/rpc\/owner_dashboard/, (r) => (fail
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: '{}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(DASH) })));
  await page.goto('/panel');
  await expect(page.getByText('No pudimos traer los números.')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.overview-revenue .overview-amount')).toContainText('…');
  fail = false;
  await page.locator('[role="alert"], section, div').filter({ hasText: 'No pudimos traer los números.' }).getByRole('button', { name: 'Reintentar' }).last().click();
  await expect(page.locator('.overview-revenue .overview-amount')).toContainText('123.456');
});
