import { expect, test } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';

// Se registró desde el checkout y abre el link del mail (en otra pestaña): tiene que seguir al checkout con su carrito, no quedarse en "Ingresar".
test('el link de confirmación del mail lleva al checkout con el carrito', async ({ page, context }) => {
  await context.addInitScript(() => {
    try {
      if (!localStorage.getItem('__sembrado')) {
        localStorage.setItem('__sembrado', '1');
        localStorage.setItem('mc-auth-next', JSON.stringify({ n: '/checkout', at: Date.now() }));
        localStorage.setItem(`mc-cart-shared:${localStorage.getItem('mc-principal')}`, JSON.stringify({ cart: { 't-ent': 1 }, at: Date.now() }));
      }
    } catch (e) { /* */ }
  });
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await page.goto('/login#access_token=viejo&refresh_token=r&expires_in=3600&type=signup');
  await page.waitForURL(/\/checkout/);
  await expect(page.getByRole('heading', { name: 'Tus datos' })).toBeVisible();   // el carrito llegó con ella
});
