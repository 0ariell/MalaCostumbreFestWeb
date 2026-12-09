import { expect, test, type Page } from '@playwright/test';
import { install, login, USERS } from './mock';
import { EVENT_ID } from './fixtures/ids';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const SANDBOX = 'eeeeeeee-0000-4000-8000-000000000001';
const ORDER = 'cccccccc-0000-4000-8000-0000000000aa';
const ACCOUNT = { id: '44444444-4444-4444-4444-444444444444', email: 'prueba-k3m9xq2a@prueba.malacostumbrefest.com.ar', password: 'Mala-7hq2kx9p', nombre: 'Prueba Cliente', rol: 'cliente', creado: new Date().toISOString() };
const OVERVIEW = {
  usuarios: [ACCOUNT, { ...ACCOUNT, id: '55555555-5555-5555-5555-555555555555', email: 'prueba-p2x8wd4m@prueba.malacostumbrefest.com.ar', nombre: 'Prueba Puerta', rol: 'puerta' }],
  mails: [{ id: 'm1', tipo: 'compra', para: ACCOUNT.email, hora: new Date().toISOString(), orden: ORDER }],
  cupones: [{ codigo: 'PRUEBA10', tipo: 'porcentaje', valor: 10, usos: 0, maximo: 100, activo: true }, { codigo: 'AGOTADO', tipo: 'porcentaje', valor: 20, usos: 1, maximo: 1, activo: true }, { codigo: 'MENOS5000', tipo: 'monto', valor: 5000, usos: 2, maximo: 50, activo: true }],
  regalos: [{ id: 'g1', titulo: 'Prueba · $10.000 de saldo en la barra', tipo: 'saldo', libres: ['abc123', 'def456'] }, { id: 'g2', titulo: 'LA MALA - Mili', tipo: 'entrada', libres: [] }],
  bloqueados: [{ dni: '11111111', nombre: 'Persona bloqueada (ejemplo)' }],
  pendientes: [{ id: ORDER, codigo: 'MC-00042', comprador: 'Prueba Cliente', medio: 'mp', total: 39000, hora: new Date().toISOString(), transferencia_avisada: false }],
};
const inSandbox = (page: Page) => page.addInitScript((id) => { try { localStorage.setItem('mc-prueba', id); } catch (e) { /* */ } }, SANDBOX);

