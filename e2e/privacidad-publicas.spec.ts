import { expect, test } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ROW, TYPES, realCatalog } from './fixtures/catalog';

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const board = { mode: 'mayor', basis: 'pagadas', rows: [
  { promoter_id: 'otra-publica', name: 'Ventas ajenas', entries: 9999, checked_in: 999, vip_units: 500, earned: 9999999, me: true },
  { promoter_id: USERS.rrpp.id, name: 'Tomi', entries: 4, checked_in: 2, vip_units: 1, next_goal: 10, next_reward: 20000, vip_commission: 12000, earned: 12000, owed: 12000, me: true },
] };

for (const width of [390, 1440]) for (const theme of ['dark', 'light']) {
  test(`pública ve únicamente su actividad (${width}, ${theme})`, async ({ page, context }) => {
    await login(context, 'rrpp'); await install(page, { persona: 'rrpp', latency: 0 }); await realCatalog(page);
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(theme => localStorage.setItem('mc-panel-theme', theme), theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // También se comprueba la defensa visual frente a una respuesta anterior compartida.
    await page.route(/rpc\/promoter_board/, r => r.fulfill(json(board)));
    await page.goto('/panel');
    await expect(page.getByText('Tus ventas, tus objetivos y lo que llevás ganado.')).toBeVisible();
    await expect(page.getByText('Llevás ganado', { exact: true })).toBeVisible();
    await expect(page.getByText('Ventas ajenas')).toHaveCount(0);
    await expect(page.getByText(/Ranking de públicas|Vas primero|para pasar a|Aforo vendido|Recaudado/)).toHaveCount(0);
    await expect(page.getByText('4', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: `/tmp/mc-privacidad-${width}-${theme}.png`, fullPage: true });
    await page.goto('/panel/mi-actividad');
    await expect(page.getByRole('heading', { name: 'Mi actividad como pública' })).toBeVisible();
    await expect(page.getByText('Ventas ajenas')).toHaveCount(0);
    await expect(page.getByText(/Ranking de públicas|Vas primero|para pasar a/)).toHaveCount(0);
  });
}

test('ventas propias y CSV excluyen compras ajenas incluso con filtros manipulados', async ({ page, context }) => {
  await login(context, 'rrpp'); await install(page, { persona: 'rrpp', latency: 0 });
  const order = { event_id: EVENT_ROW.id, buyer_id: USERS.cliente.id, channel: 'online', status: 'pagada', total: 10000, subtotal: 10000, fees: 0, created_at: new Date().toISOString() };
  await page.route(/rest\/v1\/orders/, r => r.fulfill(json([
    { ...order, id: 'propia', buyer_name: 'Compra propia', buyer_dni: '30111111', buyer_email: 'propia@example.test', promoter_id: USERS.rrpp.id },
    { ...order, id: 'ajena', buyer_name: 'Compra ajena', buyer_dni: '30222222', buyer_email: 'ajena@example.test', promoter_id: 'otra-publica' },
  ])));
  await page.goto('/panel/mis-ventas');
  await expect(page.getByRole('button', { name: 'Ver compra de Compra propia' })).toBeVisible();
  await expect(page.getByText('Compra ajena')).toHaveCount(0);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  const stream = await (await downloadPromise).createReadStream();
  const chunks = []; for await (const chunk of stream!) chunks.push(chunk);
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain('Compra propia'); expect(csv).not.toContain('Compra ajena');
  await page.goto('/panel/mis-ventas?publica=otra-publica');
  await expect(page.getByText('Compra ajena')).toHaveCount(0);
  for (const path of ['ventas', 'publicas', 'transacciones', 'escaneos', 'equipo', 'ventas-equipo', 'entradas']) {
    await page.goto(`/panel/${path}`);
    await expect(page.getByText('No tenés acceso a esta sección.')).toBeVisible();
  }
});

test('actividad propia: carga, sin señal, reintento y estado vacío', async ({ page, context }) => {
  await login(context, 'rrpp'); await install(page, { persona: 'rrpp', latency: 0 });
  let fail = true;
  await page.route(/rpc\/promoter_board/, async r => { await new Promise(resolve => setTimeout(resolve, 800)); return fail ? r.abort('internetdisconnected') : r.fulfill(json({ ...board, rows: [] })); });
  await page.goto('/panel');
  await expect(page.getByLabel('Cargando tus ventas')).toBeVisible();
  await expect(page.getByText('No pudimos actualizar tus ventas.')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Compartí tu link: tus ventas aparecerán acá.')).toBeVisible();
  await expect(page.getByText('Ranking de públicas')).toHaveCount(0);
});

test('catálogo sin contadores permite elegir entradas y la web no consulta totales', async ({ page }) => {
  const log: string[] = [];
  await install(page, { latency: 0, log }); await realCatalog(page);
  const types = TYPES.map(t => ({ ...t, batches: t.batches.map(({ quota, sold, reserved, ...b }) => ({ ...b,
    available_units: Math.min(t.max_per_order, Math.max(0, quota - sold - reserved)), has_capacity: quota > 0, has_sales: sold > 0, low_stock: quota - sold - reserved <= 15,
  })) }));
  await page.route(/rpc\/ticket_catalog/, r => r.fulfill(json([{ ...EVENT_ROW, ticket_types: types }])));
  await page.goto('/');
  await page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i }).click();
  await page.getByRole('button', { name: /^Agregar/ }).first().click();
  await expect(page.getByRole('link', { name: /Pagar/ })).toBeVisible();
  await page.goto('/cornudos');
  await expect(page.getByText('Elegí tu bando al sacar la entrada. Nos vemos en la pista.')).toBeVisible();
  expect(log.some(line => line.includes('vibe_counts'))).toBe(false);
});
