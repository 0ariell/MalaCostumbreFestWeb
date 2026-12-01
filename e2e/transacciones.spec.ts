import { expect, test } from '@playwright/test';
import { TEST_NOW, install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
import { txSummary } from './fixtures/insights';

const cors = { 'access-control-allow-origin': '*' };
const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const ago = (min: number) => new Date(TEST_NOW.getTime() - min * 60_000).toISOString();
const barra = [
  { id: 'v1', at: ago(5), who: 'Ana Gómez', detail: '2× Fernet Branca', method: 'transferencia', amount: 20000, state: 'verificada', recon: 'conciliada', note: null, payment_id: 'T-1', mp_amount: 20000, mp_fee: 0, mp_net: 20000, mp_method: 'account_money', mp_payer: 'Juan Pérez', mp_at: ago(4), extra: { barra: 'Barra 1', efectivo: 0, transferencia: 20000, saldo: 0, beneficio: 0 } },
  { id: 'v2', at: ago(25), who: 'Beto Ruiz', detail: '1× Cerveza', method: 'transferencia', amount: 5000, state: 'verificada', recon: 'error', note: 'No encontramos un pago de ese monto en Mercado Pago. Puede que la plata todavía no haya llegado o que se haya cargado mal.', payment_id: null, extra: { barra: 'Barra 2', transferencia: 5000 } },
  { id: 'v3', at: ago(3), who: 'Cora Páez', detail: '3× Trago', method: 'transferencia', amount: 18000, state: 'verificada', recon: 'sin_conciliar', note: null, payment_id: null, extra: { barra: 'Barra 1', transferencia: 18000 } },
  { id: 'v4', at: ago(8), who: 'Ana Gómez', detail: '1× Fernet Branca', method: 'efectivo', amount: 10000, state: 'verificada', recon: 'no_aplica', note: null, payment_id: null, extra: { barra: 'Barra 1', efectivo: 10000 } },
  { id: 'v5', at: ago(40), who: 'Beto Ruiz', detail: '1× Cerveza', method: 'efectivo', amount: 5000, state: 'anulada', recon: 'no_aplica', note: null, payment_id: null, extra: { barra: 'Barra 2', efectivo: 5000, motivo_anulacion: 'Me equivoqué de producto' } },
];
const totalesBarra = { total: 53000, cantidad: 4, conciliado: 20000, cantidad_conciliada: 1, sin_conciliar: 18000, cantidad_sin_conciliar: 1, error: 5000, cantidad_error: 1, manual: 0, cantidad_manual: 0, no_aplica: 10000, cantidad_no_aplica: 1, filas: 5, comision: 0 };
const entradas = [
  { id: 'o1', at: ago(120), who: 'Lucía Fernández', detail: '2× General', method: 'mp', amount: 31500, state: 'verificada', recon: 'conciliada', note: null, payment_id: 'MP-1', mp_amount: 31500, mp_fee: 1500, mp_net: 30000, mp_method: 'visa', mp_payer: 'Lucia F', mp_at: ago(120), extra: { email: 'lucia@example.com', dni: '40123456', codigo: 'MC-12345', estado_compra: 'pagada' } },
  { id: 'o2', at: ago(60), who: 'Marcos Gil', detail: '1× VIP', method: 'transferencia', amount: 100000, state: 'verificada', recon: 'error', note: 'No encontramos un pago de ese monto en Mercado Pago.', payment_id: null, extra: { email: 'marcos@example.com', dni: '35111222', codigo: 'MC-22222', estado_compra: 'pagada' } },
  { id: 'o3', at: ago(30), who: 'Sofi Rey', detail: '1× FREE PASS', method: 'gratis', amount: 0, state: 'verificada', recon: 'no_aplica', note: null, payment_id: null, extra: { email: 'sofi@example.com' } },
];
const totalesEntradas = { total: 131500, cantidad: 3, conciliado: 31500, cantidad_conciliada: 1, sin_conciliar: 0, cantidad_sin_conciliar: 0, error: 100000, cantidad_error: 1, manual: 0, cantidad_manual: 0, no_aplica: 0, cantidad_no_aplica: 1, filas: 3, comision: 1500 };

async function server(page: import('@playwright/test').Page, opts: { lastOk?: boolean } = {}) {
  const log: { fn: string; body: any }[] = [];
  const track = (fn: string, h: (b: any) => unknown) => page.route(new RegExp(`(rpc|functions/v1)/${fn}$`), (r) => { const b = JSON.parse(r.request().postData() || '{}'); log.push({ fn, body: b }); return r.fulfill(ok(h(b))); });
  await track('transactions_overview', (b) => b.p_scope === 'barra'
    ? { filas: barra.filter((r) => (!b.p_recon || r.recon === b.p_recon) && (!b.p_method || r.method === b.p_method) && (!b.p_q || (r.who + r.detail).toLowerCase().includes(String(b.p_q).toLowerCase()))), totales: totalesBarra }
    : { filas: entradas.filter((r) => !b.p_method || r.method === b.p_method), totales: totalesEntradas });
  await track('transactions_summary', (b) => txSummary(b));
  await track('recon_status', () => opts.lastOk === false
    ? { ultima: { hora: ago(12), ok: false, fuente: 'auto', traidos: 0, conciliadas: 0, errores: 0, mensaje: 'Mercado Pago no respondió.' }, ultima_ok: ago(40) }
    : { ultima: { hora: ago(4), ok: true, fuente: 'auto', traidos: 25, conciliadas: 3, errores: 1, mensaje: null }, ultima_ok: ago(4) });
  await track('recon_unmatched_payments', () => [{ id: 'T-9', hora: ago(15), monto: 9000, comision: 0, neto: 9000, pagador: 'Pablo Díaz', medio: 'account_money', tipo: 'money_transfer', detalle: null }]);
  await track('conciliar-auto', () => ({ ok: true, fetched: 25, matched: 2, errors: 1 }));
  await track('recon_link', () => null);
  await track('recon_accept', () => null);
  await track('recon_ignore_payment', () => null);
  return log;
}

for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`transacciones de barra: verificadas, conciliación y errores (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    const log = await server(page);
    await page.setViewportSize(size);
    await page.goto('/panel/transacciones');
    await expect(page.getByRole('heading', { name: 'Transacciones' })).toBeVisible();
    await expect(page.getByText(/Última conciliación hace 4 min: 3 conciliadas, 1 con error/)).toBeVisible();
    // Antes de la noche de la fiesta abre en Entradas; durante la fiesta, en Barra.
    await expect(page.getByRole('tab', { name: 'Entradas' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Barra' }).click();
    await expect(page.getByRole('tab', { name: 'Barra' })).toHaveAttribute('aria-selected', 'true');
    // Resumen: plata, curva, desgloses y lo que hay que revisar.
    await expect(page.getByText('Neto estimado')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lo más vendido' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Por barman' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Para revisar' })).toBeVisible();
    await expect(page.getByRole('group', { name: /Ventas de barra por día/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    // Cada fila muestra "Verificada" aparte de la conciliación.
    await expect(page.getByText('Conciliada', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Sin conciliar', { exact: true }).first()).toBeVisible();
    await expect(page.locator('li').getByText('Error en conciliación', { exact: true }).first()).toBeVisible();
    await expect(page.locator('li').getByText('No aplica', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Anulada', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Pagos en Mercado Pago sin transacción · 1 · $9.000')).toBeVisible();
    await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/transacciones-barra-${size.width}.png` : `test-results/transacciones-barra-${size.width}.png`, fullPage: true });
    expect(log.some((l) => l.fn === 'transactions_overview' && l.body.p_scope === 'barra')).toBe(true);
  });
}

