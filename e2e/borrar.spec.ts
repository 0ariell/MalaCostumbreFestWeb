import { expect, test, type Page } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES, EVENT_ID } from './fixtures/catalog';

/** Borrar como acción del negocio (DESIGN.md "CRUD + archivar"): solo sin ventas, escribiendo el nombre en lo importante. */
const cors = { 'access-control-allow-origin': '*' };
const ok = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const shot = (page: Page, name: string) => process.env.OUT ? page.screenshot({ path: `${process.env.OUT}/${name}.png` }) : Promise.resolve();
const dayFromNow = (d: number) => new Date(Math.floor(Date.now() / 864e5) * 864e5 + d * 864e5 + 2 * 3600e3).toISOString();
const E28 = 'e7777777-0000-0000-0000-000000000028';
const E05 = 'e7777777-0000-0000-0000-000000000005';
const base = { venue: 'Sucht', cover: null, capacity: 400, roles: ['owner'], web: true, revenue: 0, inside: 0 };
const MINE = [
  { ...base, id: EVENT_ID, name: 'Mala Costumbre', starts_at: dayFromNow(1), status: 'en_venta', sold: 312, quota: 400, revenue: 1250000, deletable: false, delete_block: 'Tiene 35 entradas emitidas: no se puede borrar. Cerrá la venta u ocultala de la web.' },
  { ...base, id: E28, name: 'Fiesta con ventas', starts_at: dayFromNow(8), status: 'en_venta', sold: 35, quota: 400, deletable: false, delete_block: 'Tiene 35 entradas emitidas: no se puede borrar. Cerrá la venta u ocultala de la web.' },
  { ...base, id: E05, name: 'Fecha de prueba vacía', starts_at: dayFromNow(15), status: 'borrador', sold: 0, quota: 400, deletable: true, delete_block: null },
];

