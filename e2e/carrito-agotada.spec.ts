import { expect, test } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';

// Una entrada que se agotó mientras estaba en el carrito no puede figurar como "elegida" (ni como gratis).
test('portada: una entrada agotada que quedó en el carrito no cuenta ni muestra la barra de pago', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ 't-m4': 1 })));   // Mesa 4: vendida
  await install(page, { latency: 0 });
  await realCatalog(page);
  await page.goto('/');
  await page.waitForTimeout(800);
  await expect(page.getByText(/\d+ elegidas?/)).toHaveCount(0);
});