test('un error de conciliación se abre, explica y se resuelve a mano', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await server(page);
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Barra' }).click();
  await page.getByRole('button', { name: /Beto Ruiz.*1× Cerveza.*\$5\.000/ }).first().click();
  await expect(page.getByText('No encontramos un pago de ese monto en Mercado Pago.')).toBeVisible();
  await expect(page.getByText('Mercado Pago no tiene un pago para esta transacción.')).toBeVisible();
  await page.getByRole('button', { name: 'Conciliar con un pago de Mercado Pago' }).click();
  await expect(page.getByRole('heading', { name: 'Conciliar con un pago de Mercado Pago' })).toBeVisible();
  await page.getByRole('dialog').getByText('Pablo Díaz').click();
  // El monto no coincide ($9.000 contra $5.000): pide una nota.
  await expect(page.getByRole('button', { name: 'Conciliar', exact: true })).toBeDisabled();
  await page.getByLabel(/Nota/).fill('Pagó de más y le dimos vuelto');
  await page.getByRole('button', { name: 'Conciliar', exact: true }).click();
  await expect.poll(() => log.find((l) => l.fn === 'recon_link')?.body).toMatchObject({ p_kind: 'barra', p_ref: 'v2', p_payment: 'T-9' });
});

test('dar por buena sin pago y descartar un pago suelto piden nota', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await server(page);
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Barra' }).click();
  await page.getByRole('button', { name: /Cora Páez/ }).click();
  await page.getByRole('button', { name: 'Dar por buena sin pago' }).click();
  await expect(page.getByRole('button', { name: 'Dar por buena', exact: true })).toBeDisabled();
  await page.getByLabel('Nota').fill('Entró a otra cuenta');
  await page.getByRole('button', { name: 'Dar por buena', exact: true }).click();
  await expect.poll(() => log.find((l) => l.fn === 'recon_accept')?.body).toMatchObject({ p_kind: 'barra', p_ref: 'v3', p_note: 'Entró a otra cuenta' });
  await page.getByRole('button', { name: 'No es de la fiesta' }).click();
  await page.getByLabel('Nota').fill('Me lo mandó un amigo');
  await page.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect.poll(() => log.find((l) => l.fn === 'recon_ignore_payment')?.body).toMatchObject({ p_payment: 'T-9' });
});