/** Responde las funciones de borrar y anota qué se pidió. */
async function rpcs(page: Page, names: string[]) {
  const calls: { fn: string; body: any }[] = [];
  for (const fn of names) {
    await page.route(new RegExp(`rest/v1/rpc/${fn}$`), (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
      calls.push({ fn, body: r.request().postDataJSON() });
      return r.fulfill(ok(fn === 'owner_delete_event' ? { entradas: 2 } : null));
    });
  }
  return calls;
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`${size.width}px`, () => {
    test.use({ viewport: size });

    test('borrar una fecha: hay que escribir el nombre; con ventas queda deshabilitado con el motivo', async ({ page, context }) => {
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 0 });
      await page.route(/rest\/v1\/rpc\/my_events/, (r) => r.fulfill(ok(MINE)));
      const calls = await rpcs(page, ['owner_delete_event']);
      await page.goto('/panel/fechas');

      // Con ventas: "Borrar la fecha" está, pero apagado y dice por qué.
      await page.getByRole('button', { name: 'Opciones de Fiesta con ventas' }).click();
      const blocked = page.getByRole('menuitem', { name: /Borrar la fecha/ });
      await expect(blocked).toHaveAttribute('aria-disabled', 'true');
      await expect(blocked).toContainText('Tiene 35 entradas emitidas');
      await blocked.scrollIntoViewIfNeeded();
      await shot(page, `fecha-menu-con-ventas-${size.width}`);
      await blocked.click({ force: true });
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.keyboard.press('Escape');

      // Sin ventas: se abre la ventana y el botón espera el nombre bien escrito.
      await page.getByRole('button', { name: 'Opciones de Fecha de prueba vacía' }).click();
      const del = page.getByRole('menuitem', { name: /Borrar la fecha/ });
      await del.scrollIntoViewIfNeeded();
      await shot(page, `fecha-menu-borrable-${size.width}`);
      await del.click();
      const dialog = page.getByRole('dialog', { name: '¿Borrar la fecha?' });
      await expect(dialog).toBeVisible();
      const go = dialog.getByRole('button', { name: 'Borrar para siempre' });
      await expect(go).toBeDisabled();
      await dialog.getByRole('textbox').fill('Fecha de prueba');
      await expect(go).toBeDisabled();
      await dialog.getByRole('textbox').fill('  fecha de PRUEBA   vacía ');
      await expect(go).toBeEnabled();
      await shot(page, `fecha-ventana-borrar-${size.width}`);
      await go.click();
      await expect.poll(() => calls[0]?.body).toEqual({ p_event: E05, p_confirm_name: 'Fecha de prueba vacía' });
      await expect(page.getByRole('button', { name: 'Opciones de Fecha de prueba vacía' })).toHaveCount(0);
      expect(page.url()).toContain('/panel/fechas');
    });

    test('borrar una entrada sin ventas (y archivar ya no se ve rojo)', async ({ page, context }) => {
      const extra = { id: 't-borr', event_id: EVENT_ID, name: 'Prueba borrable', kind: 'general', description: '', people_per_unit: 1, bar_credit: 0, max_per_order: 4, sort_order: 10, active: true, sellable: true, updated_at: new Date().toISOString(),
        batches: [{ id: 't-borr-b0', ticket_type_id: 't-borr', name: 'Tanda 1', sort_order: 1, price: 5000, service_fee: 0, quota: 50, sold: 0, reserved: 0, free: false, bar_credit: null, entry_until: null, max_per_dni: null, updated_at: new Date().toISOString() }] };
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page, [...TYPES, extra] as typeof TYPES);
      const calls = await rpcs(page, ['owner_delete_ticket_type']);
      await page.goto('/panel/entradas');

      // Con ventas: "Borrar entrada" apagado, sugiere archivar; "Archivar" es neutro.
      await page.getByRole('region', { name: 'Entrada', exact: true }).getByRole('button', { name: 'Opciones de Entrada' }).click();
      const sold = page.getByRole('menuitem', { name: /Borrar entrada/ });
      await expect(sold).toHaveAttribute('aria-disabled', 'true');
      await expect(sold).toContainText('archivala');
      await expect(page.getByRole('menuitem', { name: /^Archivar/ })).not.toHaveAttribute('data-danger', /.*/);
      await sold.scrollIntoViewIfNeeded();
      await shot(page, `entrada-menu-con-ventas-${size.width}`);
      await page.keyboard.press('Escape');

      await page.getByRole('region', { name: 'Prueba borrable' }).getByRole('button', { name: 'Opciones de Prueba borrable' }).click();
      await page.getByRole('menuitem', { name: /Borrar entrada/ }).click();
      const dialog = page.getByRole('dialog', { name: '¿Borrar la entrada?' });
      await expect(dialog).toContainText('Se borra con su tanda');
      await dialog.getByRole('textbox').fill('prueba borrable');
      await shot(page, `entrada-ventana-borrar-${size.width}`);
      await dialog.getByRole('button', { name: 'Borrar para siempre' }).click();
      await expect.poll(() => calls[0]?.body).toEqual({ p_type: 't-borr', p_confirm_name: 'Prueba borrable' });
    });

    test('borrar un producto de la carta que nunca se vendió', async ({ page, context }) => {
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
      await page.route(/rest\/v1\/bar_products/, (r) => r.fulfill(ok([{ id: 'p1', event_id: EVENT_ID, name: 'Fernet Branca', category: 'botellas', price: 30000, active: true, track_stock: false, stock_units: 1, updated_at: new Date().toISOString() }])));
      await page.route(/rest\/v1\/bar_product_costs/, (r) => r.fulfill(ok([])));
      const calls = await rpcs(page, ['owner_delete_bar_product']);
      await page.goto('/panel/barra');
      await page.getByRole('button', { name: 'Borrar Fernet Branca' }).click();
      const dialog = page.getByRole('dialog', { name: '¿Borrar el producto?' });
      await expect(dialog).toContainText('Fernet Branca');
      // Producto: alcanza el botón, sin escribir el nombre.
      await expect(dialog.getByRole('textbox')).toHaveCount(0);
      await shot(page, `producto-ventana-borrar-${size.width}`);
      await dialog.getByRole('button', { name: 'Borrar para siempre' }).click();
      await expect.poll(() => calls[0]?.body).toEqual({ p_product: 'p1' });
    });
  });
}
