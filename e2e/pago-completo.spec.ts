import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;

test('panel: una mesa se pasa de pago completo a seña y se guarda solo ese cambio', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const patches: any[] = [];
  await page.route(/rest\/v1\/ticket_types\?id=eq\./, (r) => {
    if (r.request().method() !== 'PATCH') return r.fallback();
    patches.push(JSON.parse(r.request().postData() || '{}'));
    return r.fulfill({ status: 204, headers: cors, body: '' });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/entradas');
  const card = page.getByRole('region', { name: 'GASOLINA' });
  await card.getByRole('button', { name: 'Opciones de GASOLINA' }).click();
  await page.getByRole('menuitem', { name: /Editar entrada/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Editar GASOLINA' });
  await sheet.getByText('Avanzado').click();
  const pay = sheet.getByRole('group', { name: 'Forma de pago' });
  await expect(pay.getByRole('radio', { name: /Pago completo/ })).toBeChecked();
  await pay.getByText('Con seña').click();
  await expect(pay.getByRole('radio', { name: /Con seña/ })).toBeChecked();
  // Un solo Guardar, pegado abajo de la hoja mientras se desplaza.
  const save = sheet.getByRole('button', { name: 'Guardar', exact: true });
  await expect(save).toBeInViewport();
  await page.screenshot({ path: shot('forma-de-pago-390') });
  await save.click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ allow_deposit: true });
});

test('links: una mesa que se paga completa no ofrece seña', async ({ page, context }) => {
  await login(context, 'rrpp');
  await install(page, { persona: 'rrpp', latency: 0 }); await realCatalog(page);
  await page.goto('/panel/links');
  await page.getByRole('button', { name: 'Mesas y VIP', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar GASOLINA', exact: true }).click();
  await expect(page.getByText('Se paga completo: no admite seña.')).toBeVisible();
  await expect(page.getByLabel('Cobrar una seña')).toHaveCount(0);
});