test('entradas: compra de Mercado Pago conciliada con su comisión y transferencia con error', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await server(page);
  await page.goto('/panel/transacciones');
  await expect(page.getByText('Lucía Fernández')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Por tipo de entrada' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Por pública' })).toBeVisible();
  await page.getByRole('button', { name: /Lucía Fernández/ }).click();
  await expect(page.getByRole('heading', { name: 'Pago en Mercado Pago' })).toBeVisible();
  await expect(page.getByText('MP-1', { exact: true })).toBeVisible();
  await expect(page.getByText('$1.500', { exact: true })).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/transacciones-entradas.png` : 'test-results/transacciones-entradas.png', fullPage: true });
});

test('"Conciliar ahora" pide la conciliación y avisa el resultado; si falla, el aviso lo dice', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await server(page, { lastOk: false });
  await page.goto('/panel/transacciones');
  await expect(page.getByText(/falló: Mercado Pago no respondió/)).toBeVisible();
  await page.getByRole('button', { name: 'Conciliar ahora' }).click();
  await expect(page.getByText('Listo: 25 pagos revisados, 2 conciliadas, 1 con error.')).toBeVisible();
  expect(log.find((l) => l.fn === 'conciliar-auto')?.body).toMatchObject({ source: 'manual' });
});

test('buscar y filtrar por conciliación llama al servidor con los filtros', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await server(page);
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Barra' }).click();
  await page.getByRole('radiogroup', { name: 'Conciliación' }).getByRole('radio', { name: /Con error/ }).click();
  await expect.poll(() => log.filter((l) => l.fn === 'transactions_overview').some((l) => l.body.p_recon === 'error')).toBe(true);
  await page.getByRole('searchbox', { name: 'Buscar', exact: true }).fill('cerveza');
  await expect.poll(() => log.filter((l) => l.fn === 'transactions_overview').some((l) => l.body.p_q === 'cerveza')).toBe(true);
});

const shotT = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;

test('Todo: entradas y barra juntas, con el detalle de cada sección', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await server(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Todo' }).click();
  await expect(page.getByText('Cobrado en total')).toBeVisible();
  const list = page.getByRole('region', { name: 'Entradas y barra' }).last();
  await expect(page.getByText('Lucía Fernández')).toBeVisible();
  await expect(page.getByText('Cora Páez')).toBeVisible();
  await expect(page.getByText('Barra', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: shotT('transacciones-todo-1280'), fullPage: true });
  void list;
});

test('Transferencias: las de entradas y las de barra, con el total para el banco', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await server(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/transacciones');
  await page.getByRole('tab', { name: 'Transferencias' }).click();
  // Entradas: Marcos 100.000 · Barra: Ana 20.000 + Beto 5.000 + Cora 18.000 = 43.000.
  await expect(page.getByText('$143.000').first()).toBeVisible();
  await expect(page.getByText('$43.000').first()).toBeVisible();
  await expect(page.getByText('Marcos Gil')).toBeVisible();
  await expect(page.getByText('Lucía Fernández')).toHaveCount(0);
  expect(log.filter((l) => l.fn === 'transactions_overview').slice(-2).map((l) => [l.body.p_scope, l.body.p_method])).toEqual(expect.arrayContaining([['entradas', 'transferencia'], ['barra', 'transferencia']]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: shotT('transacciones-transferencias-390'), fullPage: true });
});
