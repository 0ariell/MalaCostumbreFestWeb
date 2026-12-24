import { expect, test, type Page } from '@playwright/test';
import { EVENT_ID } from './fixtures/ids';
import { install, login, USERS } from './mock';
import { BUS, EVENT_ROW, PANTALON, realCatalog, REMERA, TYPES, VASO } from './fixtures/catalog';

// Adicionales (decisión 023): se venden con las entradas (o vienen con una) pero no son entradas.
const WITH_BUS = [...TYPES, BUS];
const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
const shot = (name: string) => `${process.env.OUT ?? 'test-results'}/${name}.png`;
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth).then((x) => expect(x).toBe(false));

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`web: los adicionales van aparte, dicen que no son entrada y se suman a la compra (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'cliente');
    await install(page, { latency: 0 }); await realCatalog(page, WITH_BUS);
    await page.setViewportSize(size);
    await page.goto('/#entradas');
    if (size.width < 1000) await page.getByRole('button', { name: 'Entradas', exact: true }).click();
    const add = page.getByRole('button', { name: 'Agregar Bus ida y vuelta' }).filter({ visible: true });
    await add.scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: 'Adicionales', exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText('No son entradas:', { exact: false }).filter({ visible: true })).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot(`bus-web-${size.width}`) });
    await add.click();
    await noOverflow(page);
    await page.getByRole('link', { name: /Pagar/ }).click();
    await expect(page.getByText('Esta compra no incluye la entrada a la fiesta.').filter({ visible: true })).toBeVisible();
    await page.screenshot({ path: shot(`bus-pago-${size.width}`), fullPage: true });
  });
}

test('Mis entradas: el pasaje dice que es para subir, no para entrar', async ({ page, context }) => {
  const id = 'aaaaaaaa-0000-0000-0000-000000000001';
  await login(context, 'cliente'); await install(page, { latency: 0 });
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill(json({
    event: EVENT_ROW, ticket_types: WITH_BUS.map(({ batches, ...t }) => t), batches: WITH_BUS.flatMap((t) => t.batches),
    orders: [{ id: 'o1', buyer_id: USERS.cliente.id, status: 'pagada', total: 8000, created_at: '2026-10-15T20:00:00Z', items: [{ ticket_type_id: 't-bus', quantity: 1, unit_price: 8000, unit_fee: 0 }] }],
    tickets: [{ id, owner_id: USERS.cliente.id, order_id: 'o1', ticket_type_id: 't-bus', batch_id: 't-bus-b0', holder_name: 'Lucía Fernández', holder_dni: '40123456', status: 'valida', used_at: null }],
    wallets: [], secrets: { [id]: 'secret-de-prueba' },
  })));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/mi-cuenta');
  await expect(page.getByText('Listo para subir')).toBeVisible();
  await expect(page.getByText('Mostralo al subir al bus. No sirve para entrar a la fiesta.')).toBeVisible();
  await expect(page.getByText('Lista para entrar')).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: shot('bus-cuenta-390'), fullPage: true });
});

test('puerta: el pasaje no aparece para dar ingreso; en modo bus se controla la subida', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  const gates: string[] = [];
  await page.route(/rpc\/(door_list_v5|door_admit)/, (r) => {
    if (r.request().url().includes('door_admit')) { gates.push(r.request().postDataJSON().p_gate); return r.fulfill(json({ ok: true, name: 'Beto Bus', dni: '41000002', manual: true })); }
    const row = (n: number, name: string, bus: boolean) => ({ ticket_id: `dddddddd-0000-0000-0000-00000000000${n}`, holder_name: name, holder_dni: `4100000${n}`, type_name: bus ? 'Bus ida y vuelta' : 'General', status: 'valida', blocked: false, verify_key: 'a'.repeat(64), used_at: null, place: bus ? 'bus' : 'puerta' });
    return r.fulfill(json([row(1, 'Ana Entrada', false), row(2, 'Beto Bus', true)]));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/staff/puerta');
  await expect(page.getByText('Lista con 1 entradas', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: 'Buscar por DNI o nombre' }).fill('beto');
  await expect(page.getByText('No está en la lista de este celular.', { exact: false })).toBeVisible();
  await page.getByLabel('Menú', { exact: true }).click();
  await page.getByRole('button', { name: 'Controlar el bus' }).click();
  await expect(page.getByText('Estás controlando el bus.')).toBeVisible();
  await expect(page.getByText('Lista con 1 pasajes', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: 'Buscar por DNI o nombre' }).fill('beto');
  await page.screenshot({ path: shot('bus-puerta-390'), fullPage: true });
  await page.getByRole('button', { name: 'Dejar subir' }).click();
  await expect(page.getByText('SUBE', { exact: true })).toBeVisible();
  expect(gates).toEqual(['Bus']);
  await page.getByRole('button', { name: 'Volver a la puerta' }).click();
  await expect(page.getByText('Estás controlando el bus.')).toHaveCount(0);
});

test('puerta: retiro y estacionamiento tienen su control; el retiro dice qué entregar', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  const gates: string[] = [];
  await page.route(/rpc\/(door_list_v5|door_admit)/, (r) => {
    if (r.request().url().includes('door_admit')) { gates.push(r.request().postDataJSON().p_gate); return r.fulfill(json({ ok: true, name: 'Ana Vaso', dni: '41000001', manual: true })); }
    const row = (n: number, name: string, type: string, place: string) => ({ ticket_id: `dddddddd-0000-0000-0000-00000000000${n}`, holder_name: name, holder_dni: `4100000${n}`, type_name: type, status: 'valida', blocked: false, verify_key: 'a'.repeat(64), used_at: null, place });
    return r.fulfill(json([row(1, 'Ana Vaso', 'Vaso y abanico', 'retiro'), row(2, 'Beto Auto', 'Lugar para auto', 'estacionamiento')]));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/staff/puerta');
  await page.getByLabel('Menú', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Controlar el estacionamiento' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Controlar el bus' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Entregar adicionales' }).click();
  const search = page.getByRole('textbox', { name: 'Buscar por DNI o nombre' });
  await search.fill('beto');
  await expect(page.getByText('No está en la lista de este celular.', { exact: false })).toBeVisible();
  await search.fill('ana');
  await page.getByRole('button', { name: 'Entregar', exact: true }).click();
  await expect(page.getByText('ENTREGAR', { exact: true })).toBeVisible();
  await expect(page.getByText('Vaso y abanico').first()).toBeVisible();
  expect(gates).toEqual(['Retiro']);
});

test('panel: un adicional se crea en un solo paso, con sus variantes', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page, WITH_BUS);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/entradas');
  await expect(page.getByRole('region', { name: 'Bus ida y vuelta' }).getByText('Bus', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Nueva entrada/ }).first().click();
  await page.getByRole('button', { name: /^Adicional/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Nombre en la web' }).fill('Remera');
  await dialog.getByRole('textbox', { name: /Talles/ }).fill('S, M, L');
  await expect(dialog.getByText('Se crean 3: Remera S, Remera M, Remera L.', { exact: false })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Precio' }).fill('9000');
  await noOverflow(page);
  await page.screenshot({ path: shot('adicional-panel-390') });
  const created: any[] = [];
  await page.route(/rpc\/create_/, (r) => { created.push([r.request().url().split('/').at(-1), r.request().postDataJSON()]); return r.fulfill(json(['a', 'b', 'c'])); });
  await dialog.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(created).toHaveLength(1);
  expect(created[0][0]).toBe('create_extra_with_batch');
  expect(created[0][1]).toMatchObject({ p_extra_kind: 'retiro', p_name: 'Remera', p_price: 9000, p_sellable: true, p_variants: ['S', 'M', 'L'] });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`panel: una entrada pide elegir entre adicionales (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page, [...WITH_BUS, REMERA, PANTALON]);
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    await page.getByRole('button', { name: 'Opciones de Entrada', exact: true }).click();
    await page.getByRole('menuitem', { name: /Adicionales que lleva/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Agregar una elección' }).click();
    await dialog.getByRole('textbox', { name: 'Lo que lee el comprador' }).fill('Elegí tu prenda');
    await dialog.getByRole('checkbox', { name: /Remera/ }).check();
    await dialog.getByRole('checkbox', { name: /Pantalón/ }).check();
    await expect(dialog.getByText('Incluye 1 a elección entre Remera o Pantalón, sin pagar de más')).toBeVisible();
    await dialog.getByRole('radio', { name: /Se cobra aparte/ }).check();
    await expect(dialog.getByText(/Obliga a sumar 1 a elección/)).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: shot(`adicional-reglas-${size.width}`) });
    let patch: any;
    await page.route(/rest\/v1\/ticket_types\?id=eq/, (r) => { if (r.request().method() !== 'PATCH') return r.fallback(); patch = r.request().postDataJSON(); return r.fulfill(json([{ id: 't-ent' }])); });
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toHaveCount(0);
    expect(patch.choices).toEqual([{ id: expect.stringMatching(/^r-/), title: 'Elegí tu prenda', pick: 1, per: 'entrada', included: false, options: ['t-rem', 't-pan'] }]);
  });

  test(`web: la entrada obliga a elegir, avisa lo que falta y manda lo elegido (${size.width}px)`, async ({ page, context }) => {
    const rules = [{ id: 'prenda', title: 'Elegí tu prenda', pick: 1, per: 'entrada', included: false, options: ['t-rem', 't-pan'] }];
    const types = [...TYPES.map((t) => (t.id === 't-ent' ? { ...t, choices: rules } : t)), BUS, REMERA, PANTALON, VASO];
    await login(context, 'cliente'); await install(page, { latency: 0 }); await realCatalog(page, types as typeof TYPES);
    let sent: any;
    await page.route(/functions\/v1\/crear-pago/, (r) => { if (r.request().method() === 'OPTIONS') return r.fallback(); sent = r.request().postDataJSON(); return r.fulfill(json({ error: 'Probá de nuevo.' })); });
    await page.setViewportSize(size);
    await page.goto('/#entradas');
    if (size.width < 1000) await page.getByRole('button', { name: 'Entradas', exact: true }).click();
    await expect(page.getByText('Lleva sí o sí, a elección: Remera o Pantalón.').filter({ visible: true })).toBeVisible();
    await page.screenshot({ path: shot(`eleccion-portada-${size.width}`) });
    const add = page.getByRole('button', { name: 'Agregar Entrada', exact: true }).filter({ visible: true });
    await add.click();
    // La remera (lo más barato) ya está en el total: 10.000 + 9.000.
    await expect(page.getByText(/Desde\s*\$\s*19\.000/).filter({ visible: true })).toBeVisible();
    await page.getByRole('link', { name: /Pagar/ }).click();
    await page.check('#co-terms');
    await page.getByRole('button', { name: 'Elegí lo que te falta' }).click();
    await expect(page.getByText('Elegí una opción para seguir.')).toBeVisible();
    expect(sent).toBeUndefined();
    await page.waitForTimeout(600);
    await page.screenshot({ path: shot(`eleccion-falta-${size.width}`), fullPage: true });
    await page.getByRole('radio', { name: /Pantalón/ }).click();
    await page.getByRole('button', { name: 'Agregar Vaso y abanico' }).click();
    await expect(page.getByRole('button', { name: /Reservar y transferir \$\s*29\.000/ })).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: shot(`eleccion-lista-${size.width}`), fullPage: true });
    await page.getByRole('button', { name: /^Reservar y transferir/ }).click();
    await expect.poll(() => sent?.items).toEqual([{ ticketTypeId: 't-ent', quantity: 1, choices: [{ rule: 'prenda', ticketTypeId: 't-pan', quantity: 1 }] }, { ticketTypeId: 't-vas', quantity: 1 }]);
    expect(sent.expectedTotal).toBe(29000);
  });
}

