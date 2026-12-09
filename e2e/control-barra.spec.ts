import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
import { EVENT_ID } from './fixtures/ids';

const cors = { 'access-control-allow-origin': '*' };
const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const caja = (o: Record<string, unknown>) => ({ user_id: 'u', abierta_a: ago(240), cerrada_a: null, cerrada: false, por_encargado: false, cerrada_por: null, nota_cierre: null, nota_revision: null, ventas: 40, total: 400000, efectivo: 200000, transferencia: 180000, saldo: 20000, anuladas: 0, anuladas_total: 0, anuladas_con_pedido: 0, retiros: 0, contado: null, diferencia: null, fondo: 20000, ...o });

const control = {
  cajas: [
    caja({ id: 'c1', nombre: 'Ana Gómez', barra: 'Barra 1', cerrada: true, cerrada_a: ago(30), esperado: 215000, contado: 209000, diferencia: -6000, nota_cierre: 'Faltó vuelto de un VIP', anuladas: 5, anuladas_total: 52000, anuladas_con_pedido: 2 }),
    caja({ id: 'c2', nombre: 'Beto Ruiz', barra: 'Barra 2', ventas: 52, total: 520000, esperado: 175000, retiros: 60000 }),
    caja({ id: 'c3', nombre: 'Cora Páez', barra: 'Barra 3', cerrada: true, cerrada_a: ago(20), esperado: 180000, contado: 180000, diferencia: 0 }),
  ],
  pedidos: [
    { id: 'q1', estado: 'pendiente', motivo: 'Cobré dos veces el mismo trago', pedido_a: ago(14), resuelto_a: null, nota: null, quien: 'Beto Ruiz', resolvio: null, barra: 'Barra 2', total: 20000, venta_a: ago(40), productos: [{ nombre: 'Fernet Branca', cantidad: 2 }] },
    { id: 'q2', estado: 'aprobada', motivo: 'Cliente se arrepintió', pedido_a: ago(120), resuelto_a: ago(110), nota: null, quien: 'Ana Gómez', resolvio: 'Dueña', barra: 'Barra 1', total: 12000, venta_a: ago(150), productos: [{ nombre: 'Cerveza', cantidad: 2 }] },
  ],
  anulaciones: [
    { shift_id: 'c1', hora: ago(150), motivo: 'Cliente se arrepintió', total: 12000, con_pedido: true },
    { shift_id: 'c1', hora: ago(100), motivo: 'Me equivoqué de producto', total: 8000, con_pedido: false },
  ],
  retiros: [{ shift_id: 'c2', monto: 60000, hora: ago(50), por: 'Encargada', nota: null }],
  inventario: [
    { id: 'p1', nombre: 'Fernet Branca', categoria: 'botellas', precio: 30000, unidades: 1, apertura: 12, apertura_a: ago(300), cierre: 4, cierre_a: ago(10), reposiciones: 2, mermas: 1, vendidas: 6, deberia: 7, faltan: 3 },
    { id: 'p2', nombre: 'Cerveza', categoria: 'cervezas', precio: 5000, unidades: 2, apertura: 40, apertura_a: ago(300), cierre: null, cierre_a: null, reposiciones: 0, mermas: 0, vendidas: 20, deberia: 20, faltan: null },
    { id: 'p3', nombre: 'Gin Bombay', categoria: 'botellas', precio: 60000, unidades: 1, apertura: 10, apertura_a: ago(300), cierre: null, cierre_a: null, reposiciones: 0, mermas: 0, vendidas: 9, deberia: 1, faltan: null },
  ],
};

