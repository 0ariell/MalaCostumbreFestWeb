import { test, expect } from '@playwright/test';
import { install, login } from './mock';

test('el panel cambia de sección sin recargar ni pedir datos de nuevo, y Atrás cierra la hoja', async ({ page, context }) => {
  await login(context, 'owner');
  const log: string[] = [];
  let documents = 0;
  page.on('request', (r) => { if (r.resourceType() === 'document') documents++; });
  await install(page, { persona: 'owner', latency: 100, log });
  await page.goto('/panel');
  await expect(page.locator('main#contenido h1')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const before = log.length;

  await page.locator('nav.fixed').getByText('Ventas').click();
  await expect(page).toHaveURL(/\/panel\/ventas$/);
  await expect(page.locator('main#contenido h1')).toContainText('Ventas');
  expect(documents).toBe(1);
  expect(log.length - before).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Más' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/panel\/ventas$/);

  await page.getByRole('button', { name: 'Más' }).click();
  await page.locator('dialog').getByText('Precios y entradas').click();
  await expect(page).toHaveURL(/\/panel\/entradas$/);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/panel\/ventas$/);
  expect(documents).toBe(1);
});
