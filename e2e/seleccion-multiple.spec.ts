import { expect, test, type Page } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const EVENT = 'd7138412-78d0-4091-831a-7864c674dc00';
const shot = (n: string) => process.env.OUT ? `${process.env.OUT}/${n}.png` : `test-results/${n}.png`;

/** Guarda los cambios que el panel le manda a la base (PATCH/DELETE) y responde como PostgREST. */
async function writes(page: Page, table: string, rows: unknown[]) {
  const log: { method: string; query: string; body: any }[] = [];
  await page.route(new RegExp(`rest/v1/${table}(\\?|$)`), (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(rows) });
    log.push({ method: req.method(), query: decodeURIComponent(new URL(req.url()).search), body: req.postDataJSON?.() ?? null });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(rows) });
  });
  return log;
}

for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test(`entradas: elegir varias y ocultarlas de una (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    const log = await writes(page, 'ticket_types', TYPES.map(({ batches, ...t }) => t));
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    await expect(page.getByRole('heading', { name: 'Precios y entradas' })).toBeVisible();
    await page.getByRole('button', { name: 'Más opciones de entradas' }).click();
    await page.getByRole('menuitem', { name: /Seleccionar varias/ }).click();
    await page.getByRole('checkbox', { name: 'Seleccionar Entrada' }).check();
    await page.getByRole('checkbox', { name: 'Seleccionar Voucher VIP' }).check();
    const bar = page.getByRole('region', { name: /Acciones para 2 entradas/ });
    await expect(bar).toBeVisible();
    await page.screenshot({ path: shot(`seleccion-entradas-${size.width}`) });
    await bar.getByRole('button', { name: 'Ocultar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ocultar' }).click();
    await expect.poll(() => log.find((l) => l.method === 'PATCH')).toMatchObject({ body: { active: false } });
    const q = log.find((l) => l.method === 'PATCH')!.query;
    expect(q).toContain('id=in.(t-ent,t-vou)');
    await expect(page.getByText('Listo: 2 entradas ocultas en la web.')).toBeVisible();
    await expect(bar).toBeHidden();
  });
}

test('entradas: seleccionar todas y archivar pide confirmar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await writes(page, 'ticket_types', TYPES.map(({ batches, ...t }) => t));
  await page.goto('/panel/entradas');
  await page.getByRole('button', { name: 'Más opciones de entradas' }).click();
  await page.getByRole('menuitem', { name: /Seleccionar varias/ }).click();
  await page.getByRole('checkbox', { name: /Seleccionar todas: entradas/ }).check();
  await expect(page.getByText(`${TYPES.length} de ${TYPES.length} elegidas`)).toBeVisible();
  // En el celular, Archivar está en el menú "⋯" de la barra (para que entre en una fila).
  await page.getByRole('region', { name: /Acciones para/ }).getByRole('button', { name: 'Más acciones para las elegidas' }).click();
  await page.getByRole('menuitem', { name: 'Archivar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  expect(log.filter((l) => l.method === 'PATCH')).toHaveLength(0);
  await page.getByRole('region', { name: /Acciones para/ }).getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('region', { name: /Acciones para/ })).toBeHidden();
});

test('carta de barra: varios productos sin stock de una', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const now = new Date().toISOString();
  const log = await writes(page, 'bar_products', [
    { id: 'p1', event_id: EVENT, name: 'Fernet Branca', category: 'tragos', price: 10000, active: true, updated_at: now },
    { id: 'p2', event_id: EVENT, name: 'Cerveza', category: 'cervezas', price: 5000, active: true, updated_at: now },
    { id: 'p3', event_id: EVENT, name: 'Agua', category: 'sin_alcohol', price: 3000, active: true, updated_at: now },
  ]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/barra');
  await page.getByRole('checkbox', { name: 'Seleccionar Fernet Branca' }).check();
  await page.getByRole('checkbox', { name: 'Seleccionar Cerveza' }).check();
  await page.getByRole('region', { name: /Acciones para 2 productos/ }).getByRole('button', { name: 'Sin stock' }).click();
  await expect.poll(() => log.find((l) => l.method === 'PATCH')).toMatchObject({ body: { active: false } });
  expect(log.find((l) => l.method === 'PATCH')!.query).toContain('id=in.(p1,p2)');
});

test('bloqueados: desbloquear a varios de una', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await writes(page, 'blacklist', [
    { event_id: EVENT, dni: '30111222', name: 'Juan Pérez', reason: 'Pelea', at: new Date().toISOString(), by: null },
    { event_id: EVENT, dni: '30111333', name: 'Ana Gómez', reason: 'Reventa', at: new Date().toISOString(), by: null },
  ]);
  await page.goto('/panel/blacklist');
  await page.getByRole('checkbox', { name: 'Seleccionar a todos los bloqueados' }).check();
  await page.getByRole('region', { name: /Acciones para 2 personas/ }).getByRole('button', { name: 'Desbloquear' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Desbloquear' }).click();
  await expect.poll(() => log.find((l) => l.method === 'DELETE')?.query).toContain('dni=in.(30111222,30111333)');
});
