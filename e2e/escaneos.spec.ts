import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
import { scanSummary } from './fixtures/insights';

const cors = { 'access-control-allow-origin': '*' };
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const filas = [
  { id: 5, hora: ago(1), lugar: 'puerta', accion: 'ingreso', ok: false, motivo: 'usada', entrada: 't-ana', nombre: 'Ana Gómez', dni: '40111222', tipo: 'ENTRADA GENERAL', vip: false, saldo: 5000, puesto: 'Puerta 1', equipo: 'cel-1', quien: 'Rami Puerta', fijo: true },
  { id: 4, hora: ago(3), lugar: 'barra', accion: 'consulta', ok: true, entrada: 't-ana', nombre: 'Ana Gómez', dni: '40111222', tipo: 'ENTRADA GENERAL', saldo: 5000, quien: 'Beto Barra' },
  { id: 3, hora: ago(6), lugar: 'puerta', accion: 'ingreso', ok: false, motivo: 'firma_invalida', nombre: null, qr: 'MC1.abcd1234', puesto: 'Puerta 2', quien: 'Rami Puerta' },
  { id: 2, hora: ago(9), subido: ago(2), lugar: 'puerta', accion: 'sin_senal', ok: true, entrada: 't-luis', nombre: 'Luis VIP', tipo: 'Voucher VIP', vip: true, puesto: 'Puerta 1', quien: 'Rami Puerta' },
  { id: 1, hora: ago(10), lugar: 'puerta', accion: 'ingreso', ok: true, entrada: 't-ana', nombre: 'Ana Gómez', tipo: 'ENTRADA GENERAL', saldo: 5000, puesto: 'Puerta 1', quien: 'Rami Puerta' },
];
const totales = { total: 5, validos: 3, invalidos: 2, puerta: 4, barra: 1, sin_senal: 1, manual: 0, filas: 5, motivos: { usada: 1, firma_invalida: 1 } };

async function server(page: import('@playwright/test').Page) {
  const log: any[] = [];
  await page.route(/rpc\/qr_scans_overview$/, (r) => {
    const b = JSON.parse(r.request().postData() || '{}'); log.push(b);
    const rows = filas.filter((f) => (!b.p_place || f.lugar === b.p_place) && (!b.p_ticket || f.entrada === b.p_ticket) && (!b.p_result || (b.p_result === 'validos') === f.ok));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ filas: rows, totales: { ...totales, filas: rows.length } }) });
  });
  await page.route(/rpc\/qr_scans_summary$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(scanSummary(JSON.parse(r.request().postData() || '{}'))) }));
  return log;
}

for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`escaneos de QR: válidos, rechazados y por qué (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0, realClock: true }); await realCatalog(page);
    await server(page);
    await page.setViewportSize(size);
    await page.goto('/panel/escaneos');
    await expect(page.getByRole('heading', { name: 'Escaneos de QR' })).toBeVisible();
    await expect(page.getByText('Ya había entrado').first()).toBeVisible();
    await expect(page.getByText('QR trucho').first()).toBeVisible();
    await expect(page.getByText('QR desconocido')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Adentro ahora' })).toBeVisible();
    await expect(page.getByText('QR escaneados')).toBeVisible();
    await expect(page.getByText('de 1.240 entradas vendidas')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Por qué se rechazaron' })).toBeVisible();
    await expect(page.getByRole('group', { name: /Ingresos y rechazos en la puerta/ })).toBeVisible();
    await expect(page.getByText(/sin señal/).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/escaneos-${size.width}.png` : `test-results/escaneos-${size.width}.png`, fullPage: true });
  });
}

test('abrir un escaneo muestra todo y lleva al historial de esa entrada', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0, realClock: true }); await realCatalog(page);
  const log = await server(page);
  await page.goto('/panel/escaneos');
  await page.getByRole('button', { name: /Ana Gómez.*Ya había entrado/ }).click();
  await expect(page.getByText('40111222')).toBeVisible();
  await expect(page.getByText('$5.000').first()).toBeVisible();
  await expect(page.getByText('El de la entrada (fijo)')).toBeVisible();
  await page.getByRole('button', { name: 'Ver todos los escaneos de esta entrada' }).click();
  await expect(page.getByText(/Historial de la entrada de/)).toBeVisible();
  await expect.poll(() => log.some((b) => b.p_ticket === 't-ana' && b.p_from === null)).toBe(true);
  await expect(page.getByRole('button', { name: /Luis VIP/ })).toHaveCount(0);
});

test('filtrar por lugar y resultado pide al servidor con los filtros', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0, realClock: true }); await realCatalog(page);
  const log = await server(page);
  await page.goto('/panel/escaneos');
  await page.getByRole('tab', { name: 'Barra' }).click();
  await expect.poll(() => log.some((b) => b.p_place === 'barra')).toBe(true);
  await expect(page.getByText('Saldo promedio')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Resultado' }).getByRole('radio', { name: /Rechazados/ }).click();
  await expect.poll(() => log.some((b) => b.p_place === 'barra' && b.p_result === 'invalidos')).toBe(true);
  await expect(page.getByText('No hay escaneos con esos filtros')).toBeVisible();
});

test('el gráfico se recorre con el teclado y muestra el detalle; se ve bien en modo claro', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0, realClock: true }); await realCatalog(page);
  await server(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/escaneos');
  const chart = page.getByRole('group', { name: /Ingresos y rechazos en la puerta/ });
  await chart.focus();
  await page.keyboard.press('End');
  await expect(chart.getByRole('status')).toContainText('Entraron');
  await expect(chart.getByRole('status')).toContainText('Rechazados');
  await page.getByRole('button', { name: 'Modo claro' }).click();
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/escaneos-claro.png` : 'test-results/escaneos-claro.png', fullPage: true });
});

test('sin datos y con error: dice qué pasa y deja reintentar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0, realClock: true }); await realCatalog(page);
  let fail = true;
  await page.route(/rpc\/qr_scans_overview$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ filas: [], totales: { total: 0, validos: 0, invalidos: 0, filas: 0, motivos: {} } }) }));
  await page.route(/rpc\/qr_scans_summary$/, (r) => fail
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: JSON.stringify({ message: 'Se cortó la conexión con la base.' }) })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ vendidas: 0, adentro: 0, serie: [], por_tipo: [], por_puesto: [], por_quien: [], motivos: {}, barra: {} }) }));
  await page.goto('/panel/escaneos');
  await expect(page.getByText('No pudimos cargar el resumen.')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: /Reintentar|Probar de nuevo/ }).click();
  await expect(page.getByText('Todavía no entró nadie en este período.')).toBeVisible();
  await expect(page.getByText('No hay escaneos con esos filtros')).toBeVisible();
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/escaneos-vacio.png` : 'test-results/escaneos-vacio.png', fullPage: true });
});
