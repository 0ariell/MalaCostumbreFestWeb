import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
// GASOLINA se vendió por fuera de la web: el resto del catálogo, igual.
const withOutside = TYPES.map((t) => (t.name === 'GASOLINA' ? { ...t, sold_outside: true } : t));

test('mesa vendida por fuera: en el mapa y en la lista figura vendida y no se puede elegir', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.route(/rest\/v1\/ticket_types/, (r) => r.fulfill(json(withOutside.map(({ batches, ...t }) => t))));
  await page.route(/rest\/v1\/(events|rpc\/ticket_catalog)/, (r) => r.fulfill(json([{ id: TYPES[0].event_id, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Castelar', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', updated_at: new Date().toISOString(), settings: { venue_plan: { layout: 'legacy_sucht' } }, ticket_types: withOutside }])));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  // Ya no se cuenta entre las que quedan (RAKATA ya estaba vendida por la web).
  await expect(page.getByText('Quedan 4 de 7 mesas').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reservar GASOLINA' })).toHaveCount(0);
  // Vendida: igual dice el precio que tenía.
  const sold = page.getByRole('region', { name: /Vendidas/ }).filter({ visible: true }).first();
  await expect(sold.getByText(/^\$[\d.]+$/).first()).toBeVisible();
  await sold.scrollIntoViewIfNeeded();
  await sold.screenshot({ path: shot('mesas-vendidas-precio-390') });
  await page.getByRole('button', { name: /Mapa de mesas/ }).filter({ visible: true }).click();
  const map = page.getByRole('group', { name: 'Mapa de Sucht con las mesas' }).filter({ visible: true }).first();
  await expect(map.getByRole('img', { name: /^Mesa GASOLINA, vendida a \$[\d.]+$/ })).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: shot('mesa-por-fuera-web-390') });
});

test('panel: marcar una mesa como vendida por fuera pide confirmación y guarda la nota', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const calls: any[] = [];
  await page.route(/rpc\/set_sold_outside$/, (r) => { calls.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/entradas');
  const card = page.getByRole('region', { name: 'GASOLINA' });
  await card.getByRole('button', { name: 'Opciones de GASOLINA' }).click();
  await page.getByRole('menuitem', { name: /Marcar como vendida por fuera/ }).click();
  const dialog = page.getByRole('dialog', { name: /GASOLINA: vendida por fuera/ });
  await dialog.getByLabel(/A quién se la vendiste/).fill('Juan Pérez, por WhatsApp');
  await page.screenshot({ path: shot('mesa-por-fuera-panel') });
  await dialog.getByRole('button', { name: 'Marcar como vendida' }).click();
  await expect.poll(() => calls[0]).toMatchObject({ p_on: true, p_note: 'Juan Pérez, por WhatsApp' });
  // Una mesa vendida por la web no ofrece la opción.
  const rakata = page.getByRole('region', { name: 'RAKATA' });
  await rakata.getByRole('button', { name: 'Opciones de RAKATA' }).click();
  await expect(page.getByRole('menuitem', { name: /Editar entrada/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /vendida por fuera/ })).toHaveCount(0);
});
