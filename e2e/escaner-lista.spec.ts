import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

// El modo solo escáner también tiene que renovar la lista solo (cada 5 minutos con señal).
test('modo solo escáner: renueva la lista cada 5 minutos', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await realCatalog(page);
  let bajadas = 0;
  await page.route(/rpc\/door_list_v2/, (r) => { bajadas++; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }); });
  await page.clock.install();
  await page.goto('/staff/escaner');
  await expect.poll(() => bajadas).toBe(1);         // la primera vez en el celular baja sola
  await page.clock.fastForward('05:05');
  await expect.poll(() => bajadas).toBeGreaterThanOrEqual(2);
});
