import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });

for (const width of [390, 1440]) for (const theme of ['dark', 'light']) test(`el cobro externo suma una vez en el inicio (${width}, ${theme})`, async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.addInitScript(theme => localStorage.setItem('mc-panel-theme', theme), theme);
  await realCatalog(page, TYPES.map(t => t.name === 'RAKATA' ? { ...t, sold_outside: true } : t));
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let sale: any = null;
  await page.route(/rpc\/outside_sales_list$/, r => r.fulfill(json(sale ? [sale] : [])));
  await page.route(/rpc\/record_outside_sale$/, r => {
    const body = r.request().postDataJSON();
    expect(body.p_method).toBe('otro');
    sale = { id: 'external-1', ticket_type_id: body.p_type, amount: body.p_amount, pay_method: body.p_method, created_at: new Date().toISOString() };
    return r.fulfill(json(sale.id));
  });
  await page.goto('/panel/transacciones?seccion=fuera');
  await expect(page.getByRole('tab', { name: 'Vendidas por fuera' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Registrar cobro' }).click();
  await page.locator('#outside-amount').fill('250000');
  await page.screenshot({ path: `/tmp/mc-cobro-form-${width}-${theme}.png` });
  await page.getByRole('button', { name: 'Guardar cobro', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar cobro' })).toBeVisible();
  await page.screenshot({ path: `/tmp/mc-cobro-externo-${width}-${theme}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Editar cobro' }).click();
  await page.getByRole('button', { name: 'Guardar cobro', exact: true }).click();
  await page.goto('/panel');
  await expect(page.locator('.overview-revenue .overview-amount')).toContainText('289.000');
  await expect(page.locator('.overview-payment-methods')).toContainText('Otro');
  await expect(page.locator('.overview-metric-note').first()).toContainText('250.000');
  await page.screenshot({ path: `/tmp/mc-inicio-con-externa-${width}-${theme}.png`, fullPage: true });
});

test('el inicio no muestra un total incompleto si falla el registro externo', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  let available = false;
  await page.route(/rpc\/outside_sales_list$/, r => r.fulfill(available ? json([]) : json({ message: 'No hay conexión. Probá de nuevo.' }, 503)));
  await page.goto('/panel');
  await expect(page.getByText('No pudimos sumar los cobros por fuera.')).toBeVisible();
  await expect(page.getByLabel('Comprobando el total')).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByLabel('Comprobando el total')).toHaveCount(0);
  await expect(page.locator('.overview-revenue .overview-amount')).toContainText('39.000');
});

test('reinvitar después de quitar el acceso renueva el registro anterior', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  let reinvited: any = null;
  await page.route(/rest\/v1\/event_invitations/, r => r.request().method() === 'POST'
    ? r.fulfill(json({ code: '23505', message: 'duplicate key' }, 409)) : r.fulfill(json([])));
  await page.route(/rpc\/owner_reinvite_team_member$/, r => { reinvited = r.request().postDataJSON(); return r.fulfill(json({ applied: true })); });
  await page.goto('/panel/usuarios');
  await page.locator('#us-email').fill('reinvite@example.test');
  await page.getByRole('button', { name: 'Dar acceso' }).click();
  await expect.poll(() => reinvited).toMatchObject({ p_email: 'reinvite@example.test', p_role: 'rrpp' });
  await expect(page.getByText('Acceso asignado. Le mandamos un mail de aviso a reinvite@example.test.')).toBeVisible();
});
