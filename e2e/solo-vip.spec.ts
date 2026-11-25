import { expect, test } from '@playwright/test';
import { install } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

// Una fecha donde todo lo que se vende es VIP (como Vinicius): la sección "Entradas" estaría vacía y no se muestra.
const SOLO_VIP = TYPES.filter((t) => t.sector === 'vip');

test('sin entradas comunes, el celular no muestra "Entradas" y sí "VIP"', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page, SOLO_VIP);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'VIP', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entradas', exact: true })).toHaveCount(0);
});

test('sin entradas comunes, la compu muestra el VIP sin el selector General / VIP', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page, SOLO_VIP);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'VIP', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Agregar Voucher VIP/ }).first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Tipo de entrada' })).toHaveCount(0);
});

test('con entradas comunes y VIP, sigue todo igual (Entradas y VIP)', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Entradas', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'VIP', exact: true })).toBeVisible();
});
