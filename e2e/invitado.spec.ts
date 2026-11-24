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

const ALL_DETAILS = ['ventas_plata', 'ingreso_hora', 'ingreso_puertas', 'barra_plata', 'barra_pagos', 'barra_productos', 'barra_detalle', 'comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel'];
/** Lo mismo que manda la base sin "Plata": ninguna clave de monto, en ningún nivel. */
const sinPlata = (o: any): any => Array.isArray(o) ? o.map(sinPlata)
  : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !['recaudado', 'por_fuera', 'devuelto', 'monto'].includes(k)).map(([k, v]) => [k, sinPlata(v)])) : o;
const FIELD_OF: Record<string, string> = { comp_nombre: 'name', comp_dni: 'dni', comp_mail: 'email', comp_tel: 'phone' };

const cors = { 'access-control-allow-origin': '*' };
const ok = (r: Route, body: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
async function rpc(page: Page, name: string, handler: (body: any) => unknown, delay = 0) {
  await page.route(new RegExp(`rest/v1/rpc/${name}$`), async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
    if (delay) await new Promise((res) => setTimeout(res, delay));
    return ok(r, handler(r.request().postDataJSON()));
  });
}

async function asGuest(page: Page, context: import('@playwright/test').BrowserContext, view: Record<string, unknown>, calls: any[] = []) {
  await login(context, 'invitado');
  await install(page, { persona: 'invitado', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await rpc(page, 'guest_view', () => ({ event: EV, details: [], ...view }));
  // Como la base: solo manda (y solo busca en) los datos personales prendidos, más el código de compra.
  const details = (view.details as string[] | undefined) ?? [];
  const fields = ['name', 'dni', 'email', 'phone'].filter((f) => details.some((d) => FIELD_OF[d] === f));
  await rpc(page, 'guest_buyers', (b) => {
    calls.push(b);
    const q = String(b.p_q ?? '').toLowerCase();
    const rows = BUYERS.filter((x: any) => !q || [x.code, ...fields.map((f) => x[f])].join(' ').toLowerCase().includes(q));
    const out = rows.slice(0, 25).map((x: any) => Object.fromEntries(Object.entries(x).filter(([k]) => !['name', 'dni', 'email', 'phone'].includes(k) || fields.includes(k))));
    return { total: q ? rows.length : 61, fields, rows: out };
  });
}

test('invitado sin nada prendido: estado vacío y ningún menú del equipo', async ({ page, context }) => {
  const asked: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/rest/v1/') && r.method() !== 'OPTIONS') asked.push(u.pathname.replace('/rest/v1/', '')); });
  await asGuest(page, context, { scopes: [] });
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Lo que podés ver' })).toBeVisible();
  await expect(page.getByText('Todavía no te habilitaron ningún dato de esta fecha')).toBeVisible();
  // Nada que no pueda usar: ni buscador de secciones.
  await expect(page.getByRole('button', { name: 'Buscar sección' })).toHaveCount(0);
  await expect(page.getByText('Pedíselo a quien te invitó.', { exact: false })).toBeVisible();
  for (const name of ['Todas las ventas', 'Accesos del equipo', 'Compradores', 'Precios y entradas', 'Control de ingreso', 'Cobrar en barra']) await expect(page.getByRole('link', { name })).toHaveCount(0);
  // Pide solo su vista: ni compras, ni entradas, ni marcadores de sincronización.
  expect(asked).toContain('rpc/guest_view');
  for (const t of ['orders', 'tickets', 'bar_sales', 'rpc/sync_markers', 'audit_log', 'event_invitations']) expect(asked).not.toContain(t);
  await shot(page, 'invitado-vacio');
});

test('invitado con ventas sin plata: solo cantidades, ningún signo $', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['ventas', 'ingreso', 'barra'], details: [], ventas: sinPlata(VENTAS),
    ingreso: { vendidas: 318, adentro: 204, capacidad: 400, entraron: 204, ultimos_15: 18, primera: hour(4), ultima: hour(0) }, barra: { ventas: 188, anuladas: 2 } });
  await page.goto('/panel');
  await expect(page.locator('#g-ventas')).toBeVisible();
  await expect(page.getByText('Entradas vendidas', { exact: true })).toBeVisible();
  await expect(page.getByText('Recaudado')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Ventas por pública' })).toContainText('Tomi Díaz');
  await expect(page.getByRole('list', { name: 'Ventas por pública' })).toContainText('61 compras');
  await expect(page.getByRole('list', { name: 'Ventas por tipo de entrada' })).toContainText('248 vendidas');
  // Ingreso y barra solo con su total: sin gráfico por hora, sin puertas, sin montos.
  await expect(page.locator('#g-ingreso')).toBeVisible();
  await expect(page.getByText('Ingresos por hora')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Ingresos por puerta' })).toHaveCount(0);
  await expect(page.getByText('Ventas en la barra')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('$');
  await expect(page.locator('#g-compradores')).toHaveCount(0);
  await shot(page, 'invitado-sin-plata');
});

test('invitado con ventas y plata: ve los montos y no los compradores', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['ventas'], details: ['ventas_plata'], ventas: VENTAS });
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
  await asGuest(page, context, { scopes: ['ventas', 'ingreso', 'barra', 'compradores'], details: ALL_DETAILS, ventas: VENTAS, ingreso: INGRESO, barra: BARRA }, calls);
  await page.goto('/panel');
  await expect(page.locator('#g-ingreso')).toBeVisible();
  await expect(page.locator('#g-barra')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ingresos por puerta' })).toBeVisible();
  await expect(page.getByText('$640.000')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Compradores' }).getByRole('listitem')).toHaveCount(25);
  await expect(page.getByRole('list', { name: 'Compradores' })).toContainText('DNI');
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

test('invitado con compradores sin DNI: no hay columna DNI y el buscador no lo ofrece', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['compradores'], details: ['comp_nombre'] });
  await page.goto('/panel');
  const list = page.getByRole('list', { name: 'Compradores' });
  await expect(list.getByRole('listitem')).toHaveCount(25);
  await expect(list).toContainText('Lucía Fernández');
  await expect(list).toContainText('MC-10421');
  await expect(list).not.toContainText('DNI');
  await expect(list).not.toContainText('40123456');
  await expect(list).not.toContainText('@example.com');
  await expect(list.getByRole('link')).toHaveCount(0);
  await expect(page.getByText('Por nombre o código de compra.', { exact: false })).toBeVisible();
  await shot(page, 'invitado-compradores-sin-dni');
});