test('compra de solo adicionales: paga y al volver dice "Ya es tuyo", no "Estás adentro"', async ({ page, context }) => {
  await login(context, 'cliente'); await install(page, { latency: 0 }); await realCatalog(page, WITH_BUS);
  const order = 'cccccccc-0000-0000-0000-000000000099';
  await page.route(/www\.mercadopago\.com\.ar/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'Mercado Pago' }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#entradas');
  await page.getByRole('button', { name: 'Agregar Bus ida y vuelta' }).filter({ visible: true }).click();
  await page.getByRole('link', { name: /Pagar/ }).click();
  await expect(page.getByText('Esta compra no incluye la entrada a la fiesta.').filter({ visible: true })).toBeVisible();
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  await page.waitForURL(/mercadopago/);
  await page.route(/rest\/v1\/orders/, (r) => r.fulfill(json([{ id: order, status: 'pagada', total: 8000, buyer_email: 'lucia@example.com', pay_method: 'mp' }])));
  await page.goto(`/checkout?orden=${order}&estado=aprobado`);
  await expect(page.getByRole('heading', { name: /Ya es\s*tuyo/i })).toBeVisible();
  await expect(page.getByText('mostralo al subir al bus', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Estás\s*adentro/ })).toHaveCount(0);
});

test('escáner en modo bus: se queda en el bus y cuenta los que subieron', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/door_list_v5/, (r) => r.fulfill(json([{ ticket_id: 'dddddddd-0000-0000-0000-000000000002', holder_name: 'Beto Bus', holder_dni: '41000002', type_name: 'Bus', status: 'usada', blocked: false, verify_key: 'a'.repeat(64), used_at: '2027-01-17T01:00:00Z', place: 'bus' }])));
  await page.goto('/staff/puerta');
  await page.getByLabel('Menú', { exact: true }).click();
  await page.getByRole('button', { name: 'Controlar el bus' }).click();
  await expect(page.getByText('Estás controlando el bus.')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goto('/staff/escaner');
  await expect(page.getByText('Vas a controlar el bus', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Abrir (en pantalla completa|escáner)/ }).click();
  await expect(page.getByText(/Subieron:\s*1/)).toBeVisible();
});

