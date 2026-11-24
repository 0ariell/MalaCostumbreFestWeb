import { expect, test } from '@playwright/test';
import { install } from './mock';
import { EVENT_ROW, realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`mapa de Sucht: mesas libres, vendidas y elegir en el mapa (${size.width}px)`, async ({ page }) => {
    await install(page, { latency: 0 }); await realCatalog(page);
    await page.setViewportSize(size);
    await page.goto('/');
    if (size.width < 1024) await page.getByRole('button', { name: 'VIP', exact: true }).click();
    else await page.getByRole('button', { name: 'Mesas y VIP' }).click();
    const toggle = page.getByRole('button', { name: /Mapa de mesas/ }).filter({ visible: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const map = page.getByRole('group', { name: 'Mapa de Sucht con las mesas' }).filter({ visible: true }).first();
    await page.waitForTimeout(700);
    await expect(map).toBeVisible();
    await expect(page.getByText('Quedan 5 de 7 mesas').first()).toBeVisible();
    await expect(map.getByRole('img', { name: 'Mesa RAKATA, vendida' })).toBeVisible();
    await map.getByRole('button', { name: /Mesa GASOLINA/ }).click();
    await expect(map.getByRole('button', { name: /Mesa GASOLINA, .*elegida/ })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: shot(`mapa-mesas-${size.width}`) });
  });
}

test('todas las mesas vendidas: el mapa se apaga y dice sold out', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  const sold = TYPES.flatMap((t) => t.batches.map((b) => ({ ...b, sold: t.kind === 'mesa' ? b.quota : b.sold })));
  await page.route(/rest\/v1\/batches/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(sold) }));
  await page.route(/rest\/v1\/events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ id: TYPES[0].event_id, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Castelar', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', updated_at: new Date().toISOString(), settings: {}, ticket_types: TYPES.map((t) => ({ ...t, batches: t.batches.map((b) => ({ ...b, sold: t.kind === 'mesa' ? b.quota : b.sold })) })) }]) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  await page.getByRole('button', { name: /Mapa de mesas/ }).filter({ visible: true }).click();
  await expect(page.getByRole('group', { name: 'Mapa de Sucht: todas las mesas están vendidas' })).toBeVisible();
  await expect(page.getByText('Se vendieron todas las mesas.')).toBeVisible();
  await expect(page.getByText('Sold').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Todavía quedan vouchers VIP.')).toBeVisible();
  await page.waitForTimeout(1900);
  await page.screenshot({ path: shot('mapa-sold-out-390') });
});

test('el mapa también se abre desde La noche', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'La noche', exact: true }).click();
  await page.getByRole('button', { name: 'Mapa de Sucht' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mapa de Sucht' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Mesa RAKATA, vendida' })).toBeVisible();
  await page.screenshot({ path: shot('mapa-dialogo-390') });
  await dialog.getByRole('button', { name: 'Cerrar el mapa' }).click();
  await expect(dialog).toBeHidden();
});

// El plano de mesas es el de Sucht: en otra sede (Vinicius) no se muestra, ni el desplegable ni el botón.
test('en otra sede no hay mapa de mesas', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  const row = { ...EVENT_ROW, venue: 'Vinicius' };
  await page.route(/rest\/v1\/events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify(new URL(r.request().url()).searchParams.get('select')?.includes('ticket_types(') ? [{ ...row, ticket_types: TYPES }] : [row]) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  await expect(page.getByText(/vouchers VIP/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Mapa de mesas/ })).toHaveCount(0);
  await expect(page.getByText(/Mapa de Sucht/)).toHaveCount(0);
});
