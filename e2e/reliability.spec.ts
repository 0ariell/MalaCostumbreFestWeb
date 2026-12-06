import { test, expect, type Page } from '@playwright/test';
import { install, login, USERS } from './mock';
import { realCatalog, TYPES, EVENT_ROW } from './fixtures/catalog';

const json = (value: unknown, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(value) });
const capture = async (page: Page, name: string) => {
  if (process.env.REVIEW_CAPTURE) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `.impeccable/review/audit-after/${name}.png`, fullPage: !/^(entradas|vip)/.test(name) });
  }
};

test('los capítulos se eligen por nombre con toque y teclado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Capítulos' });
  await nav.getByRole('button', { name: 'Entradas', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Agregar Entrada', exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: /^Entradas,/ }).getByText('Incluye $10.000 para la barra').filter({ visible: true })).toBeVisible();
  await expect.poll(() => page.locator('.story-track').evaluate((el) => Math.abs(el.scrollLeft - el.clientWidth))).toBeLessThan(2);
  await capture(page, 'entradas-mobile');
  await nav.getByRole('button', { name: 'VIP', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(nav.getByRole('button', { name: 'VIP', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('button', { name: 'Reservar LA MALA' })).toBeVisible();
  await capture(page, 'vip-mobile');
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await nav.getByRole('button').evaluateAll((buttons) => buttons.every((b) => b.getBoundingClientRect().right <= 320))).toBe(true);
  await capture(page, 'vip-320');
});

test('la portada muestra el precio final y las reglas de ingreso', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.route(/rest\/v1\/(events|rpc\/ticket_catalog)/, (r) => {
    const types = structuredClone(TYPES);
    Object.assign(types[0]!.batches[1]!, { service_fee: 1500, entry_until: '02:30', max_per_dni: 1 });
    return r.fulfill(json([{ ...EVENT_ROW, ticket_types: types }]));
  });
  await page.goto('/');
  const card = page.locator('.plate').filter({ hasText: 'Con consumición' }).filter({ visible: true });
  await expect(card).toContainText('$11.500');
  await expect(card).toContainText('Incluye $1.500 de cargo de servicio');
  await expect(card).toContainText('Entrás hasta las 02:30');
  await expect(card).toContainText('Una por persona');
  await card.getByRole('button', { name: 'Agregar Entrada', exact: true }).click();
  await expect(page.getByText('$11.500', { exact: true }).filter({ visible: true })).toHaveCount(2);
  await capture(page, 'precio-desktop');
});

test('una tanda programada no aparece como agotada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.route(/rest\/v1\/(events|rpc\/ticket_catalog)/, (r) => {
    const types = structuredClone(TYPES);
    types[0]!.batches.forEach((b) => Object.assign(b, { sold: 0, opens_at: '2099-11-20T23:00:00Z' }));
    return r.fulfill(json([{ ...EVENT_ROW, ticket_types: types }]));
  });
  await page.goto('/#entradas');
  await expect(page.getByText('Entrada: próximamente').filter({ visible: true })).toBeVisible();
  await expect(page.getByText('Entrada: agotado')).toHaveCount(0);
});

/** Transferencias por confirmar: el panel las pide a la base con `sales_page` (estado pendientes). */
async function pendingTransfers(page: import('@playwright/test').Page, rows: Record<string, unknown>[]) {
  await page.route(/rpc\/sales_page$/, (r) => {
    const body = r.request().postDataJSON() ?? {};
    const list = body.p_status === 'pendientes' || body.p_owner ? rows.map((o) => ({ items: [], balance_paid: 0, ...o })) : [];
    return r.fulfill(json({ counts: { confirmadas: 0, pendientes: rows.length, anuladas: 0 }, paid: { count: 0, gross: 0, mp: 0, transfer: 0, cash: 0 },
      matching: list.length, rows: list, next: null }));
  });
}