test('fiesta real: el dueño crea la fiesta de prueba y entra con la franja amarilla', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const calls: string[] = [];
  await page.route(/rpc\/sandbox_current$/, (r) => r.fulfill(json(null)));
  await page.route(/rpc\/sandbox_reset$/, (r) => { calls.push(r.request().postData() || ''); return r.fulfill(json(SANDBOX)); });
  await page.route(/rpc\/sandbox_overview$/, (r) => r.fulfill(json({ usuarios: [], mails: [], pendientes: [] })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/pruebas');
  await expect(page.getByRole('heading', { name: 'Entorno de pruebas' })).toBeVisible();
  await expect(page.locator('.prueba-franja')).toHaveCount(0);
  await page.screenshot({ path: shot('pruebas-real-1440') });
  await page.getByRole('button', { name: 'Crear fiesta de prueba' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Crear' }).click();
  await expect(page.locator('.prueba-franja')).toContainText('MODO PRUEBA');
  expect(JSON.parse(calls[0])).toEqual({ p_from: EVENT_ID });
  expect(await page.evaluate(() => localStorage.getItem('mc-prueba'))).toBe(SANDBOX);
  await expect(page.getByText('Todavía no creaste usuarios')).toBeVisible();
});

test('en la prueba: crear usuario, simular pago, dar por pagada y entrar como un cliente', async ({ page }) => {
  // Sesión del dueño solo mientras no esté "entrando como" otro (login() la pisaría en cada carga).
  await page.addInitScript((s) => { try { if (!localStorage.getItem('mc-prueba-como') && !localStorage.getItem('mc-auth-session')) localStorage.setItem('mc-auth-session', s); } catch (e) { /* */ } },
    JSON.stringify({ access_token: 'fake', refresh_token: 'fake-r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: USERS.owner }));
  await inSandbox(page);
  await install(page, { persona: 'owner', latency: 0 });
  const headers: (string | undefined)[] = [];
  const created: any[] = []; const simulated: any[] = []; const paid: any[] = [];
  await page.route(/rpc\/sandbox_overview$/, (r) => { headers.push(r.request().headers()['x-mc-evento']); return r.fulfill(json(OVERVIEW)); });
  await page.route(/functions\/v1\/entorno-prueba$/, (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    if (body.action === 'crear_usuario') { created.push(body); return r.fulfill(json({ id: 'x', email: 'a@b.c', password: 'p', name: 'Barra Uno', role: 'barra' })); }
    return r.fulfill(json({ access_token: 'fake-cliente', refresh_token: 'r', expires_in: 3600, user: USERS.cliente }));
  });
  await page.route(/rpc\/sandbox_simulate_payment$/, (r) => { simulated.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill(json('aprobado')); });
  await page.route(/rpc\/sandbox_mark_paid$/, (r) => { paid.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, headers: cors, body: '' }); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/pruebas');
  await expect(page.locator('.prueba-franja')).toContainText('MODO PRUEBA');
  await expect(page.getByText('Prueba Puerta')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar código AGOTADO' })).toBeVisible();
  await expect(page.getByText('Agotada', { exact: true })).toBeVisible();
  await expect(page.getByText('Ya se reclamaron todos los links')).toBeVisible();
  await expect(page.getByText('DNI 11111111')).toBeVisible();
  // Cada pedido a la base dice en qué fiesta está.
  expect(headers[0]).toBe(SANDBOX);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: shot('pruebas-sandbox-390'), fullPage: true });

  await page.getByLabel('Rol').selectOption('barra');
  await page.getByLabel('Nombre (opcional)').fill('Barra Uno');
  await page.getByRole('button', { name: 'Crear usuario' }).click();
  await expect.poll(() => created[0]).toMatchObject({ action: 'crear_usuario', eventId: SANDBOX, role: 'barra', name: 'Barra Uno' });

  await page.getByRole('button', { name: 'Simular pago aprobado' }).click();
  await expect.poll(() => simulated[0]).toEqual({ p_order: ORDER, p_approved: true });
  const b = page.getByRole('button', { name: 'Dar por pagada' }); await b.scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Dar por pagada' }).click();
  await expect.poll(() => paid[0]).toEqual({ p_order: ORDER });

  await page.getByRole('button', { name: 'Entrar como Prueba Cliente' }).click();
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.locator('.prueba-franja')).toContainText('Prueba Cliente');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('mc-auth-session') || '{}')).access_token).toBe('fake-cliente');
  await page.screenshot({ path: shot('pruebas-como-cliente-1440') });
  // Volver a la cuenta del dueño con un toque.
  await page.locator('.prueba-franja').getByRole('button', { name: 'Volver a mi cuenta' }).click();
  await page.waitForURL(/\/panel\/pruebas/);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('mc-auth-session') || '{}')).access_token).toBe('fake');
  await expect(page.locator('.prueba-franja')).not.toContainText('Prueba Cliente');
});

test('en la prueba, en compu: las herramientas entran sin desbordar', async ({ page, context }) => {
  await login(context, 'owner'); await inSandbox(page);
  await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/sandbox_overview$/, (r) => r.fulfill(json(OVERVIEW)));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/panel/pruebas');
  await expect(page.getByText('Prueba Puerta')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: shot('pruebas-sandbox-1440'), fullPage: true });
  await page.goto('/');
  await expect(page.locator('.prueba-franja')).toBeVisible();
  await page.screenshot({ path: shot('prueba-web-1440') });
});

