import { expect, test, type Page } from '@playwright/test';
import { install, login, USERS } from './mock';
import { BUS, EVENT_ROW, realCatalog, TYPES } from './fixtures/catalog';

// El bus (decisión 022): se vende con las entradas pero no es una entrada.
const WITH_BUS = [...TYPES, BUS];
const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
const shot = (name: string) => `${process.env.OUT ?? 'test-results'}/${name}.png`;
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth).then((x) => expect(x).toBe(false));

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`web: el bus va aparte, dice que no es entrada y se suma a la compra (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'cliente');
    await install(page, { latency: 0 }); await realCatalog(page, WITH_BUS);
    await page.setViewportSize(size);
    await page.goto('/#entradas');
    if (size.width < 1000) await page.getByRole('button', { name: 'Entradas', exact: true }).click();
    const add = page.getByRole('button', { name: 'Agregar Bus ida y vuelta' }).filter({ visible: true });
    await add.scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: 'Bus', exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText('No es una entrada: es solo el viaje.', { exact: false }).filter({ visible: true })).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot(`bus-web-${size.width}`) });
    await add.click();
    await noOverflow(page);
    await page.getByRole('link', { name: /Pagar/ }).click();
    await expect(page.getByText('Llevás solo el bus: no incluye la entrada.').filter({ visible: true })).toBeVisible();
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
  await page.route(/rpc\/(door_list_v4|door_admit)/, (r) => {
    if (r.request().url().includes('door_admit')) { gates.push(r.request().postDataJSON().p_gate); return r.fulfill(json({ ok: true, name: 'Beto Bus', dni: '41000002', manual: true })); }
    const row = (n: number, name: string, bus: boolean) => ({ ticket_id: `dddddddd-0000-0000-0000-00000000000${n}`, holder_name: name, holder_dni: `4100000${n}`, type_name: bus ? 'Bus ida y vuelta' : 'General', status: 'valida', blocked: false, verify_key: 'a'.repeat(64), used_at: null, bus });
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

test('panel: el bus se crea como bus en un solo paso y queda marcado', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page, WITH_BUS);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/entradas');
  await expect(page.getByRole('region', { name: 'Bus ida y vuelta' }).getByText('Bus: no es entrada')).toBeVisible();
  await page.getByRole('button', { name: /Nueva entrada/ }).first().click();
  await page.getByRole('button', { name: /^Bus Solo el viaje/ }).click();
  await expect(page.getByRole('dialog').getByText('Precio y asientos')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('El cupo son los asientos del bus.', { exact: false })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: shot('bus-panel-390') });
  const created: any[] = [], wrong: string[] = [];
  await page.route(/rpc\/create_/, (r) => { if (r.request().url().includes('create_bus_with_batch')) created.push(r.request().postDataJSON()); else wrong.push(r.request().url()); return r.fulfill(json('t-nuevo')); });
  await page.getByRole('dialog').getByRole('textbox', { name: 'Precio' }).fill('8000');
  await page.getByRole('dialog').getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(created).toHaveLength(1); expect(wrong).toHaveLength(0);
  expect(created[0]).toMatchObject({ p_name: 'Bus ida y vuelta', p_price: 8000, p_quota: 40 });
});

test('compra de solo bus: paga y al volver dice "lugar en el bus", no "Estás adentro"', async ({ page, context }) => {
  await login(context, 'cliente'); await install(page, { latency: 0 }); await realCatalog(page, WITH_BUS);
  const order = 'cccccccc-0000-0000-0000-000000000099';
  await page.route(/www\.mercadopago\.com\.ar/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'Mercado Pago' }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#entradas');
  await page.getByRole('button', { name: 'Agregar Bus ida y vuelta' }).filter({ visible: true }).click();
  await page.getByRole('link', { name: /Pagar/ }).click();
  await expect(page.getByText('Llevás solo el bus: no incluye la entrada.').filter({ visible: true })).toBeVisible();
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await page.getByRole('button', { name: /Pagar/ }).first().click();
  await page.waitForURL(/mercadopago/);
  await page.route(/rest\/v1\/orders/, (r) => r.fulfill(json([{ id: order, status: 'pagada', total: 8000, buyer_email: 'lucia@example.com', pay_method: 'mp' }])));
  await page.goto(`/checkout?orden=${order}&estado=aprobado`);
  await expect(page.getByRole('heading', { name: /lugar en el bus/i })).toBeVisible();
  await expect(page.getByText('Tu pasaje ya está en tu cuenta', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Estás\s*adentro/ })).toHaveCount(0);
});

test('escáner en modo bus: se queda en el bus y cuenta los que subieron', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/door_list_v4/, (r) => r.fulfill(json([{ ticket_id: 'dddddddd-0000-0000-0000-000000000002', holder_name: 'Beto Bus', holder_dni: '41000002', type_name: 'Bus', status: 'usada', blocked: false, verify_key: 'a'.repeat(64), used_at: '2027-01-17T01:00:00Z', bus: true }])));
  await page.goto('/staff/puerta');
  await page.getByLabel('Menú', { exact: true }).click();
  await page.getByRole('button', { name: 'Controlar el bus' }).click();
  await expect(page.getByText('Estás controlando el bus.')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goto('/staff/escaner');
  await expect(page.getByText('Vas a controlar el bus', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Abrir (en pantalla completa|escáner)/ }).click();
  await expect(page.getByText(/Subieron:/)).toBeVisible();
});
