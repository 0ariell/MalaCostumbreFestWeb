import { test, expect, type Page } from '@playwright/test';
import { install } from './mock';

// F4.4: con los datos que mete el Worker en la página, la portada arranca sin pedir portada, catálogo ni lo publicado.
// Acá no hay Worker (astro preview): se graban las respuestas en una primera visita y se arman en el HTML como lo haría él.
const RPC = /\/rest\/v1\/rpc\/(public_home|ticket_catalog|web_public)\b/;

async function record(page: Page) {
  const got: Record<string, unknown> = {};
  const listener = async (r: import('@playwright/test').Response) => {
    const m = r.url().match(RPC);
    if (m && r.request().method() === 'GET' && r.ok()) got[m[1]] = await r.json().catch(() => undefined);
  };
  page.on('response', listener);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i })).toBeVisible({ timeout: 15000 });
  await expect.poll(() => Object.keys(got).length).toBe(3);
  page.off('response', listener);
  // El reloj de las pruebas está fijo (TEST_NOW): la hora del servidor tiene que ser la de la página, como en producción.
  const now = await page.evaluate(() => Date.now());
  got.public_home = { ...(got.public_home as object), server_now: new Date(now).toISOString() };
  return got;
}

async function withBoot(page: Page, boot: unknown) {
  await page.route((url) => url.pathname === '/', async (route) => {
    const res = await route.fetch();
    const tag = `<script type="application/json" id="mc-boot">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script>`;
    await route.fulfill({ response: res, body: (await res.text()).replace('</head>', `${tag}</head>`) });
  });
}

test('con los datos en la página, la portada no los vuelve a pedir', async ({ page }) => {
  await install(page);
  const got = await record(page);
  await withBoot(page, { v: 1, fecha: null, home: got.public_home, catalog: got.ticket_catalog, published: got.web_public });
  const asked: string[] = [];
  page.on('request', (r) => { const m = r.url().match(RPC); if (m && r.method() !== 'OPTIONS') asked.push(m[1]); });
  await page.reload();
  await expect(page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i })).toBeVisible({ timeout: 15000 });
  expect(asked).toEqual([]);
  expect(await page.locator('#mc-boot').count()).toBe(0);
});

test('si los datos de la página son de otra fecha, los pide como siempre', async ({ page }) => {
  await install(page);
  const got = await record(page);
  await withBoot(page, { v: 1, fecha: '01-01', home: got.public_home, catalog: got.ticket_catalog, published: got.web_public });
  const asked: string[] = [];
  page.on('request', (r) => { const m = r.url().match(RPC); if (m && r.method() !== 'OPTIONS') asked.push(m[1]); });
  await page.reload();
  await expect(page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i })).toBeVisible({ timeout: 15000 });
  expect(asked).toContain('public_home');
  expect(asked).toContain('ticket_catalog');
});
