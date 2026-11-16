import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

const types = TYPES.map(t => t.name === 'RAKATA' ? { ...t, sold_outside: true, batches: t.batches.map(b => ({ ...b, sold: 0 })) }
  : t.name === 'GASOLINA' ? { ...t, batches: t.batches.map(b => ({ ...b, sold: b.quota })) } : t);

for (const width of [390, 1440]) for (const theme of ['dark', 'light']) {
  test(`ventas por fuera en ambas pantallas (${width}, ${theme})`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    await realCatalog(page, types);
    await page.addInitScript(theme => localStorage.setItem('mc-panel-theme', theme), theme);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/panel/entradas');
    const outside = page.getByRole('radio', { name: 'Vendidas por fuera', exact: true });
    await outside.focus(); await page.keyboard.press('Enter');
    await expect(outside).toHaveAttribute('aria-checked', 'true');
    await expect(outside).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('region', { name: 'RAKATA', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'GASOLINA', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: `/tmp/mc-outside-entradas-${width}-${theme}.png`, fullPage: true });
    await page.getByRole('radio', { name: 'Vendidas en la web', exact: true }).click();
    await expect(page.getByRole('region', { name: 'GASOLINA', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'RAKATA', exact: true })).toHaveCount(0);
    await page.goto('/panel/transacciones');
    const tab = page.getByRole('tab', { name: 'Vendidas por fuera' });
    await tab.focus(); await page.keyboard.press('Enter');
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('region', { name: 'Ventas por fuera' })).toContainText('RAKATA');
    await expect(page.getByText('Importe sin registrar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Conciliar ahora' })).toHaveCount(0);
    await expect(page.getByRole('radiogroup', { name: 'Período' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: `/tmp/mc-outside-transacciones-${width}-${theme}.png`, fullPage: true });
  });
}

test('ventas por fuera: vacío con un camino para cargar la primera', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Vendidas por fuera' }).click();
  await expect(page.getByText('Todavía no hay ventas por fuera')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir a Precios y entradas' })).toHaveAttribute('href', '/panel/entradas');
});
