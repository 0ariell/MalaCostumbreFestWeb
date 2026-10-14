import { test, expect } from '@playwright/test';
import { install, login } from './mock';

test('el menú, la cuenta regresiva y el espacio de entradas existen sin JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto('http://localhost:4399/');
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link')).toHaveText(['Entradas', 'Line-up', 'Info', 'Mi cuenta']);
  await expect(nav.getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('href', '/mi-cuenta');
  await expect(page.getByText(/^Faltan \d+/)).toBeVisible();
  await expect(page.locator('[aria-label="Cargando entradas"]')).toBeAttached();
  await context.close();
});

for (const persona of ['cliente', 'owner'] as const) {
  test(`la navegación no cambia al verificar la sesión de ${persona}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await install(page, { persona, latency: 400 });
    await login(context, persona);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Principal' });
    const before = await nav.boundingBox();
    await expect(nav.getByRole('link')).toHaveText(['Entradas', 'Line-up', 'Info', 'Mi cuenta']);
    await expect(page.getByRole('button', { name: /Agregar/ }).first()).toBeVisible();
    await expect(nav.getByRole('link')).toHaveText(['Entradas', 'Line-up', 'Info', 'Mi cuenta']);
    const after = await nav.boundingBox();
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(1);
    expect(Math.abs(after!.width - before!.width)).toBeLessThan(1);
  });
}
