import { test, expect, type Page, type Route } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID as E20 } from './fixtures/ids';

// F6.4 · Lugares guardados: guardar el lugar de una fecha y crear una fecha nueva que nace con sus entradas y su plano.
const E27 = 'e7777777-0000-0000-0000-000000000027';
const V1 = 'a1111111-0000-0000-0000-000000000001';
const dayFromNow = (d: number) => new Date(Math.floor(Date.now() / 864e5) * 864e5 + d * 864e5 + 2 * 3600e3).toISOString();
const nightDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(Date.parse(iso) - 8 * 3600e3));
const MINE = [{ id: E20, name: 'Mala Costumbre', starts_at: dayFromNow(1), venue: 'Sucht', status: 'en_venta', cover: null, capacity: 400, roles: ['owner'], sold: 0, quota: 400, revenue: 0, inside: 0 }];
const VENUES = [{ id: V1, name: 'Castelar', address: 'Av. Rivadavia 20000', capacity: 650, types: 4, mesas: 7, plan: true, updated_at: '2026-12-09T12:00:00Z' }];

type Calls = Record<string, any[]>;
/** Responde una función de la base y anota con qué se la llamó. */
async function rpc(page: Page, fn: string, calls: Calls, reply: (body: any) => { status?: number; body: unknown }) {
  calls[fn] = [];
  await page.route(new RegExp(`rest/v1/rpc/${fn}(\\?|$)`), (r: Route) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const body = r.request().postDataJSON();
    calls[fn].push(body);
    const out = reply(body);
    return r.fulfill({ status: out.status ?? 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out.body) });
  });
}

async function nuevaDesdeLugar(page: Page) {
  await page.goto('/panel/nueva-fecha');
  await expect(page.getByRole('heading', { name: 'Nueva fecha' })).toBeVisible();
  await page.getByLabel('Lugar guardado').selectOption(V1);
  // Completa lugar, dirección y aforo.
  await expect(page.getByLabel('Lugar', { exact: true })).toHaveValue('Castelar');
  await expect(page.getByRole('textbox', { name: /^Dirección/ })).toHaveValue('Av. Rivadavia 20000');
  await expect(page.getByRole('spinbutton', { name: /^Aforo/ })).toHaveValue('650');
  await page.getByLabel('Día').fill(nightDay(dayFromNow(10)));
  await page.getByLabel('Hora de inicio').fill('23:00');
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByRole('heading', { name: 'Qué copiamos' })).toBeVisible();
  // Las entradas salen del lugar: "Entradas y precios" de la otra fecha no aparece mientras esté prendido.
  await expect(page.getByRole('switch', { name: /Entradas, precios y plano de Castelar/ })).toBeChecked();
  await expect(page.getByRole('switch', { name: /^Entradas y precios/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Crear fecha' }).click();
}

test('nueva fecha desde un lugar guardado: nace con sus entradas y plano', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = {};
  await rpc(page, 'my_events', calls, () => ({ body: MINE }));
  await rpc(page, 'owner_venues', calls, () => ({ body: VENUES }));
  await rpc(page, 'owner_create_event', calls, () => ({ body: E27 }));
  await rpc(page, 'owner_apply_venue', calls, () => ({ body: null }));
  await nuevaDesdeLugar(page);
  await expect(page).toHaveURL(/\/panel\/estado$/);
  expect(calls.owner_create_event[0].p_copy.entradas).toBe(false);
  expect(calls.owner_create_event[0].p_data.venue).toBe('Castelar');
  expect(calls.owner_apply_venue).toEqual([{ p_event: E27, p_venue: V1 }]);
});

test('nueva fecha: si el lugar no se puede cargar, avisa y deja ir a la fecha creada', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = {};
  await rpc(page, 'my_events', calls, () => ({ body: MINE }));
  await rpc(page, 'owner_venues', calls, () => ({ body: VENUES }));
  await rpc(page, 'owner_create_event', calls, () => ({ body: E27 }));
  await rpc(page, 'owner_apply_venue', calls, () => ({ status: 400, body: { code: '22023', message: 'La fecha ya tiene entradas.' } }));
  await nuevaDesdeLugar(page);
  await expect(page.getByRole('alert')).toContainText('La fecha se creó');
  await expect(page.getByRole('button', { name: 'Crear fecha' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ir a la fecha nueva' }).click();
  await expect(page).toHaveURL(/\/panel\/evento$/);
  expect(await page.evaluate(() => localStorage.getItem('mc-fecha'))).toBe(E27);
});

test('sin lugares guardados, Nueva fecha queda como siempre', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = {};
  await rpc(page, 'my_events', calls, () => ({ body: MINE }));
  await rpc(page, 'owner_venues', calls, () => ({ body: [] }));
  await page.goto('/panel/nueva-fecha');
  await expect(page.getByRole('heading', { name: 'Nueva fecha' })).toBeVisible();
  await expect.poll(() => calls.owner_venues.length).toBeGreaterThan(0);
  await expect(page.getByLabel('Lugar guardado')).toHaveCount(0);
});

test('Datos del evento: guardar el lugar de la fecha, actualizarlo y borrarlo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = {};
  let list: typeof VENUES = [];
  await rpc(page, 'owner_venues', calls, () => ({ body: list }));
  await rpc(page, 'owner_save_venue', calls, (b) => { list = [{ ...VENUES[0], name: b.p_name }]; return { body: V1 }; });
  await rpc(page, 'owner_delete_venue', calls, () => { list = []; return { body: null }; });
  await page.goto('/panel/evento');
  const card = page.locator('section, div').filter({ has: page.getByRole('heading', { name: 'Lugar guardado' }) }).last();
  await card.scrollIntoViewIfNeeded();
  const name = page.getByLabel('Nombre del lugar');
  await name.fill('Castelar');
  await page.getByRole('button', { name: 'Guardar este lugar' }).click();
  await expect(page.getByRole('list', { name: 'Lugares guardados' })).toContainText('4 entradas · 7 mesas · plano · aforo 650');
  expect(calls.owner_save_venue[0]).toEqual({ p_event: E20, p_name: 'Castelar' });
  // Mismo nombre (sin importar mayúsculas): pide confirmar que se reemplaza.
  await name.fill('castelar');
  await page.getByRole('button', { name: 'Guardar este lugar' }).click();
  await expect(page.getByRole('dialog')).toContainText('Ya hay un lugar guardado con ese nombre');
  await page.getByRole('dialog').getByRole('button', { name: 'Actualizar' }).click();
  await expect.poll(() => calls.owner_save_venue.length).toBe(2);
  // Borrar pide confirmar y no toca la fecha.
  await page.getByRole('button', { name: /Borrar castelar/i }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByRole('list', { name: 'Lugares guardados' })).toHaveCount(0);
  expect(calls.owner_delete_venue).toEqual([{ p_venue: V1 }]);
});
