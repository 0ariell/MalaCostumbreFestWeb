import { expect, test, type Page } from '@playwright/test';
import { TEST_NOW, install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';
const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const ago = (min: number) => new Date(TEST_NOW.getTime() - min * 60_000).toISOString();

/** Servidor de barra simulado: una caja, ventas y lo que el encargado ve. */
async function barServer(page: Page, opts: { lead?: boolean; sales?: unknown[]; board?: unknown; stock?: unknown[]; left?: unknown[] } = {}) {
  const log: { fn: string; body: any }[] = [];
  let caja: Record<string, unknown> | null = null;
  const track = (fn: string, handler: (b: any) => unknown) => page.route(new RegExp(`rpc/${fn}$`), (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    log.push({ fn, body: b });
    return r.fulfill(ok(handler(b)));
  });
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill(ok([
    { id: 'p1', event_id: EVENT, name: 'Fernet Branca', category: 'tragos', price: 10000, active: true, updated_at: TEST_NOW.toISOString() },
    { id: 'p2', event_id: EVENT, name: 'Cerveza', category: 'cervezas', price: 5000, active: true, updated_at: TEST_NOW.toISOString() },
  ])));
  await track('bar_me', () => ({ encargado: !!opts.lead, caja, pedidos: [], por_resolver: opts.lead ? 1 : 0 }));
  await track('bar_shift_open', (b) => (caja = { id: 'shift-1', station: b.p_station, opening_float: b.p_float, opened_at: TEST_NOW.toISOString(), ventas: 0, retiros: [] }));
  await track('bar_charge_v2', (b) => ({ sale_id: 's1', total: 20000, discount: 0, from_wallet: 0, extra: 20000, balance: null, _m: b.p_method }));
  await track('bar_void_v2', () => ({ estado: 'anulada' }));
  await track('bar_my_sales', () => opts.sales ?? []);
  await track('bar_shift_close', (b) => { caja = null; return { cerrada: true, esperado: 25000, contado: b.p_counted, diferencia: b.p_counted - 25000 }; });
  await track('bar_board', () => opts.board ?? { cajas: [], pedidos: [] });
  await track('bar_void_decide', () => ({ estado: 'aprobada' }));
  await track('bar_withdraw', () => ({ esperado: 25000 }));
  await track('bar_stock_status', () => opts.stock ?? [
    { id: 'p1', nombre: 'Fernet Branca', categoria: 'botellas', precio: 30000, unidades: 1, apertura: null, apertura_a: null, cierre: null, cierre_a: null, reposiciones: 0, mermas: 0, vendidas: 0, deberia: null, faltan: null },
    { id: 'p2', nombre: 'Cerveza', categoria: 'cervezas', precio: 5000, unidades: 2, apertura: null, apertura_a: null, cierre: null, cierre_a: null, reposiciones: 0, mermas: 0, vendidas: 0, deberia: null, faltan: null },
  ]);
  await track('bar_stock_left', () => opts.left ?? []);
  await track('bar_stock_count', (b) => ({ guardados: b.p_items.length }));
  return log;
}

async function openCaja(page: Page, float = '20000') {
  await page.goto('/staff/barra');
  await expect(page.getByRole('heading', { name: 'Abrí tu caja' })).toBeVisible();
  await page.getByLabel('Plata con la que abrís').fill(float);
  await page.getByRole('button', { name: 'Abrir caja' }).click();
  await expect(page.getByRole('button', { name: /^Fernet Branca/ })).toBeVisible();
}

test.use({ viewport: { width: 390, height: 844 } });