test('invitado con compradores sin ningún dato personal: cada compra por su código', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['compradores'], details: [] });
  await page.goto('/panel');
  const list = page.getByRole('list', { name: 'Compradores' });
  await expect(list.getByRole('listitem').first()).toContainText('Compra MC-10421');
  await expect(list).not.toContainText('Lucía');
  await expect(page.getByText('Por código de compra.', { exact: true })).toBeVisible();
  await expect(page.getByText('Datos personales: usalos solo')).toHaveCount(0);
});

test('el dueño prende bloques y detalles: anidados, deshabilitados sin el principal, confirma lo personal', async ({ page, context }) => {
  const set: any[] = [];
  const invites: any[] = [];
  let state = { scopes: ['ventas'], details: [] as string[] };
  let listCalls = 0;
  const guest = USERS.invitado;
  const name = guest.user_metadata.name;
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.route(/rest\/v1\/event_roles\?/, (r) => {
    if (r.request().method() !== 'GET' || new URL(r.request().url()).searchParams.get('select') === 'role') return r.fallback();
    return ok(r, [{ user_id: USERS.owner.id, event_id: EVENT, role: 'owner', active: true }, { user_id: guest.id, event_id: EVENT, role: 'invitado', active: true }]);
  });
  await page.route(/rest\/v1\/profiles\?/, (r) => ok(r, [
    { id: USERS.owner.id, name: USERS.owner.user_metadata.name, email: USERS.owner.email, dni: '30111222' },
    { id: guest.id, name, email: guest.email, dni: '32111222' },
  ]));
  await page.route(/rest\/v1\/event_invitations/, (r) => {
    const m = r.request().method();
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (m === 'POST') { invites.push(r.request().postDataJSON()); return ok(r, [{ id: 'abababab-0000-0000-0000-000000000001', accepted_at: null }]); }
    return ok(r, []);
  });
  // La lista tarda en llegar: mientras tanto no se puede tocar nada, y al llegar se muestra lo de la base.
  await rpc(page, 'owner_guest_list', () => { listCalls++; return [{ user_id: guest.id, name, email: guest.email, active: true, ...state, updated_at: `2026-11-23T10:00:0${listCalls}Z` }]; }, 600);
  await rpc(page, 'owner_guest_set_access', (b) => { set.push(b); state = { scopes: b.p_scopes, details: b.p_details }; return state; });
  await page.goto('/panel/usuarios');
  await expect(page.getByRole('heading', { name: 'Accesos del equipo' })).toBeVisible();

  const list = page.getByRole('list', { name: `Qué puede ver ${name}` });
  const main = (label: string) => list.getByRole('switch', { name: `${label}: ${name}`, exact: true });
  const det = (label: string, block: string) => list.getByRole('switch', { name: `${label} (${block}): ${name}` });
  await expect(main('Ventas')).toHaveAttribute('aria-checked', 'true');
  await expect(main('Ventas')).toBeEnabled();
  // Con su principal prendido, el detalle se puede tocar; sin el principal, no.
  await expect(det('Plata', 'Ventas')).toBeEnabled();
  await expect(det('Plata', 'Ventas')).toHaveAttribute('aria-checked', 'false');
  for (const [label, block] of [['Por hora', 'Ingreso'], ['Por puerta y rechazos', 'Ingreso'], ['Plata', 'Barra'], ['Cómo se pagó', 'Barra'], ['DNI', 'Compradores']])
    await expect(det(label, block)).toBeDisabled();
  await expect(list.getByText('Prendé Ingreso para sumarle detalles.')).toBeVisible();

  await main('Ingreso').click();
  await expect.poll(() => set.length).toBe(1);
  expect(set[0]).toEqual({ p_event: EVENT, p_user: guest.id, p_scopes: ['ventas', 'ingreso'], p_details: [] });
  await expect(main('Ingreso')).toHaveAttribute('aria-checked', 'true');
  const before = listCalls;
  await det('Por hora', 'Ingreso').click();
  await expect.poll(() => set.length).toBe(2);
  expect(set[1]).toMatchObject({ p_scopes: ['ventas', 'ingreso'], p_details: ['ingreso_hora'] });
  // Después de guardar vuelve a pedir la lista a la base (no se queda con una copia vieja).
  await expect.poll(() => listCalls).toBeGreaterThan(before);
  await expect(det('Por hora', 'Ingreso')).toHaveAttribute('aria-checked', 'true');

  // Barra: "Cómo se pagó" necesita la plata de la barra.
  await main('Barra').click();
  await expect.poll(() => set.length).toBe(3);
  await expect(det('Cómo se pagó', 'Barra')).toBeDisabled();
  await expect(list.getByText('Necesita ver la plata de la barra.')).toBeVisible();
  await det('Plata', 'Barra').click();
  await expect.poll(() => set.length).toBe(4);
  await expect(det('Cómo se pagó', 'Barra')).toBeEnabled();
  await det('Cómo se pagó', 'Barra').click();
  await expect.poll(() => set.length).toBe(5);
  expect(set[4].p_details).toEqual(['ingreso_hora', 'barra_plata', 'barra_pagos']);
  // Apagar la plata apaga también cómo se pagó.
  await det('Plata', 'Barra').click();
  await expect.poll(() => set.length).toBe(6);
  expect(set[5].p_details).toEqual(['ingreso_hora']);

  // Compradores: el principal no muestra datos personales; cada dato personal pide confirmar.
  await main('Compradores').click();
  await expect.poll(() => set.length).toBe(7);
  expect(set[6].p_scopes).toEqual(['ventas', 'ingreso', 'barra', 'compradores']);
  await det('DNI', 'Compradores').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('el DNI');
  await shot(page, 'dueno-confirmar-dni');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  expect(set.length).toBe(7);
  await expect(det('DNI', 'Compradores')).toHaveAttribute('aria-checked', 'false');
  await det('DNI', 'Compradores').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mostrar el DNI' }).click();
  await expect.poll(() => set.length).toBe(8);
  expect(set[7]).toEqual({ p_event: EVENT, p_user: guest.id, p_scopes: ['ventas', 'ingreso', 'barra', 'compradores'], p_details: ['ingreso_hora', 'comp_dni'] });
  await expect(det('DNI', 'Compradores')).toHaveAttribute('aria-checked', 'true');
  // "Así lo ve": el dueño lee en una frase qué ve el invitado.
  await expect(page.getByText(/Así lo ve Carla:/)).toBeVisible();
  await expect(page.getByText(/los compradores con DNI/)).toBeVisible();
  await list.scrollIntoViewIfNeeded();
  await shot(page, 'dueno-interruptores');

  // Apagar un bloque apaga sus detalles (y los deja deshabilitados).
  await main('Ingreso').click();
  await expect.poll(() => set.length).toBe(9);
  expect(set[8].p_details).toEqual(['comp_dni']);
  await expect(det('Por hora', 'Ingreso')).toBeDisabled();
  await expect(det('Por hora', 'Ingreso')).toHaveAttribute('aria-checked', 'false');

  // Invitar con el rol "Invitado" usa el flujo de siempre (una invitación con ese rol).
  await page.locator('#us-email').fill('nueva-socia@example.com');
  await page.getByRole('radio', { name: /Invitado/ }).check();
  await page.getByRole('button', { name: 'Dar acceso' }).click();
  await expect.poll(() => invites.length).toBe(1);
  expect(invites[0]).toMatchObject({ event_id: EVENT, email: 'nueva-socia@example.com', role: 'invitado', parent_id: null });
});