test('confirmar una transferencia exige revisar monto y comprador', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await pendingTransfers(page, [{
    id: 'pending-transfer', event_id: EVENT_ROW.id, buyer_id: USERS.cliente.id, buyer_name: 'Lucía Fernández', buyer_dni: '40123456',
    buyer_email: USERS.cliente.email, status: 'pendiente', total: 18000, subtotal: 18000, fees: 0, channel: 'online',
    pay_method: 'transferencia', short_code: 'MC-48213', created_at: new Date().toISOString(),
  }]);
  let calls = 0;
  await page.route(/rpc\/confirm_transfer/, (r) => { calls++; return r.fulfill(json(null)); });
  await page.goto('/panel/ventas');
  await page.getByRole('button', { name: 'Confirmar $18.000', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: '¿Ya viste la plata?' })).toBeVisible();
  await expect(dialog).toContainText('Lucía Fernández');
  expect(calls).toBe(0);
  await capture(page, 'transferencia-mobile');
  await dialog.getByRole('button', { name: 'Sí, confirmar', exact: true }).click();
  await expect.poll(() => calls).toBe(1);
});

test('las transferencias muestran el pago de Mercado Pago más probable', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  const now = new Date().toISOString();
  await pendingTransfers(page, [
    { id: 'tr-1', event_id: EVENT_ROW.id, buyer_id: USERS.cliente.id, buyer_name: 'Lucía Fernández', buyer_dni: '40123456', buyer_email: USERS.cliente.email,
      status: 'pendiente', total: 10000, subtotal: 10000, fees: 0, channel: 'online', pay_method: 'transferencia', short_code: 'MC-11111', created_at: now },
    { id: 'tr-2', event_id: EVENT_ROW.id, buyer_id: USERS.cliente.id, buyer_name: 'Martín Paz', buyer_dni: '30111222', buyer_email: 'martin@mail.com',
      status: 'pendiente', total: 20000, subtotal: 20000, fees: 0, channel: 'online', pay_method: 'transferencia', short_code: 'MC-22222', created_at: now },
  ]);
  await page.route(/rpc\/transfer_suggestions$/, (r) => r.fulfill(json([
    { order_id: 'tr-1', pago: '999', monto: 10000, hora: now, origen: 'banco', dni: null, mismo_dni: false },
  ])));
  await page.goto('/panel/ventas');
  await expect(page.getByText('se confirman solas en pocos minutos')).toBeVisible();
  await expect(page.getByText('Posible pago')).toBeVisible();
  await expect(page.getByText(/desde un banco \(Mercado Pago no informa quién\)/)).toBeVisible();
  await expect(page.getByText('Todavía no llegó ninguna transferencia de $20.000 después de esta compra.')).toBeVisible();
  await capture(page, 'transferencias-sugerencias');
});

test('cerrar una compra cancela la anulación preparada', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.goto('/panel/ventas');
  await page.getByRole('button', { name: /Ver compra de Lucía/ }).click();
  await page.getByRole('button', { name: 'Anular sin devolver', exact: true }).click();
  await expect(page.getByRole('button', { name: /¿Anular\? Las entradas/ })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('button', { name: /Ver compra de Lucía/ }).click();
  await expect(page.getByRole('button', { name: 'Anular sin devolver', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /¿Anular\? Las entradas/ })).toHaveCount(0);
});

test('barra permite reintentar y avisa cuando conserva importes viejos', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  let failed = true;
  await page.route(/rpc\/bar_summary/, (r) => r.fulfill(failed ? json({ message: 'Sin conexión.' }, 503) : json({
    total: 12300, sales: 2, cash: 10000, digital: 2300, wallet: 0, discount: 0,
    stations: [{ station: 'Barra principal', sales: 2, total: 12300, cash: 10000, open_cash: 10000,
      last_close: { system_cash: 100000, counted_cash: 99500, difference: -500 } }],
    products: [{ product_id: 'p1', name: 'Agua', units: 2, amount: 12300 }],
  })));
  await page.goto('/panel/barra');
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar el resumen de la barra.');
  failed = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText('Última actualización:', { exact: false })).toBeVisible();
  await expect(page.getByText('$12.300', { exact: true })).toBeVisible();
  await capture(page, 'barra-mobile');
  await page.getByRole('button', { name: 'Activar modo claro', exact: true }).filter({ visible: true }).click();
  await capture(page, 'barra-light-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  await capture(page, 'barra-light-desktop');
  await page.getByRole('button', { name: 'Activar modo oscuro', exact: true }).filter({ visible: true }).click();
  await capture(page, 'barra-dark-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  failed = true;
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('alert')).toContainText('no está actualizado');
  await expect(page.getByText('$12.300', { exact: true })).toBeVisible();
  await capture(page, 'barra-error-mobile');
});