test('QR para escanear: uno por uno, con filtros y flechas', async ({ page, context }) => {
  await login(context, 'owner'); await inSandbox(page);
  await install(page, { persona: 'owner', latency: 0 });
  const key = 'a'.repeat(64);
  const QRS = [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', clave: key, nombre: 'Lola Romero', dni: '35111222', tipo: 'ENTRADA GENERAL', clase: 'barra', estado: 'valida', entro: null, personas: 1, adentro: 0, saldo: 10000, bloqueado: false },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', clave: key, nombre: 'Thiago Sosa', dni: '36222333', tipo: 'ENTRADA GENERAL', clase: 'barra', estado: 'usada', entro: new Date().toISOString(), personas: 1, adentro: 1, saldo: 0, bloqueado: false },
    { id: 'aaaaaaaa-0000-4000-8000-000000000003', clave: key, nombre: 'Mesa Rakata', dni: '37333444', tipo: 'RAKATA', clase: 'mesa', estado: 'valida', entro: null, personas: 10, adentro: 0, saldo: 180000, bloqueado: false },
  ];
  await page.route(/rpc\/sandbox_overview$/, (r) => r.fulfill(json(OVERVIEW)));
  await page.route(/rpc\/sandbox_qr_list$/, (r) => r.fulfill(json(QRS)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/pruebas');
  await expect(page.getByText('1 de 3')).toBeVisible();
  await expect(page.getByText('Lola Romero')).toBeVisible();
  const token = await page.locator('[data-qr-token]').first().getAttribute('data-qr-token');
  expect(token).toMatch(/^MC1\.aaaaaaaa-0000-4000-8000-000000000001\.S\.[0-9a-f]{12}$/);
  await page.getByRole('button', { name: 'QR siguiente' }).click();
  await expect(page.getByText('Thiago Sosa')).toBeVisible();
  await expect(page.getByText(/Ya entró a las/)).toBeVisible();
  await page.getByRole('radio', { name: 'Grupo o mesa' }).or(page.getByRole('button', { name: 'Grupo o mesa' })).first().click();
  await expect(page.getByText('1 de 1')).toBeVisible();
  await expect(page.getByText(/Grupo de 10/)).toBeVisible();
  await page.getByText('1 de 1').scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot('pruebas-qr-390') });
});

test('Mercado Pago simulado: aprobar vuelve al checkout como un pago real', async ({ page, context }) => {
  await login(context, 'cliente'); await inSandbox(page);
  await install(page, { persona: 'cliente', latency: 0 });
  const calls: any[] = [];
  await page.route(/rest\/v1\/orders\?id=eq/, (r) => r.fulfill(json([{ total: 39000, short_code: 'MC-00042', status: 'pendiente', order_items: [{ quantity: 2, ticket_types: { name: 'PASS' } }] }])));
  await page.route(/rpc\/sandbox_simulate_payment$/, (r) => { calls.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill(json('aprobado')); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/prueba/pagar?orden=${ORDER}`);
  await expect(page.getByText('Mercado Pago simulado')).toBeVisible();
  await expect(page.getByText('$39.000')).toBeVisible();
  await page.screenshot({ path: shot('prueba-pagar-390'), fullPage: true });
  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await page.waitForURL(/\/checkout\?orden=.*estado=aprobado/);
  expect(calls[0]).toEqual({ p_order: ORDER, p_approved: true });
});

test('salir de la prueba vuelve a la fiesta real', async ({ page }) => {
  await install(page, { latency: 0 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.prueba-franja')).toHaveCount(0);
  await page.evaluate((id) => localStorage.setItem('mc-prueba', id), SANDBOX);
  await page.reload();
  await expect(page.locator('.prueba-franja')).toBeVisible();
  await page.screenshot({ path: shot('prueba-web-390') });
  await page.locator('.prueba-franja').getByRole('button', { name: 'Salir de la prueba' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mc-prueba'))).toBeNull();
  await expect(page.locator('.prueba-franja')).toHaveCount(0);
});