test('invitado: si le sacan el acceso con la pantalla abierta, se borran los datos y se explica qué hacer', async ({ page, context }) => {
  let calls = 0;
  await login(context, 'invitado');
  await install(page, { persona: 'invitado', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.route(/rest\/v1\/rpc\/guest_view$/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
    return calls++ === 0 ? ok(r, { event: EV, scopes: ['ventas'], details: [], ventas: sinPlata(VENTAS) })
      : r.fulfill({ status: 403, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: '42501', message: 'No tenés acceso a esta fecha.' }) });
  });
  await page.goto('/panel');
  await expect(page.locator('#g-ventas')).toBeVisible();
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.getByText('No tenés acceso a esta fecha', { exact: true })).toBeVisible();
  await expect(page.locator('#g-ventas')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver mis fechas' })).toHaveAttribute('href', '/panel/fechas');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
});

test('invitado sin señal: lo dice y ofrece reintentar', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['ventas'] });
  await page.route(/rest\/v1\/rpc\/guest_view$/, (r) => r.abort('internetdisconnected'));
  await page.goto('/panel');
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('invitado antes de la noche: un aviso por bloque, sin ceros ni gráficos vacíos', async ({ page, context }) => {
  await asGuest(page, context, { scopes: ['ventas', 'ingreso', 'barra'], details: ['ventas_plata', 'ingreso_hora', 'barra_plata', 'barra_productos'],
    ventas: { recaudado: 0, por_fuera: 0, devuelto: 0, compras: 0, vendidas: 0, cupo: 400, ultima: null, por_dia: [], por_tipo: [], por_publica: [] },
    ingreso: { vendidas: 0, adentro: 0, capacidad: 400, entraron: 0, ultimos_15: 0, primera: null, ultima: null, por_hora: [] },
    barra: { total: 0, ventas: 0, anuladas: 0, por_producto: [] } });
  await page.goto('/panel');
  await expect(page.getByText('Todavía no hay ventas', { exact: true })).toBeVisible();
  await expect(page.getByText('Todavía no empezó el ingreso')).toBeVisible();
  await expect(page.getByText('Todavía no se vendió nada en la barra', { exact: true })).toBeVisible();
  await expect(page.getByText('Ingresos por hora')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Por tipo de entrada' })).toHaveCount(0);
  await expect(page.getByText('de 400 en total')).toBeVisible();
});

test('un mail sin acceso al panel ve con qué mail entró y qué hacer', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Este mail no tiene acceso al panel' })).toBeVisible();
  await expect(page.getByText('lucia@example.com')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ingresar con otro mail' })).toBeVisible();
});
