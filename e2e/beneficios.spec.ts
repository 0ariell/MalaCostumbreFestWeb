import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });

test('link de beneficio: con cuenta se reclama con un toque', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  let claimed = false;
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state: claimed ? 'reclamado' : 'disponible', title: 'Sorteo historia', kind: 'entrada', quantity: 2, type_name: 'Voucher VIP', mine: claimed })));
  await page.route(/rpc\/claim_benefit/, (r) => { claimed = true; return r.fulfill(json('link-1')); });
  await page.goto('/beneficio?c=abc123');
  await expect(page.getByText('2 × Voucher VIP')).toBeVisible();
  await page.getByRole('button', { name: 'Reclamar mi beneficio' }).click();
  await expect(page.getByText('¡Es tuyo!')).toBeVisible();
});

test('link de beneficio sin cuenta: pide ingresar y guarda el código', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 20 });
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state: 'disponible', title: 'Regalo', kind: 'saldo', amount: 15000 })));
  await page.goto('/beneficio?c=zzz999');
  await expect(page.getByText(/15\.000 de saldo para la barra/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', /registro\?next=%2Fbeneficio%3Fc%3Dzzz999/);
  expect(await page.evaluate(() => localStorage.getItem('mc-beneficio'))).toBe('zzz999');
});

test('dueño: crea un beneficio y copia los links', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let body: Record<string, unknown> = {};
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['t1', 't2'])); });
  await page.goto('/panel/beneficios');
  await page.getByRole('radio', { name: /Saldo para la barra/ }).click();
  await page.fill('#bn-title', 'Sorteo IG');
  await page.locator('#bn-amount').fill('20000');
  await page.fill('#bn-links', '2');
  await page.getByRole('button', { name: 'Crear y copiar links' }).click();
  await expect.poll(() => body.p_kind).toBe('saldo');
  expect(body.p_amount).toBe(20000);
  expect(body.p_links).toBe(2);
});

test('dueño: una entrada de regalo para varias personas (se puede borrar el 1 y escribir otro número)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  let body: Record<string, unknown> = {};
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['t1'])); });
  await page.goto('/panel/beneficios');
  await page.fill('#bn-title', 'Free para 3');
  await page.locator('#bn-type').selectOption({ index: 1 });
  const qty = page.locator('#bn-qty');
  await qty.click();
  await qty.press('Backspace');
  await expect(qty).toHaveValue('');
  await qty.pressSequentially('3');
  await expect(qty).toHaveValue('3');
  await page.locator('#bn-links').fill('1');
  await page.getByRole('button', { name: 'Crear y copiar links' }).click();
  await expect.poll(() => body.p_kind).toBe('entrada');
  expect(body.p_quantity).toBe(3);
  expect(body.p_links).toBe(1);
});
