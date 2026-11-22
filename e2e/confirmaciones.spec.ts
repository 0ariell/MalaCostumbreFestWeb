import { test, expect } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

test('cerrar la venta pide confirmar con un diálogo propio y Cancelar no cambia nada', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const calls: string[] = [];
  page.on('request', (r) => { if (/rpc\/set_sale_status/.test(r.url())) calls.push(r.url()); });
  page.on('dialog', (d) => { throw new Error(`apareció un diálogo del navegador: ${d.message()}`); });
  await page.goto('/panel');
  const sw = page.getByRole('switch', { name: 'Venta abierta' });
  await expect(sw).toBeChecked();
  await sw.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: '¿Cerrar la venta?' })).toBeVisible();
  await expect(dialog).toContainText('Nadie va a poder comprar');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(sw).toBeChecked();
  expect(calls).toEqual([]);
});
