import { test, expect } from '@playwright/test';
import { install } from './mock';

// "Decir cuántas quedan" (Panel → ¿Qué fecha? → ⋯ de la fecha): la tanda a la venta dice cuántas quedan.
test('con el ajuste prendido, la web dice cuántas quedan', async ({ page }) => {
  await install(page, { latency: 10, settings: { show_remaining: true } });
  await page.goto('/#entradas');
  await expect(page.getByText(/Quedan? \d+ (QR )?disponibles?/).first()).toBeAttached();
  if (process.env.OUT) { await page.getByText(/Quedan? \d+/).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.OUT}/quedan.png` }); }
});
test('apagado (por defecto), no dice nada', async ({ page }) => {
  await install(page, { latency: 10 });
  await page.goto('/#entradas');
  await expect(page.getByText('Con consumición').first()).toBeAttached();
  await expect(page.getByText(/Quedan? \d+ (QR )?disponibles?/)).toHaveCount(0);
});
// Con sesión, la base topea los lugares al máximo por persona; con "cuántas quedan" prendido manda 'remaining' real.
// Antes la web decía "Queda 1 QR disponible" (el tope) aunque quedaran 165.
test('con sesión, dice los lugares reales y no el tope por persona', async ({ page, context }) => {
  const { login, USERS } = await import('./mock');
  const { EVENT_ROW, TYPES } = await import('./fixtures/catalog');
  await login(context, 'cliente');
  await install(page, { latency: 0, settings: { show_remaining: true } });
  const batches = TYPES.flatMap((t) => t.batches).map((b: any) => ({ ...b, quota: 1, sold: 0, reserved: 0, remaining: 165, has_capacity: true }));
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
    event: { ...EVENT_ROW, settings: { ...(EVENT_ROW as any).settings, show_remaining: true } }, ticket_types: TYPES.map(({ batches: _b, ...t }) => t), batches,
    orders: [], tickets: [], wallets: [], secrets: {}, roles: [],
  }) }));
  void USERS;
  await page.goto('/#entradas');
  await expect(page.getByText(/Quedan 165 (QR )?disponibles/).first()).toBeAttached();
  await expect(page.getByText(/Queda 1 /)).toHaveCount(0);
});