test('abrir la caja, cobrar, deshacer con motivo y cerrar a ciegas', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const log = await barServer(page);

  await page.goto('/staff/barra');
  await expect(page.getByRole('heading', { name: 'Abrí tu caja' })).toBeVisible();
  // Con $0 hay que decir que es a propósito.
  await expect(page.getByRole('button', { name: 'Abrir caja' })).toBeDisabled();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-abrir.png` : 'test-results/barra-abrir.png' });
  await page.getByLabel('Plata con la que abrís').fill('20000');
  await page.getByRole('button', { name: 'Abrir caja' }).click();
  await expect(page.getByRole('button', { name: /^Fernet Branca/ })).toBeVisible();
  expect(log.find((l) => l.fn === 'bar_shift_open')?.body).toMatchObject({ p_station: 'Barra 1', p_float: 20000 });

  await page.getByRole('button', { name: /^Fernet Branca/ }).click();
  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Listo' })).toBeVisible();

  // Deshacer pide el motivo; los comunes se eligen con un toque.
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await expect(page.getByRole('heading', { name: '¿Por qué la deshacés?' })).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-motivo.png` : 'test-results/barra-motivo.png' });
  await page.getByRole('button', { name: 'Me equivoqué de producto' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_void_v2')?.body).toMatchObject({ p_reason: 'Me equivoqué de producto' });
  await expect(page.getByText('Venta deshecha')).toBeVisible();

  // Cierre a ciegas: no muestra cuánto debería haber hasta que se cuenta.
  await page.locator('summary[aria-label="Menú"]').click();
  await page.getByRole('button', { name: 'Cerrar mi caja' }).click();
  await expect(page.getByRole('heading', { name: /Cerrar mi caja/ })).toBeVisible();
  await expect(page.getByText(/25\.000|debería/i)).toHaveCount(0);
  await page.getByLabel('Plata contada').fill('24000');
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-cierre.png` : 'test-results/barra-cierre.png' });
  await page.getByRole('button', { name: 'Cerrar caja' }).click();
  await expect(page.getByText('Faltan $1.000.')).toBeVisible();
  await expect(page.getByText('$25.000')).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-resultado.png` : 'test-results/barra-resultado.png' });
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('heading', { name: 'Abrí tu caja' })).toBeVisible();
});

test('una venta de hace más de 5 minutos se le pide al encargado', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const log = await barServer(page, { sales: [
    { ref: 'r1', hora: ago(12), total: 20000, efectivo: 20000, transferencia: 0, saldo: 0, beneficio: 0, anulada: null, motivo: null, productos: [{ nombre: 'Fernet Branca', cantidad: 2 }], pedido: null },
    { ref: 'r2', hora: ago(2), total: 5000, efectivo: 0, transferencia: 5000, saldo: 0, beneficio: 0, anulada: null, motivo: null, productos: [{ nombre: 'Cerveza', cantidad: 1 }], pedido: null },
    { ref: 'r3', hora: ago(30), total: 10000, efectivo: 10000, transferencia: 0, saldo: 0, beneficio: 0, anulada: ago(20), motivo: 'Me equivoqué al cobrar', productos: [{ nombre: 'Fernet Branca', cantidad: 1 }], pedido: null },
  ] });
  await openCaja(page);
  await page.locator('summary[aria-label="Menú"]').click();
  await page.getByRole('button', { name: 'Mis ventas' }).click();
  await expect(page.getByRole('heading', { name: /Mis ventas/ })).toBeVisible();
  await expect(page.getByText('Deshecha · Me equivoqué al cobrar')).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-mis-ventas.png` : 'test-results/barra-mis-ventas.png' });
  // La reciente se deshace sola; la vieja necesita al encargado.
  await expect(page.getByRole('button', { name: 'Deshacer', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Pedir anulación al encargado' }).click();
  await expect(page.getByText(/el encargado tiene que aprobarlo/)).toBeVisible();
  await page.getByRole('button', { name: 'Me equivoqué al cobrar' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_void_v2')?.body).toMatchObject({ p_ref: 'r1', p_reason: 'Me equivoqué al cobrar' });
});

test('el encargado aprueba un pedido y retira plata de una caja', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const board = {
    cajas: [{ id: 'c1', user_id: 'u1', nombre: 'Ana Gómez', barra: 'Barra 1', abierta_a: ago(95), fondo: 20000, ventas: 31, efectivo: 180000, transferencia: 90000, anuladas: 2, retiros: 0, esperado: 200000 }],
    pedidos: [{ id: 'q1', motivo: 'Cobré dos veces el mismo trago', pedido_a: ago(4), quien: 'Ana Gómez', barra: 'Barra 1', propio: false, venta_a: ago(18), total: 20000, metodo: 'efectivo', productos: [{ nombre: 'Fernet Branca', cantidad: 2 }] }],
  };
  const log = await barServer(page, { lead: true, board });
  await openCaja(page);
  await expect(page.getByRole('button', { name: '1 pedido' })).toBeVisible();
  await page.getByRole('button', { name: '1 pedido' }).click();
  await expect(page.getByRole('heading', { name: 'Cajas y pedidos' })).toBeVisible();
  await expect(page.getByText('“Cobré dos veces el mismo trago”')).toBeVisible();
  await expect(page.getByText('$200.000')).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-encargado.png` : 'test-results/barra-encargado.png' });
  await page.getByRole('button', { name: 'Aprobar' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_void_decide')?.body).toMatchObject({ p_request: 'q1', p_approve: true });

  await page.getByRole('button', { name: 'Retirar plata' }).click();
  await expect(page.getByRole('heading', { name: 'Retirar de la caja de Ana Gómez' })).toBeVisible();
  await page.getByLabel('Plata que retirás').fill('150000');
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-retiro.png` : 'test-results/barra-retiro.png' });
  await page.getByRole('button', { name: 'Retirar $150.000' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_withdraw')?.body).toMatchObject({ p_shift: 'c1', p_amount: 150000 });
});

test('el encargado cuenta el inventario al abrir', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const log = await barServer(page, { lead: true, board: { cajas: [], pedidos: [] } });
  await openCaja(page);
  await page.locator('summary[aria-label="Menú"]').click();
  await page.getByRole('button', { name: /Cajas y pedidos/ }).click();
  await page.getByRole('button', { name: 'Contar inventario' }).click();
  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
  await expect(page.getByText(/cada venta gasta 2/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nada para guardar todavía' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Fernet Branca' }).fill('12');
  await page.getByRole('textbox', { name: /^Cerveza/ }).fill('40');
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-inventario.png` : 'test-results/barra-inventario.png' });
  await page.getByRole('button', { name: 'Guardar 2 conteos' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_stock_count')?.body).toMatchObject({ p_kind: 'apertura' });
  const sent = log.find((l) => l.fn === 'bar_stock_count')!.body.p_items;
  expect(sent.map((i: any) => [i.product_id, i.qty])).toEqual([['p1', 12], ['p2', 40]]);
  expect(sent.every((i: any) => typeof i.ref === 'string' && i.ref.length > 10)).toBe(true);
});

