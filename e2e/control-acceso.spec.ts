import { expect, test, type Page } from '@playwright/test';
import { install } from './mock';
import { EVENT_ID } from './fixtures/ids';

// El control de la pantalla de espera en /checkout pregunta por la fiesta. Un celular nuevo no recuerda ninguna fecha
// (a diferencia del resto de las pruebas): la base real rechaza `id=eq.` vacío y la compra quedaba trabada (22/12/2026).
test.use({ storageState: { cookies: [], origins: [] } });

async function base(page: Page, settings: Record<string, unknown> = {}) {
  await install(page, { latency: 0 });
  const ids: string[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route(/rpc\/principal_event/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(EVENT_ID) }));
  await page.route(/rest\/v1\/events\?.*select=settings(&|$)/, (r) => {
    const id = new URL(r.request().url()).searchParams.get('id') ?? '';
    ids.push(id);
    const ok = /^eq\.[0-9a-f-]{36}$/.test(id);
    return r.fulfill({ status: ok ? 200 : 400, contentType: 'application/json', headers: cors, body: JSON.stringify(ok ? [{ settings }] : { code: '22P02' }) });
  });
  return ids;
}

for (const [name, url] of [['con la fecha en el link', `/checkout?fecha=${EVENT_ID}`], ['sin fecha en el link', '/checkout']]) {
  test(`pago en un celular nuevo, ${name}: abre`, async ({ page }) => {
    const ids = await base(page);
    await page.goto(url);
    await expect(page.locator('#site-gate-check')).toHaveCount(0);
    await expect(page.getByText('No pudimos comprobar el acceso', { exact: false })).toHaveCount(0);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set([`eq.${EVENT_ID}`]));
  });
}

test('pago en un celular nuevo con la web cerrada: vuelve a la portada', async ({ page }) => {
  await base(page, { site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' });
  await page.goto(`/checkout?fecha=${EVENT_ID}`);
  await expect(page).toHaveURL(/localhost:4399\/$/);
});
