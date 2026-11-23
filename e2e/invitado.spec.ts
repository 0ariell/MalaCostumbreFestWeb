import { test, expect, type Page, type Route } from '@playwright/test';
import { EVENT, install, login, USERS } from './mock';

// Rol invitado: solo mira lo que un dueño le prendió. La base decide (guest_view / guest_buyers); acá se prueba la pantalla.
if (process.env.VW) test.use({ viewport: { width: Number(process.env.VW), height: Number(process.env.VH ?? 900) } });
const shot = (page: Page, name: string) => process.env.OUT ? page.screenshot({ path: `${process.env.OUT}/${name}-${page.viewportSize()!.width}.png`, fullPage: true }) : Promise.resolve();

const now = Date.now();
const hour = (h: number) => new Date(Math.floor(now / 3600e3) * 3600e3 - h * 3600e3).toISOString();
const day = (d: number) => new Date(Math.floor(now / 864e5) * 864e5 - d * 864e5 + 3 * 3600e3).toISOString();
const EV = { id: EVENT, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', status: 'en_venta', capacity: 400 };
const VENTAS = {
  recaudado: 4_812_500, por_fuera: 250_000, compras: 214, vendidas: 318, cupo: 400, devuelto: 0, ultima: hour(1),
  por_dia: [5, 4, 3, 2, 1, 0].map((d, i) => ({ t: day(d), monto: [180_000, 420_000, 610_000, 990_000, 1_250_000, 1_112_500][i], cantidad: [8, 19, 27, 44, 61, 55][i] })),
  por_tipo: [
    { nombre: 'General', vip: false, cantidad: 248, personas: 248, monto: 3_224_000 },
    { nombre: 'Entrada + Barra', vip: false, cantidad: 52, personas: 52, monto: 1_118_500 },
    { nombre: 'Mesa RAKATA', vip: true, cantidad: 1, personas: 10, monto: 220_000 },
  ],
  por_publica: [
    { nombre: 'Directo (sin pública)', monto: 2_100_000, cantidad: 96 },
    { nombre: 'Tomi Díaz', monto: 1_310_000, cantidad: 61 },
    { nombre: 'Mayra Gómez', monto: 902_500, cantidad: 41 },
  ],
};
const INGRESO = {
  vendidas: 318, adentro: 204, capacidad: 400, entraron: 204, ultimos_15: 18, rechazos: 7, lecturas: 231, sin_senal: 3, primera: hour(4), ultima: hour(0),
  por_hora: [3, 2, 1, 0].map((h, i) => ({ t: hour(h), entraron: [22, 71, 83, 28][i], rechazos: [1, 3, 2, 1][i] })),
  por_puesto: [{ nombre: 'Puerta 1', entraron: 130, rechazos: 4 }, { nombre: 'Puerta 2', entraron: 74, rechazos: 3 }],
};
const BARRA = {
  total: 1_965_000, ventas: 188, efectivo: 640_000, transferencia: 815_000, saldo: 510_000, beneficios: 45_000, anuladas: 2,
  por_barra: [{ nombre: 'Barra 1', monto: 1_120_000, cantidad: 104 }, { nombre: 'Barra VIP', monto: 845_000, cantidad: 84 }],
  por_producto: [{ nombre: 'Fernet con Coca', cantidad: 96, monto: 1_440_000 }, { nombre: 'Cerveza', cantidad: 61, monto: 366_000 }, { nombre: 'Agua', cantidad: 31, monto: 159_000 }],
  por_hora: [3, 2, 1, 0].map((h, i) => ({ t: hour(h), monto: [210_000, 560_000, 790_000, 405_000][i], cantidad: [20, 54, 76, 38][i] })),
};
const BUYERS = Array.from({ length: 25 }, (_, i) => ({
  id: `ffffffff-0000-0000-0000-${String(i).padStart(12, '0')}`, code: `MC-${10421 + i}`, name: ['Lucía Fernández', 'Juan Pérez', 'Sofía Ramírez con un apellido largo', 'Martín López'][i % 4],
  dni: String(40123456 + i), email: `persona${i}@example.com`, phone: i % 3 ? `11 5555-${String(1000 + i)}` : null, at: hour(i), entradas: 1 + (i % 3), tipos: i % 5 ? 'General' : 'General, Entrada + Barra',
}));

const cors = { 'access-control-allow-origin': '*' };
const ok = (r: Route, body: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
async function rpc(page: Page, name: string, handler: (body: any) => unknown) {
  await page.route(new RegExp(`rest/v1/rpc/${name}$`), (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
    return ok(r, handler(r.request().postDataJSON()));
  });
}

async function asGuest(page: Page, context: import('@playwright/test').BrowserContext, view: Record<string, unknown>, calls: any[] = []) {
  await login(context, 'invitado');
  await install(page, { persona: 'invitado', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await rpc(page, 'guest_view', () => ({ event: EV, ...view }));
  await rpc(page, 'guest_buyers', (b) => { calls.push(b); const q = String(b.p_q ?? '').toLowerCase(); const rows = BUYERS.filter((x) => !q || `${x.name} ${x.dni} ${x.email}`.toLowerCase().includes(q)); return { total: q ? rows.length : 61, rows: rows.slice(0, 25) }; });
}

test('invitado sin nada prendido: estado vacío y ningún menú del equipo', async ({ page, context }) => {
  const asked: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/rest/v1/') && r.method() !== 'OPTIONS') asked.push(u.pathname.replace('/rest/v1/', '')); });
  await asGuest(page, context, { scopes: [] });
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Lo que podés ver' })).toBeVisible();
  await expect(page.getByText('Todavía no te dieron acceso a ningún dato de esta fecha.')).toBeVisible();
  await expect(page.getByText('Pedíselo a quien te invitó.', { exact: false })).toBeVisible();
  for (const name of ['Todas las ventas', 'Accesos del equipo', 'Compradores', 'Precios y entradas', 'Control de ingreso', 'Cobrar en barra']) await expect(page.getByRole('link', { name })).toHaveCount(0);
  // Pide solo su vista: ni compras, ni entradas, ni marcadores de sincronización.
  expect(asked).toContain('rpc/guest_view');
  for (const t of ['orders', 'tickets', 'bar_sales', 'rpc/sync_markers', 'audit_log', 'event_invitations']) expect(asked).not.toContain(t);
  await shot(page, 'invitado-vacio');
});

test('invitado con ventas: ve las cifras y no los compradores', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['ventas'], ventas: VENTAS });
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Lo que podés ver' })).toBeVisible();
  await expect(page.getByText('$4.812.500')).toBeVisible();
  await expect(page.getByText('Entradas vendidas')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ventas por pública' })).toContainText('Tomi Díaz');
  await expect(page.locator('#g-compradores')).toHaveCount(0);
  await expect(page.locator('#g-ingreso')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Todas las ventas' })).toHaveCount(0);
});

test('invitado con todo: ingreso, barra y compradores con buscador y páginas', async ({ page, context }) => {
  const calls: any[] = [];
  await asGuest(page, context, { scopes: ['ventas', 'ingreso', 'barra', 'compradores'], ventas: VENTAS, ingreso: INGRESO, barra: BARRA }, calls);
  await page.goto('/panel');
  await expect(page.locator('#g-ingreso')).toBeVisible();
  await expect(page.locator('#g-barra')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Compradores' }).getByRole('listitem')).toHaveCount(25);
  await expect(page.getByText('Página 1 de 3')).toBeVisible();
  await shot(page, 'invitado-datos');
  if (process.env.OUT) {
    // Tema claro del panel (solo para las capturas de revisión).
    await page.evaluate(() => localStorage.setItem('mc-panel-theme', 'light'));
    await page.reload();
    await expect(page.locator('#g-ventas')).toBeVisible();
    await page.screenshot({ path: `${process.env.OUT}/invitado-claro-${page.viewportSize()!.width}.png` });
    await page.evaluate(() => localStorage.removeItem('mc-panel-theme'));
    await page.reload();
  }
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect.poll(() => calls.at(-1)?.p_offset).toBe(25);
  await page.getByRole('searchbox').fill('40123457');
  await expect.poll(() => calls.at(-1)?.p_q).toBe('40123457');
  expect(calls.at(-1).p_offset).toBe(0);
  await expect(page.getByRole('list', { name: 'Compradores' }).getByRole('listitem')).toHaveCount(1);
});

test('el dueño invita como Invitado y prende y apaga lo que ve (compradores pide confirmar)', async ({ page, context }) => {
  const set: any[] = [];
  const invites: any[] = [];
  let scopes: string[] = ['ventas'];
  const guest = USERS.invitado;
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.route(/rest\/v1\/event_roles\?/, (r) => {
    if (r.request().method() !== 'GET' || new URL(r.request().url()).searchParams.get('select') === 'role') return r.fallback();
    return ok(r, [{ user_id: USERS.owner.id, event_id: EVENT, role: 'owner', active: true }, { user_id: guest.id, event_id: EVENT, role: 'invitado', active: true }]);
  });
  await page.route(/rest\/v1\/profiles\?/, (r) => ok(r, [
    { id: USERS.owner.id, name: USERS.owner.user_metadata.name, email: USERS.owner.email, dni: '30111222' },
    { id: guest.id, name: guest.user_metadata.name, email: guest.email, dni: '32111222' },
  ]));
  await page.route(/rest\/v1\/event_invitations/, (r) => {
    const m = r.request().method();
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (m === 'POST') { invites.push(r.request().postDataJSON()); return ok(r, [{ id: 'abababab-0000-0000-0000-000000000001', accepted_at: null }]); }
    return ok(r, []);
  });
  await rpc(page, 'owner_guest_list', () => [{ user_id: guest.id, name: guest.user_metadata.name, email: guest.email, active: true, scopes, updated_at: null }]);
  await rpc(page, 'owner_guest_set_scopes', (b) => { set.push(b); scopes = b.p_scopes; return b.p_scopes; });
  await page.goto('/panel/usuarios');
  await expect(page.getByRole('heading', { name: 'Accesos del equipo' })).toBeVisible();

  const list = page.getByRole('list', { name: `Qué puede ver ${guest.user_metadata.name}` });
  const sw = (label: string) => list.getByRole('switch', { name: `${label}: ${guest.user_metadata.name}` });
  await expect(sw('Ventas y plata')).toHaveAttribute('aria-checked', 'true');
  await expect(sw('Compradores')).toHaveAttribute('aria-checked', 'false');
  await sw('Ingreso').click();
  await expect.poll(() => set.length).toBe(1);
  expect(set[0]).toEqual({ p_event: EVENT, p_user: guest.id, p_scopes: ['ventas', 'ingreso'] });
  await expect(sw('Ingreso')).toHaveAttribute('aria-checked', 'true');
  await sw('Ventas y plata').click();
  await expect.poll(() => set.length).toBe(2);
  expect(set[1].p_scopes).toEqual(['ingreso']);

  // Compradores: son datos personales. Pide confirmar; si cancela, no se toca nada.
  await sw('Compradores').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('DNI');
  await shot(page, 'dueno-confirmar-compradores');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  expect(set.length).toBe(2);
  await expect(sw('Compradores')).toHaveAttribute('aria-checked', 'false');
  await sw('Compradores').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mostrar compradores' }).click();
  await expect.poll(() => set.length).toBe(3);
  expect(set[2].p_scopes).toEqual(['ingreso', 'compradores']);
  await expect(sw('Compradores')).toHaveAttribute('aria-checked', 'true');
  await list.scrollIntoViewIfNeeded();
  await shot(page, 'dueno-interruptores');

  // Invitar con el rol "Invitado" usa el flujo de siempre (una invitación con ese rol).
  await page.locator('#us-email').fill('nueva-socia@example.com');
  await page.getByRole('radio', { name: /Invitado/ }).check();
  await page.getByRole('button', { name: 'Dar acceso' }).click();
  await expect.poll(() => invites.length).toBe(1);
  expect(invites[0]).toMatchObject({ event_id: EVENT, email: 'nueva-socia@example.com', role: 'invitado', parent_id: null });
});