test('si abre la caja sin señal, queda abierta y se avisa sola al volver', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const log = await barServer(page);
  await page.goto('/staff/barra');
  await expect(page.getByRole('heading', { name: 'Abrí tu caja' })).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByLabel('Plata con la que abrís').fill('10000');
  await page.getByRole('button', { name: 'Abrir caja' }).click();
  await expect(page.getByRole('button', { name: /^Fernet Branca/ })).toBeVisible();   // se puede cobrar sin señal
  expect(log.filter((l) => l.fn === 'bar_shift_open')).toHaveLength(0);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => log.filter((l) => l.fn === 'bar_shift_open').length).toBeGreaterThan(0);
  expect(log.find((l) => l.fn === 'bar_shift_open')?.body).toMatchObject({ p_float: 10000 });
});

test('el cobro flota abajo a la derecha, angosto, y la carta usa todo el ancho', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await barServer(page);
  const now = TEST_NOW.toISOString();
  const menu: [string, string, number][] = [
    ['Fernet con Coca', 'tragos', 15000], ['Destornillador', 'tragos', 10000], ['Gin Tonic', 'tragos', 10000], ['Vodka c/ speed', 'tragos', 10000], ['Campari', 'tragos', 10000], ['Fernet Branca', 'tragos', 10000],
    ['2 Tragos a elección', 'promos', 15000],
    ['Smirnoff + 4 Speed', 'combos', 80000], ['Absolut + 4 Speed', 'combos', 150000], ['2 Federico Alvear', 'combos', 70000], ['2 Absolut + 8 Speed', 'combos', 280000],
    ['Chandon', 'botellas', 60000], ['Nuvo', 'botellas', 300000], ['Federico Alvear', 'botellas', 45000],
    ['Lata Cerveza 473ml', 'cervezas', 10000], ['Porrón Corona', 'cervezas', 10000], ['Botella Agua 500ml', 'sin_alcohol', 5000],
  ];
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill(ok(menu.map(([name, category, price], i) => ({ id: i ? `m${i}` : 'p1', event_id: EVENT, name, category, price, active: true, updated_at: now })))));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCaja(page);
  await page.getByRole('button', { name: /^Fernet con Coca/ }).click();
  await page.getByRole('button', { name: /^Chandon/ }).click();
  const dock = page.getByRole('complementary', { name: 'Pedido y cobro' });
  const box = (await dock.boundingBox())!;
  // Abajo a la derecha y angosto; la carta ocupa más ancho que el widget.
  expect(1440 - (box.x + box.width)).toBeLessThan(40);
  expect(box.width).toBeLessThanOrEqual(400);
  expect(900 - (box.y + box.height)).toBeLessThan(40);
  const grid = (await page.getByRole('heading', { name: 'Tragos', exact: true }).locator('xpath=..').boundingBox())!;
  expect(grid.width).toBeGreaterThan(box.width);
  await expect(dock.getByText('$75.000')).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-flotante-1440.png` : 'test-results/barra-flotante-1440.png' });
  // Lo último de la carta se puede tocar: no queda tapado por el widget.
  await page.mouse.wheel(0, 5000);
  await page.getByRole('button', { name: /^Botella Agua/ }).click();
  await expect(dock.getByText('$80.000')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-flotante-390.png` : 'test-results/barra-flotante-390.png' });
});

