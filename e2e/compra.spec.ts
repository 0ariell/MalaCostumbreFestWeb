import { test, expect, type Page } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };
import { EVENT_ID as EVENT } from './fixtures/ids';
const ENTRADA = 'aaaaaaa2-0000-0000-0000-000000000001';
const MESA4 = 'aaaaaaa2-0000-0000-0000-000000000004';
const MESA5 = 'aaaaaaa2-0000-0000-0000-000000000005';
const now = new Date().toISOString();
const type = (id: string, name: string, extra: Record<string, unknown>) => ({ id, event_id: EVENT, name, kind: 'general', description: 'Entrada a la fiesta.', people_per_unit: 1, bar_credit: 0, max_per_order: 10, sort_order: 1, sector: 'comun', vip: false, active: true, sellable: true, group_pass: true, detail: '', updated_at: now, ...extra });
const batch = (id: string, typeId: string, extra: Record<string, unknown>) => ({ id, ticket_type_id: typeId, name: 'Tanda', sort_order: 1, price: 10000, service_fee: 0, quota: 50, sold: 0, reserved: 0, free: false, bar_credit: null, entry_until: null, max_per_dni: null, updated_at: now, ...extra });

const CATALOG = {
  id: EVENT, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Av. Siempreviva 742', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', ends_at: new Date(Date.now() + 864e5).toISOString(), updated_at: now,
  settings: { transfer_alias: 'mala.costumbre.mp', transfer_holder: 'TTF SRL', transfer_reservation_minutes: 120, sector_capacity: { comun: 300, vip: 100 } },
  ticket_types: [
    { ...type(ENTRADA, 'Entrada', {}), batches: [
      batch('bbbbbbb2-0000-0000-0000-000000000001', ENTRADA, { name: 'QR gratis', free: true, entry_until: '02:30', max_per_dni: 1, quota: 50, sold: 12 }),
      batch('bbbbbbb2-0000-0000-0000-000000000002', ENTRADA, { name: 'Entrada + consumición', sort_order: 2, bar_credit: 10000, quota: 135 }),
    ] },
    { ...type(MESA4, 'Mesa 4', { kind: 'mesa', sector: 'vip', vip: true, people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 31, detail: 'Sillón' }), batches: [batch('bbbbbbb2-0000-0000-0000-000000000004', MESA4, { price: 200000, quota: 1 })] },
    { ...type(MESA5, 'Mesa 5', { kind: 'mesa', sector: 'vip', vip: true, people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 32, detail: 'Sillón' }), batches: [batch('bbbbbbb2-0000-0000-0000-000000000005', MESA5, { price: 200000, quota: 1, sold: 1 })] },
  ],
};

async function catalog(page: Page, orderRow?: () => Record<string, unknown>) {
  await page.route(/rest\/v1\/events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify(new URL(r.request().url()).searchParams.get('select')?.includes('ticket_types(') ? [CATALOG] : [{ ...CATALOG, ticket_types: undefined }]) }));
  await page.route(/rpc\/ticket_catalog/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([CATALOG]) }));
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: { ...CATALOG, ticket_types: undefined },
    ticket_types: CATALOG.ticket_types.map(({ batches, ...t }) => t),
    batches: CATALOG.ticket_types.flatMap((t) => t.batches), orders: [], tickets: [], wallets: [], secrets: {}, roles: [],
  }) }));
  if (orderRow) await page.route(/rest\/v1\/orders\?id=eq/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([orderRow()]) }));
}

test('portada: el capítulo de entradas muestra el QR gratis y la tanda que sigue; el VIP, las mesas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Sacar mi QR gratis' }).click();
  const tickets = page.getByRole('article', { name: /Entradas/ });
  await expect(tickets.getByText('QR gratis', { exact: true })).toBeVisible();
  await expect(tickets.getByText('Entrada a la fiesta.')).toHaveCount(0);
  await expect(tickets.getByText('Entrada + consumición', { exact: true })).toBeVisible();
  await expect(tickets.getByText(/\$\s?10\.000/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Capítulo siguiente' }).click();
  const vip = page.getByRole('article', { name: /VIP/ });
  await expect(vip.getByText('Mesa 4', { exact: true })).toBeVisible();
  await expect(vip.getByText('Vendida')).toBeVisible();
  await expect(vip.getByRole('button', { name: 'Reservar Mesa 4' })).toBeVisible();
  await page.screenshot({ path: 'test-results/portada-vip.png' });
});