test('panel: control de barra con alertas, pedidos y cajas', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  let review: Record<string, unknown> | null = null;
  await page.route(/rpc\/bar_control/, (r) => r.fulfill(ok(control)));
  await page.route(/rpc\/bar_shift_review/, (r) => { review = JSON.parse(r.request().postData() || '{}'); return r.fulfill(ok(null)); });
  await page.route(/rpc\/bar_void_decide/, (r) => r.fulfill(ok({ estado: 'aprobada' })));

  for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto('/panel/control-barra');
    await expect(page.getByRole('heading', { name: 'Control de barra' })).toBeVisible();
    await expect(page.getByText('Para revisar · ')).toBeVisible();
    await expect(page.getByText('Ana Gómez: faltan $6.000')).toBeVisible();
    await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/control-barra-${size.width}.png` : `test-results/control-barra-${size.width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/control-barra');
  // Una caja se abre y muestra anulaciones con motivo.
  await expect(page.getByText('Faltan 3 de Fernet Branca')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Faltan 3 · $90.000' })).toBeVisible();
  await expect(page.getByText('Inventario · faltan $90.000')).toBeVisible();
  // Lo que se está acabando durante la noche, arriba y marcado en la tabla.
  await expect(page.getByRole('status').filter({ hasText: 'Se están acabando:' })).toContainText('Gin Bombay (quedan 1)');
  await expect(page.getByRole('cell', { name: 'Quedan 1' })).toBeVisible();
  await page.getByRole('button', { name: /Ana Gómez · Barra 1/ }).click();
  await expect(page.getByText('“Cliente se arrepintió”').first()).toBeVisible();
  await expect(page.getByText('Fuera de tiempo, aprobada')).toBeVisible();
  await page.getByLabel('Tu nota sobre esta caja').fill('Hablé con ella: faltó vuelto');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect.poll(() => review).toMatchObject({ p_shift: 'c1', p_note: 'Hablé con ella: faltó vuelto' });
  // Pedidos: el dueño aprueba desde acá.
  await page.getByRole('button', { name: 'Aprobar y deshacer la venta' }).click();
  await expect(page.getByText('Aprobado: la venta se deshizo.')).toBeVisible();
});

test('panel: sin cajas abiertas se explica qué falta', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.route(/rpc\/bar_control/, (r) => r.fulfill(ok({ cajas: [], pedidos: [], anulaciones: [], retiros: [], inventario: [] })));
  await page.goto('/panel/control-barra');
  await expect(page.getByText('Todavía no se abrió ninguna caja')).toBeVisible();
  await expect(page.getByText('Sin alertas por ahora.')).toBeVisible();
  await expect(page.getByText('No hay productos que se cuenten')).toBeVisible();
});

test('panel: si el servidor no responde, se muestra el error con reintento', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.route(/rpc\/bar_control/, (r) => r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: JSON.stringify({ message: 'Falló' }) }));
  await page.goto('/panel/control-barra');
  await expect(page.getByText('No pudimos cargar el control de barra.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const margin = {
  cobrado: 860000, costo: 410000, unidades: 14,
  productos: [
    { id: 'p1', nombre: 'Fernet Branca', vendidas: 6, cobrado: 180000, costo: 90000, costo_unidad: 15000 },
    { id: 'p3', nombre: 'Nuvo', vendidas: 2, cobrado: 600000, costo: 280000, costo_unidad: 140000 },
    { id: 'p2', nombre: 'Cerveza', vendidas: 6, cobrado: 80000, costo: 40000, costo_unidad: 6667 },
  ],
  por_caja: [{ caja: 'c1', barra: 'Barra 1', barman: 'Ana Gómez', cobrado: 500000, costo: 240000 }, { caja: 'c2', barra: 'Barra 2', barman: 'Beto Ruiz', cobrado: 360000, costo: 170000 }],
  sin_costo: ['Speed'],
};

test('panel: bebidas cerradas con lo cobrado, lo que nos salió y la ganancia', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.route(/rpc\/bar_control/, (r) => r.fulfill(ok(control)));
  await page.route(/rpc\/bar_margin/, (r) => r.fulfill(ok(margin)));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/control-barra');
  const sec = page.getByRole('region', { name: 'Bebidas cerradas: cuánto ganamos' });
  await expect(sec.getByText('+$450.000')).toBeVisible();
  await expect(sec.getByText('52% de lo cobrado')).toBeVisible();
  await expect(sec.getByRole('cell', { name: /Nuvo/ })).toBeVisible();
  await expect(sec.getByText('Beto Ruiz')).toBeVisible();
  await expect(sec.getByText('Speed')).toBeVisible();
  await sec.scrollIntoViewIfNeeded();
  await sec.screenshot({ path: shot('control-barra-ganancia-1280') });
  await page.setViewportSize({ width: 390, height: 844 });
  await sec.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await sec.screenshot({ path: shot('control-barra-ganancia-390') });
});

test('panel: en la carta se carga cuánto nos sale cada bebida', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const saved: any[] = [];
  await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill(ok([{ id: 'p1', event_id: EVENT_ID, name: 'Fernet Branca', category: 'botellas', price: 30000, active: true, track_stock: true, stock_units: 1, updated_at: new Date().toISOString() }])));
  await page.route(/rest\/v1\/bar_product_costs/, (r) => r.fulfill(ok([])));
  await page.route(/rpc\/set_bar_product_cost/, (r) => { saved.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/barra');
  const input = page.getByLabel(/^Cuánto nos sale /).first();
  await input.fill('15000');
  await input.press('Enter');
  await expect.poll(() => saved[0]?.p_cost).toBe(15000);
});