test('panel: con un adicional que se paga aparte no se arma link de seña, pero sí el común', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await realCatalog(page, [...TYPES.map((t) => (t.id === 't-vou' ? { ...t, kind: 'vip', allow_deposit: true, choices: [{ id: 'prenda', title: 'Elegí tu prenda', pick: 1, per: 'entrada', included: false, options: ['t-rem', 't-pan'] }] } : t)), REMERA, PANTALON]);
  await page.route(/rest\/v1\/promoters/, (r) => r.fulfill(json([{ user_id: USERS.owner.id, event_id: EVENT_ID, slug: 'juana', code: 'JUANA', can_sell: true }])));
  await page.goto('/panel/links');
  await page.getByRole('button', { name: 'Mesas y VIP', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar Voucher VIP', exact: true }).click();
  await expect(page.getByText('Al abrir el link, el cliente elige los adicionales que lleva su entrada.')).toBeVisible();
  await expect(page.getByLabel('Link de compra')).toHaveValue(/carrito=/);
  await page.getByRole('switch', { name: /Cobrar una seña/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'lleva un adicional que se paga aparte' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generar link de reserva' })).toBeDisabled();
});

test('panel: Escaneos muestra cuántos adicionales se usaron, aparte de los ingresos', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/qr_scans_summary/, (r) => r.fulfill(json({ adicionales: [{ nombre: 'Bus ida y vuelta', clase: 'bus', vendidos: 30, usados: 12 }, { nombre: 'Vaso y abanico', clase: 'retiro', vendidos: 20, usados: 3 }] })));
  await page.goto('/panel/escaneos');
  await expect(page.getByText('12 de 30')).toBeVisible();
  await expect(page.getByText('3 de 20')).toBeVisible();
  await expect(page.getByText('No cuentan como personas adentro.')).toBeVisible();
});

// ─── No vender lo que no hay (decisión 024) ─────────────────────────────────

const VASO10 = { ...VASO, batches: [{ ...VASO.batches[0]!, quota: 10 }] };
const conVaso = [{ id: 'vaso', title: 'Vaso y abanico', pick: 1, per: 'entrada', included: true, options: ['t-vas'] }];
const vipType = (id: string, name: string, sort_order: number, choices: unknown[] = []) => ({ ...TYPES[1]!, id, name, people_per_unit: 1, bar_credit: 0, max_per_order: 10, sort_order, choices,
  batches: [{ ...TYPES[1]!.batches[0]!, id: `${id}-b0`, ticket_type_id: id, price: 20000, quota: 20, sold: 0 }] });
const SIN_MESAS = [{ ...TYPES[0]!, batches: [TYPES[0]!.batches[2]!] }, vipType('t-vip', 'VIP con vaso', 2, conVaso), vipType('t-combo', 'VIP premium', 3, conVaso), VASO10] as unknown as typeof TYPES;

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`web: sin mesas ni consumo no los promete, y el stock de un vaso es uno para toda la compra (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'cliente'); await install(page, { latency: 0 }); await realCatalog(page, SIN_MESAS);
    await page.setViewportSize(size);
    await page.goto('/#entradas');
    // En la compu el VIP es una pestaña; en el celular se llega con un botón que dice lo que hay.
    const phone = size.width < 1000;
    if (phone) {
      await page.getByRole('button', { name: 'Entradas', exact: true }).click();
      await expect(page.getByText('Entradas con acceso al VIP', { exact: true }).filter({ visible: true })).toBeVisible();
    }
    await expect(page.getByText('VIP con vaso').first()).toBeAttached();
    await expect(page.getByText(/mesas y v|consumo incluido/i)).toHaveCount(0);
    await page.waitForTimeout(500);
    if (phone) await page.screenshot({ path: shot(`sin-mesas-portada-${size.width}`) });
    await page.getByRole('button', phone ? { name: /¿Vas al VIP\?/ } : { name: 'VIP', exact: true }).filter({ visible: true }).first().click();
    const vip = page.getByRole('button', { name: /^Agregar.* VIP con vaso$/ }).filter({ visible: true });
    for (let i = 0; i < 8; i++) await vip.click();
    const combo = page.getByRole('button', { name: /^Agregar.* VIP premium$/ }).filter({ visible: true });
    await combo.click(); await combo.click();
    // 8 + 2 = los 10 vasos que hay: no deja sumar más y dice por qué.
    await expect(combo).toBeDisabled();
    await expect(page.getByText('Ya llevás todo lo que queda de Vaso y abanico.')).toBeVisible();
    await noOverflow(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot(`tope-compartido-${size.width}`) });
  });
}

test('pago: si el stock bajó mientras elegía, dice qué falta y cuánto queda', async ({ page, context }) => {
  await login(context, 'cliente'); await install(page, { latency: 0 }); await realCatalog(page, SIN_MESAS);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#entradas');
  await page.getByRole('button', { name: 'Entradas', exact: true }).click();
  await page.getByRole('button', { name: /¿Vas al VIP\?/ }).filter({ visible: true }).click();
  const vip = page.getByRole('button', { name: /^Agregar.* VIP con vaso$/ }).filter({ visible: true });
  for (let i = 0; i < 3; i++) await vip.click();
  await realCatalog(page, SIN_MESAS.map((t) => (t.id === 't-vas' ? { ...t, batches: [{ ...t.batches[0]!, sold: 8 }] } : t)) as typeof TYPES);
  await page.getByRole('link', { name: /Pagar/ }).click();
  await expect(page.getByText('Quedan 2 de Vaso y abanico y tu compra lleva 3. Bajá la cantidad antes de pagar.')).toBeVisible();
  await page.screenshot({ path: shot('tope-pago-390') });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`panel: el bus avisa que no tiene hora de cierre y se la pone (${size.width}px)`, async ({ page, context }) => {
    const guardados = { ...VASO, batches: [{ ...VASO.batches[0]!, reserved: 5, held: 3 }] };
    await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page, [...WITH_BUS, guardados]);
    let patch: any;
    await page.route(/rest\/v1\/batches\?id=eq/, (r) => { if (r.request().method() !== 'PATCH') return r.fallback(); patch = r.request().postDataJSON(); return r.fulfill(json([{ id: 't-bus-b0' }])); });
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    const bus = page.getByRole('region', { name: 'Bus ida y vuelta' });
    await expect(bus.getByText('Sin hora de cierre: se sigue vendiendo después de salir.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Vaso y abanico' }).getByText('2 reservadas · 3 para premios y regalos')).toBeVisible();
    await bus.scrollIntoViewIfNeeded();
    await page.screenshot({ path: shot(`cierre-lista-${size.width}`) });
    await bus.getByRole('button', { name: /^Editar precio y cupo/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Se vende hasta').fill('2027-01-16T21:00');
    await noOverflow(page);
    await page.screenshot({ path: shot(`cierre-hoja-${size.width}`) });
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toHaveCount(0);
    expect(patch).toEqual({ closes_at: '2027-01-17T00:00:00.000Z' });
  });
}