test('portada: se pasa tocando (derecha avanza, izquierda vuelve) y lo elegido va a la barra de pago', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page);
  await page.goto('/');
  const story = page.getByRole('region', { name: /Mala Costumbre, la fiesta en capítulos/ });
  await expect(story.getByRole('heading', { name: /Vie 20\.11/ })).toBeVisible();
  const box = (await story.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.25);
  await expect(page.getByText('Entradas, capítulo 2 de', { exact: false })).toBeAttached();
  await expect(story.getByRole('navigation', { name: 'Capítulos' }).locator('[aria-current="step"]')).toHaveText('Entradas');
  await story.getByRole('button', { name: /^Agregar/ }).first().click();
  await expect(page.getByRole('link', { name: /Pagar/ })).toBeVisible();
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.25);
  await expect(page.getByText('Fecha, capítulo 1 de', { exact: false })).toBeAttached();
  // El carrito queda guardado para la compra
  expect(await page.evaluate(() => sessionStorage.getItem(`mc-cart:${localStorage.getItem('mc-principal')}`))).toContain(':1');
});

test('QR gratis: sin pago, queda en la cuenta', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), [ENTRADA]);
  await install(page, { persona: 'cliente', latency: 20 });
  let status = 'pendiente';
  await catalog(page, () => ({ status, total: 0, buyer_email: 'lucia@example.com', pay_method: 'gratis', short_code: 'MC-00001', reserved_until: null, transfer_reported_at: null }));
  await page.route(/functions\/v1\/crear-pago/, (r) => { status = 'pagada'; return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ orderId: 'cccccccc-0000-0000-0000-0000000000f1', free: true, total: 0 }) }); });
  await page.goto('/checkout');
  await page.check('#co-terms');
  await page.getByRole('button', { name: 'Sacar mi QR gratis' }).click();
  await expect(page.getByRole('heading', { name: /Estás\s*adentro/ })).toBeVisible();
  await expect(page.getByText(/Tu QR gratis ya está en tu cuenta/)).toBeVisible();
});

test('transferencia: alias, monto y código; el comprador avisa y queda en revisión', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })), [MESA4]);
  await install(page, { persona: 'cliente', latency: 20 });
  let reported: string | null = null;
  let sent: Record<string, unknown> = {};
  const attempts: unknown[] = [];
  await catalog(page, () => ({ status: 'pendiente', total: 200000, buyer_email: 'lucia@example.com', pay_method: 'transferencia', short_code: 'MC-48213', reserved_until: new Date(Date.now() + 7200e3).toISOString(), transfer_reported_at: reported }));
  await page.route(/functions\/v1\/crear-pago/, (r) => {
    sent = JSON.parse(r.request().postData() || '{}');
    attempts.push(sent.attemptId);
    if (attempts.length === 1) return r.fulfill({ status: 502, json: { error: 'Volvé a intentar.' }, headers: cors });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ orderId: 'cccccccc-0000-0000-0000-0000000000f2', total: 200000, transfer: { code: 'MC-48213', total: 200000, reserved_until: now, alias: 'mala.costumbre.mp' } }) });
  });
  await page.route(/rpc\/report_transfer/, (r) => { reported = new Date().toISOString(); return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.goto('/checkout');
  await page.getByRole('button', { name: 'Cornudo', exact: true }).click();
  await page.screenshot({ path: 'test-results/checkout.png', fullPage: true });
  await page.getByRole('radio', { name: /Transferencia/ }).click();
  await page.check('#co-terms');
  const submit = page.getByRole('button', { name: /Reservar y transferir/ });
  await submit.click();
  await expect(page.getByText('Volvé a intentar.', { exact: true })).toBeVisible();
  await submit.click();
  await expect(page.getByText('Transferí para confirmar')).toBeVisible();
  expect(sent.method).toBe('transferencia');
  expect(sent.expectedTotal).toBe(200000);
  expect(attempts[0]).toEqual(expect.any(String));
  expect(attempts[0]).toBe(attempts[1]);
  expect(sent.vibe).toBe('cornudo');
  await expect(page.getByText('mala.costumbre.mp')).toBeVisible();
  await expect(page.getByText('MC-48213')).toBeVisible();
  await page.screenshot({ path: 'test-results/transferencia.png', fullPage: true });
  await page.getByRole('button', { name: 'Ya transferí' }).click();
  await expect(page.getByText('Estamos revisando tu transferencia')).toBeVisible();
});

