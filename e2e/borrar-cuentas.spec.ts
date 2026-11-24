import { expect, test, type Page, type Route } from '@playwright/test';
import { EVENT, install, login, USERS } from './mock';

// Quitar del equipo, Borrar cuenta (panel) y Borrar mi cuenta (Mi cuenta), con Supabase simulado.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const ok = (r: Route, body: unknown, status = 200) => r.request().method() === 'OPTIONS'
  ? r.fulfill({ status: 204, headers: cors })
  : r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const OUT = process.env.SHOTS || '/tmp/mc-borrar-cuentas';

const PUERTA = { id: '55555555-5555-5555-5555-555555555555', name: 'Pablo Puerta', email: 'pablo@example.com' };
const SOCIA = { id: '66666666-6666-6666-6666-666666666666', name: 'Sofía Dueña', email: 'sofia@example.com' };

function deletable(page: Page, byUser: Record<string, unknown>, asked: string[] = []) {
  return page.route(/rpc\/owner_account_deletable$/, (r) => {
    if (r.request().method() === 'OPTIONS') return ok(r, null);
    const id = r.request().postDataJSON().p_user as string;
    asked.push(id);
    return ok(r, byUser[id] ?? { deletable: true, reasons: [] });
  });
}

async function team(page: Page) {
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.route(/rest\/v1\/event_roles\?/, (r) => {
    if (r.request().method() !== 'GET' || new URL(r.request().url()).searchParams.get('select') === 'role') return r.fallback();
    return ok(r, [
      { user_id: USERS.owner.id, event_id: EVENT, role: 'owner', active: true },
      { user_id: SOCIA.id, event_id: EVENT, role: 'owner', active: true },
      { user_id: PUERTA.id, event_id: EVENT, role: 'puerta', active: true },
    ]);
  });
  await page.route(/rest\/v1\/profiles\?/, (r) => ok(r, [
    { id: USERS.owner.id, name: USERS.owner.user_metadata.name, email: USERS.owner.email, dni: '30111222' },
    { id: SOCIA.id, name: SOCIA.name, email: SOCIA.email, dni: '30999888' },
    { id: PUERTA.id, name: PUERTA.name, email: PUERTA.email, dni: '35111222' },
  ]));
}

