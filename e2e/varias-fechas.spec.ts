import { test, expect, type Page } from '@playwright/test';
import { install, login } from './mock';

const E20 = 'd7138412-78d0-4091-831a-7864c674dc00';
const E27 = 'e7777777-0000-0000-0000-000000000027';
if (process.env.VW) test.use({ viewport: { width: Number(process.env.VW), height: 900 } });
const shot = (page: Page, name: string) => process.env.OUT ? page.screenshot({ path: `${process.env.OUT}/${name}.png`, fullPage: true }) : Promise.resolve();
const MINE = [
  { id: E20, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00Z', venue: 'Sucht', status: 'en_venta', cover: null, capacity: 400, roles: ['owner'], sold: 312, quota: 400 },
  { id: E27, name: 'Mala Costumbre', starts_at: '2026-11-28T02:00:00Z', venue: 'Sucht', status: 'borrador', cover: null, capacity: 400, roles: ['owner'], sold: 0, quota: 400 },
];

async function fechas(page: Page, created?: { body?: any }) {
  await page.route(/rest\/v1\/rpc\/my_events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(MINE) }));
  await page.route(/rest\/v1\/rpc\/owner_create_event/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (created) created.body = r.request().postDataJSON();
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(E27) });
  });
}

test('con dos fechas, el panel pregunta cuál y al elegir trabaja sobre esa', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await fechas(page);
  const headers: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/rest/v1/') && r.method() !== 'OPTIONS') headers.push(r.headers()['x-mc-evento'] ?? ''); });
  await page.goto('/panel');
  await expect(page).toHaveURL(/\/panel\/fechas$/);
  await expect(page.getByRole('heading', { name: '¿Qué fecha?' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sab 28\/11|Vie 27\/11/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Nueva fecha/ })).toBeVisible();
  await shot(page, `fechas-${page.viewportSize()!.width}`);
  await page.getByRole('button', { name: /27\/11/ }).click();
  await expect(page).toHaveURL(/\/panel$/);
  expect(await page.evaluate(() => localStorage.getItem('mc-fecha'))).toBe(E27);
  await expect.poll(() => headers.at(-1)).toBe(E27);
  await expect(page.locator('main#contenido h1')).toBeVisible();
  await shot(page, `panel-${page.viewportSize()!.width}`);
  // Ya eligió: al volver al panel no se le pregunta de nuevo.
  await page.goto('/panel/ventas');
  await expect(page).toHaveURL(/\/panel\/ventas$/);
});

test('nueva fecha: datos, qué copiar y crear', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const created: { body?: any } = {};
  await fechas(page, created);
  await page.goto('/panel/nueva-fecha');
  await expect(page.getByRole('heading', { name: 'Nueva fecha' })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByRole('alert')).toContainText('Elegí el día');
  await page.getByLabel('Día').fill('2026-11-27');
  await page.getByLabel('Hora de inicio').fill('23:00');
  await shot(page, `nueva-1-${page.viewportSize()!.width}`);
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByRole('heading', { name: 'Qué copiamos' })).toBeVisible();
  await page.getByRole('switch', { name: /Personas bloqueadas/ }).uncheck();
  await shot(page, `nueva-2-${page.viewportSize()!.width}`);
  await page.getByRole('button', { name: 'Crear fecha' }).click();
  await expect(page).toHaveURL(/\/panel\/estado$/);
  expect(created.body.p_data.starts_at).toBe('2026-11-28T02:00:00.000Z');
  expect(created.body.p_copy).toEqual({ entradas: true, barra: true, equipo: true, comisiones: true, bloqueados: false });
  expect(await page.evaluate(() => localStorage.getItem('mc-fecha'))).toBe(E27);
});

test('con una sola fecha, el dueño igual ve la tarjeta y "Nueva fecha"; el menú tiene "Cambiar de fecha"', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/rpc\/my_events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(MINE.slice(0, 1)) }));
  await page.goto('/panel');
  await expect(page).toHaveURL(/\/panel\/fechas$/);
  await expect(page.locator('.fecha-card button, button.fecha-card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Nueva fecha/ })).toBeVisible();
  await page.getByRole('button', { name: /20\/11/ }).click();
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.locator('main#contenido h1')).toBeVisible();
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (mobile) await page.getByRole('button', { name: 'Más' }).click();
  await (mobile ? page.locator('dialog[open]') : page.locator('aside')).getByRole('link', { name: 'Cambiar de fecha', exact: true }).click();
  await expect(page).toHaveURL(/\/panel\/fechas$/);
});