test('pago: una URL de rechazo no afirma "no se te cobró" si el servidor dice que está pagada', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  // MP devolvió con estado=rechazado, pero el webhook ya confirmó la compra: manda el servidor.
  await catalog(page, () => ({ status: 'pagada', total: 39000, buyer_email: 'lucia@example.com', pay_method: 'mp', short_code: 'MC-00009', reserved_until: null, transfer_reported_at: null }));
  await page.route(/rpc\/my_ticket_secrets/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' }));
  await page.route(/rest\/v1\/events/, (route) => {
    const select = new URL(route.request().url()).searchParams.get('select');
    if (select !== 'settings') return route.fallback();
    return route.fulfill({ headers: cors, json: [{ settings: {
      site_gate_enabled: true, site_gate_until: new Date(Date.now() + 864e5).toISOString(),
    } }] });
  });
  await page.goto('/checkout?orden=cccccccc-0000-0000-0000-0000000000f9&estado=rechazado');
  await expect(page.getByRole('heading', { name: /Estás\s*adentro/ })).toBeVisible();
  await expect(page.getByText(/No se te cobró nada/)).toHaveCount(0);
});

test('pago: rechazo confirmado por el servidor (compra expirada) sí dice que no hubo cobro', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page, () => ({ status: 'expirada', total: 39000, buyer_email: 'lucia@example.com', pay_method: 'mp', short_code: 'MC-00010', reserved_until: null, transfer_reported_at: null }));
  await page.goto('/checkout?orden=cccccccc-0000-0000-0000-0000000000fa&estado=rechazado');
  await expect(page.getByText(/No se te cobró nada/)).toBeVisible();
});

test('pago: si MP cobró y no hubo cupo, avisa que se devuelve y no manda a pagar de nuevo', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page, () => ({ status: 'anulada', total: 39000, buyer_email: 'lucia@example.com', pay_method: 'mp', mp_payment_id: '123456', short_code: 'MC-00011', reserved_until: null, transfer_reported_at: null }));
  await page.goto('/checkout?orden=cccccccc-0000-0000-0000-0000000000fb&estado=rechazado');
  await expect(page.getByText(/Recibimos tu pago, pero no pudimos darte la entrada/)).toBeVisible();
  await expect(page.getByText(/no vuelvas a pagar/)).toBeVisible();
  await expect(page.getByText(/No se te cobró nada/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Intentar de nuevo' })).toHaveCount(0);
});

test('checkout con link de pública: la pública queda fija pero se puede sumar un cupón', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => {
    sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 }));
    localStorage.setItem(`mc-ref:${localStorage.getItem('mc-principal')}`, JSON.stringify({ slug: 'juana', at: Date.now() }));
  }, [ENTRADA]);
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page);
  await page.goto('/checkout');
  await expect(page.getByText('Código de pública:')).toBeVisible();
  // No hay campo para cambiar la pública, pero sí uno para el cupón.
  await expect(page.locator('#co-code')).toHaveCount(0);
  await page.getByText('¿Tenés un cupón?').click();
  await expect(page.locator('#co-coupon')).toBeVisible();
});

test('checkout: el cupón muestra el descuento y el total real antes de pagar', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(([id]) => { sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ [id]: 1 })); }, [ENTRADA]);
  await install(page, { persona: 'cliente', latency: 20 });
  await catalog(page);
  await page.route(/rpc\/coupon_preview/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: true, code: 'MALA10', discount: 3900 }) }));
  await page.goto('/checkout');
  await page.getByText(/¿Tenés cupón\?/).click();
  await page.locator('#co-coupon').fill('mala10');
  await expect(page.getByText(/ya descontados del total/).first()).toBeAttached();
  await expect(page.getByText(/−\s?\$\s?3\.900/).first()).toBeVisible();
});