for (const width of [390, 1440]) {
  test(`quitar del equipo borra el rol de esta fecha (${width})`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    await team(page);
    await deletable(page, { [SOCIA.id]: { deletable: false, reasons: [{ code: 'dueno', text: 'Es dueño de una fecha: primero hay que sacarle ese rol.' }] } });
    const removed: unknown[] = [];
    await page.route(/rpc\/owner_remove_team_member$/, (r) => { if (r.request().method() === 'POST') removed.push(r.request().postDataJSON()); return ok(r, { roles: ['puerta'] }); });
    await page.goto('/panel/usuarios');
    const row = page.locator('li').filter({ hasText: PUERTA.email }).first();
    await row.getByRole('button', { name: 'Ajustes' }).click();
    await expect(row.getByRole('button', { name: 'Borrar cuenta' })).toBeEnabled();
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/usuarios-ajustes-${width}.png`, fullPage: true });
    await row.getByRole('button', { name: 'Quitar del equipo' }).click();
    const dialog = page.getByRole('dialog', { name: `¿Quitar a ${PUERTA.name} del equipo?` });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: `${OUT}/usuarios-quitar-${width}.png` });
    await dialog.getByRole('button', { name: 'Quitar del equipo' }).click();
    await expect.poll(() => removed).toEqual([{ p_event: EVENT, p_user: PUERTA.id }]);

    // Otro dueño: "Borrar cuenta" apagado, con el motivo
    const owner = page.locator('li').filter({ hasText: SOCIA.email }).first();
    await owner.getByRole('button', { name: 'Ajustes' }).click();
    await expect(owner.getByRole('button', { name: 'Borrar cuenta' })).toBeDisabled();
    await expect(owner.getByText('No se puede borrar: Es dueño de una fecha')).toBeVisible();
  });

  test(`borrar cuenta pide escribir su mail y queda apagada para un dueño (${width})`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
    const lucia = USERS.cliente;
    await page.route(/rpc\/registered_users$/, (r) => ok(r, [
      { id: lucia.id, nombre: lucia.user_metadata.name, email: lucia.email, dni: '40123456', alta: '2026-11-01T10:00:00Z', compras: 1, gastado: 39000, entradas: 2, roles: [] },
      { id: SOCIA.id, nombre: SOCIA.name, email: SOCIA.email, alta: '2026-10-01T10:00:00Z', roles: ['owner'] },
      { id: '00000000-0000-0000-0000-00000000dead', nombre: 'Cuenta eliminada', email: 'cuenta-eliminada@invalid', alta: '2026-11-23T10:00:00Z', roles: [] },
    ]));
    await deletable(page, { [SOCIA.id]: { deletable: false, reasons: [{ code: 'dueno', text: 'Es dueño de una fecha: primero hay que sacarle ese rol.' }] } });
    const calls: unknown[] = [];
    await page.route(/functions\/v1\/borrar-cuenta$/, (r) => { if (r.request().method() === 'POST') calls.push(r.request().postDataJSON()); return ok(r, { ok: true }); });
    await page.goto('/panel/personas');
    await expect(page.getByText('Cuenta eliminada')).toHaveCount(0);

    await page.getByRole('button', { name: new RegExp(SOCIA.name) }).click();
    await expect(page.getByRole('button', { name: 'Borrar cuenta' })).toBeDisabled();
    await expect(page.getByText('No se puede borrar: Es dueño de una fecha')).toBeVisible();
    await page.screenshot({ path: `${OUT}/personas-duena-${width}.png`, fullPage: true });

    await page.getByRole('button', { name: new RegExp(lucia.user_metadata.name) }).click();
    await page.getByRole('button', { name: 'Borrar cuenta' }).click();
    const dialog = page.getByRole('dialog', { name: `¿Borrar la cuenta de ${lucia.user_metadata.name}?` });
    await expect(dialog).toContainText('Sus compras y entradas quedan guardadas, sin su nombre');
    const confirm = dialog.getByRole('button', { name: 'Borrar para siempre' });
    await dialog.getByRole('textbox').fill('lucia@otro.com');
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('textbox').fill(' Lucia@Example.com ');
    await expect(confirm).toBeEnabled();
    await page.screenshot({ path: `${OUT}/personas-borrar-${width}.png` });
    await confirm.click();
    await expect.poll(() => calls).toEqual([{ user_id: lucia.id, confirm: lucia.email, event_id: EVENT }]);
  });

  test(`borrar mi cuenta en Mi cuenta llama a la función con mi mail (${width})`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(context, 'cliente');
    await install(page, { persona: 'cliente', latency: 0 });
    await deletable(page, {});
    const calls: unknown[] = [];
    await page.route(/functions\/v1\/borrar-cuenta$/, (r) => { if (r.request().method() === 'POST') calls.push(r.request().postDataJSON()); return ok(r, { ok: true, self: true }); });
    await page.goto('/mi-cuenta#datos');
    const link = page.getByRole('button', { name: 'Borrar mi cuenta' });
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/mi-cuenta-datos-${width}.png`, fullPage: true });
    await link.click();
    const dialog = page.getByRole('dialog', { name: '¿Borrar tu cuenta?' });
    await dialog.getByRole('textbox').fill(USERS.cliente.email);
    await page.screenshot({ path: `${OUT}/mi-cuenta-borrar-${width}.png` });
    await dialog.getByRole('button', { name: 'Borrar para siempre' }).click();
    await expect.poll(() => calls).toEqual([{ confirm: USERS.cliente.email, event_id: EVENT }]);
    await page.waitForURL(/cuenta=borrada/);
  });
}

test('con entradas para una fecha que no pasó, Mi cuenta explica por qué no se puede borrar', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 0 });
  await deletable(page, { [USERS.cliente.id]: { deletable: false, reasons: [{ code: 'entradas', text: 'Tiene entradas para una fecha que todavía no pasó.' }] } });
  let called = false;
  await page.route(/functions\/v1\/borrar-cuenta$/, (r) => { called = true; return ok(r, { ok: true }); });
  await page.goto('/mi-cuenta#datos');
  await page.getByRole('button', { name: 'Borrar mi cuenta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Todavía no podés borrar tu cuenta' });
  await expect(dialog).toContainText('Tenés entradas para una fecha que todavía no pasó');
  await page.screenshot({ path: `${OUT}/mi-cuenta-no-se-puede-390.png` });
  await dialog.getByRole('button', { name: 'Entendido' }).click();
  expect(called).toBe(false);
});
