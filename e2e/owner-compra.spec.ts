import { test, expect } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

for (const persona of ['owner', 'cliente'] as const) {
  test(`${persona}: límite de Voucher VIP en portada y checkout`, async ({ page, context }) => {
    await login(context, persona); await install(page, { persona, latency: 0 }); await realCatalog(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'VIP', exact: true }).click();
    await page.getByRole('button', { name: 'Agregar Voucher VIP', exact: true }).click();
    await page.getByRole('button', { name: 'Agregar otra Voucher VIP', exact: true }).click();
    if (persona === 'owner') {
      await expect(page.getByRole('button', { name: 'Agregar otra Voucher VIP', exact: true })).toBeEnabled();
      await page.getByRole('button', { name: 'Agregar otra Voucher VIP', exact: true }).click();
    } else await expect(page.getByRole('button', { name: 'Agregar otra Voucher VIP', exact: true })).toBeDisabled();
    await page.getByRole('link', { name: 'Pagar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tu compra', exact: true })).toBeVisible();
    await expect(page.getByText(`${persona === 'owner' ? 3 : 2}× Voucher VIP`, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Pagar.*Mercado Pago/ })).toBeVisible();
  });
}