const row = (x: Record<string, unknown>) => ({ id: 'p1', nombre: 'Fernet Branca', categoria: 'botellas', precio: 30000, unidades: 1, apertura: 10, apertura_a: TEST_NOW.toISOString(), cierre: null, cierre_a: null, reposiciones: 0, mermas: 0, vendidas: 4, deberia: 6, faltan: null, ...x });

async function openInventory(page: Page) {
  await openCaja(page);
  await page.locator('summary[aria-label="Menú"]').click();
  await page.getByRole('button', { name: /Cajas y pedidos/ }).click();
  await page.getByRole('button', { name: 'Contar inventario' }).click();
  await expect(page.getByRole('heading', { name: 'Inventario' })).toBeVisible();
}

test('lo que entró se carga por cajas y con + y −, y lo escrito no se pierde si se cierra', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const log = await barServer(page, { lead: true, stock: [row({}), row({ id: 'p2', nombre: 'Cerveza', categoria: 'cervezas', precio: 5000, apertura: 48, vendidas: 10, deberia: 38 })] });
  await openInventory(page);
  await page.getByRole('radio', { name: 'Entraron' }).click();
  await expect(page.getByText('Todavía no entró ninguna · quedan 6')).toBeVisible();
  await page.getByRole('button', { name: 'Sumar una caja de 12 a Cerveza' }).click();
  await page.getByRole('button', { name: 'Sumar una caja de 12 a Cerveza' }).click();
  await page.getByRole('button', { name: 'Una más de Fernet Branca' }).click();
  await page.getByRole('button', { name: 'Una más de Fernet Branca' }).click();
  await page.getByRole('button', { name: 'Una menos de Fernet Branca' }).click();
  await expect(page.getByRole('textbox', { name: /^Cerveza/ })).toHaveValue('24');
  await expect(page.getByRole('textbox', { name: 'Fernet Branca' })).toHaveValue('1');
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/barra-inventario-entraron.png` : 'test-results/barra-inventario-entraron.png' });
  // Se cierra sin guardar (o se bloquea el celular): al volver, sigue ahí.
  await page.getByRole('dialog', { name: 'Inventario' }).getByRole('button', { name: 'Cerrar' }).click();
  // Cerrar el inventario deja abierta la ventana de "Cajas y pedidos" que estaba atrás.
  await expect(page.getByRole('dialog', { name: 'Inventario' })).toBeHidden();
  await page.getByRole('button', { name: 'Contar inventario' }).click();
  await page.getByRole('radio', { name: 'Entraron' }).click();
  await expect(page.getByRole('textbox', { name: /^Cerveza/ })).toHaveValue('24');
  await page.getByRole('button', { name: 'Guardar 2 conteos' }).click();
  await expect.poll(() => log.find((l) => l.fn === 'bar_stock_count')?.body).toMatchObject({ p_kind: 'reposicion' });
  const sent = log.find((l) => l.fn === 'bar_stock_count')!.body.p_items;
  expect(sent.map((i: any) => [i.product_id, i.qty])).toEqual([['p1', 1], ['p2', 24]]);
  await expect(page.getByRole('textbox', { name: /^Cerveza/ })).toHaveValue('');
});

test('el cierre es a ciegas y al guardar muestra qué falta', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  let closed = false;
  await barServer(page, { lead: true });
  await page.route(/rpc\/bar_stock_count$/, (r) => { closed = true; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ guardados: 1 }) }); });
  await page.route(/rpc\/bar_stock_status$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify([closed ? row({ cierre: 4, cierre_a: TEST_NOW.toISOString(), faltan: 2 }) : row({})]) }));
  await openInventory(page);
  await page.getByRole('radio', { name: 'Al cerrar' }).click();
  await expect(page.getByText('Contá las que quedan')).toBeVisible();
  await expect(page.getByText(/quedan 6|Debería/)).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Fernet Branca' }).fill('4');
  await page.getByRole('button', { name: 'Guardar 1 conteo' }).click();
  await expect(page.getByText('Faltan productos')).toBeVisible();
  await expect(page.getByText('faltan 2')).toBeVisible();
  await expect(page.getByText('$60.000')).toBeVisible();
});

test('la caja muestra "Quedan" y "Agotada" en los productos que se están acabando', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await barServer(page, { left: [{ id: 'p1', quedan: 2, base: 20 }, { id: 'p2', quedan: 0, base: 48 }] });
  await openCaja(page);
  await expect(page.getByRole('button', { name: /Fernet Branca.*quedan 2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cerveza.*agotada/i })).toBeVisible();
  await expect(page.getByText('Agotada')).toBeVisible();
});
