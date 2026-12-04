import { test, expect } from '@playwright/test';
import { install } from './mock';

// F4.5: con algo en el carrito, la portada baja de antemano el checkout (HTML y su código, sin ejecutarlo).
test('al elegir una entrada se adelanta el checkout', async ({ page }) => {
  await install(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i }).click();
  await page.getByRole('button', { name: /^Agregar|Sumar/ }).first().click();
  await expect(page.getByRole('link', { name: /Pagar/ })).toBeVisible();
  await expect.poll(() => page.locator('link[rel="prefetch"][href*="CheckoutApp"]').count(), { timeout: 8000 }).toBe(1);
});