test('fecha en borrador: puesta en marcha en Inicio y en el menú, y abrir la venta incompleta pide confirmar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/events\?/, async (r) => {
    if (r.request().method() !== 'GET' || (new URL(r.request().url()).searchParams.get('select') ?? '').includes('(')) return r.fallback();
    const row = { id: E20, name: 'Mala Costumbre', starts_at: '2026-11-28T02:00:00.000Z', venue: 'Sucht', address: 'Av. Siempreviva 742', doors_open: '00:30', min_age: 18, capacity: 400, status: 'borrador', settings: {}, updated_at: new Date().toISOString() };
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([row]) });
  });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel');
  await expect(page.getByLabel('Venta de entradas').getByText('Borrador', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver la lista completa' })).toBeVisible();
  await shot(page, `borrador-inicio-${page.viewportSize()!.width}`);
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (mobile) await page.getByRole('button', { name: 'Más' }).click();
  await expect((mobile ? page.locator('dialog[open]') : page.locator('aside')).getByRole('link', { name: 'Puesta en marcha' })).toBeVisible();
  if (mobile) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abrir venta ahora' }).click();
  await expect(page.getByRole('dialog')).toContainText('La puesta en marcha no está terminada');
  await expect(page.getByRole('button', { name: 'Abrir igual' })).toBeVisible();
  await shot(page, `borrador-confirmar-${page.viewportSize()!.width}`);
});

test('la fecha elegida en el panel no cambia la web pública de ese celular', async ({ page, context }) => {
  await install(page, { latency: 20 });
  await page.addInitScript((id) => { localStorage.setItem('mc-fecha', id); localStorage.setItem('mc-fecha-elegida', '1'); }, E27);
  const asked: string[] = [];
  page.on('request', (r) => { const u = r.url(); if (u.includes('/rest/v1/events') && r.method() === 'GET') asked.push(u); });
  await page.goto('/');
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  expect(asked.every((u) => u.includes(E20) && !u.includes(E27))).toBe(true);
});

test('al entrar, "¿Qué fecha?" aparece sin recargar y sin mostrar antes el panel de otra fecha', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 60 });
  await fechas(page);
  let documents = 0;
  page.on('request', (r) => { if (r.resourceType() === 'document') documents++; });
  await page.addInitScript(() => {
    (window as any).__shellSeen = false;
    new MutationObserver(() => { if (document.querySelector('.panel-sidebar, .panel-mobile-header')) (window as any).__shellSeen = true; })
      .observe(document.documentElement, { childList: true, subtree: true });
  });
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: '¿Qué fecha?' })).toBeVisible();
  expect(documents).toBe(1);
  expect(await page.evaluate(() => (window as any).__shellSeen)).toBe(false);
});

test('fecha sin barra: no aparece nada de barra en el panel y la app de barra lo explica', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await page.route(/rest\/v1\/events\?/, async (r) => {
    if (r.request().method() !== 'GET' || (new URL(r.request().url()).searchParams.get('select') ?? '').includes('(')) return r.fallback();
    const row = { id: E20, name: 'Mala Costumbre', starts_at: '2026-11-28T02:00:00.000Z', venue: 'Vinicius', address: 'Av. Siempreviva 742', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', settings: { bar_enabled: false }, updated_at: new Date().toISOString() };
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([row]) });
  });
  await page.route(/rest\/v1\/rpc\/my_events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ ...MINE[0], venue: 'Vinicius', bar: false, door: true }]) }));
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel');
  await expect(page.locator('main#contenido h1')).toBeVisible();
  await expect(page.getByText('Saldo de barra vendido')).toHaveCount(0);
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (mobile) await page.getByRole('button', { name: 'Más' }).click();
  const menu = mobile ? page.locator('dialog[open]') : page.locator('aside');
  await expect(menu.getByRole('link', { name: 'Datos del evento' })).toBeVisible();
  await expect(menu.getByRole('link', { name: /Carta de la barra|Control de barra|Cobrar en barra/ })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Control de ingreso' })).toHaveCount(1);
  await shot(page, `sin-barra-menu-${page.viewportSize()!.width}`);
  await page.goto('/panel/evento');
  await expect(page.getByRole('switch', { name: /^Barra/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /^Puerta/ })).toBeChecked();
  await page.goto('/staff/barra');
  await expect(page.getByRole('heading', { name: 'En esta fecha la barra la maneja el lugar' })).toBeVisible();
  await shot(page, `sin-barra-staff-${page.viewportSize()!.width}`);
});

test('el dueño muestra u oculta una fecha en la web desde el menú ⋯ de ¿Qué fecha?', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await fechas(page);
  let body: Record<string, unknown> | null = null;
  await page.route(/rest\/v1\/rpc\/owner_set_web_visible/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    body = r.request().postDataJSON();
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: 'null' });
  });
  await page.goto('/panel/fechas');
  await page.getByRole('button', { name: /Opciones de Mala Costumbre/ }).first().click();
  await page.getByRole('menuitem', { name: /Ocultar de la web/ }).click();
  await expect.poll(() => body).toEqual({ p_event: E20, p_visible: false });
  await expect(page.getByText('Oculta en la web')).toBeVisible();
  await page.getByRole('button', { name: /Opciones de Mala Costumbre/ }).first().click();
  await expect(page.getByRole('menuitem', { name: /Mostrar en la web/ })).toBeEnabled();
  await shot(page, 'fechas-menu');
  await page.keyboard.press('Escape');
  // La fecha en borrador no se puede mostrar: aparece al abrir la venta.
  await page.getByRole('button', { name: /Opciones de Mala Costumbre/ }).nth(1).click();
  await expect(page.getByRole('menuitem')).toBeDisabled();
});
