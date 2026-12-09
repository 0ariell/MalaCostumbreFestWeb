import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
import { promoterPublic } from './fixtures/promoter-public';
import { EVENT_ID } from './fixtures/ids';

const cors = { 'access-control-allow-origin': '*' };
async function capture(page: Parameters<typeof install>[0], name: string) {
  if (!process.env.RRPP_CAPTURE_DIR) return;
  const original = page.viewportSize();
  for (const size of [{ width: 393, height: 851 }, { width: 1440, height: 1000 }]) {
    await page.setViewportSize(size);
    await page.screenshot({ path: `${process.env.RRPP_CAPTURE_DIR}/${name}-${size.width}.png`, fullPage: true });
  }
  if (original) await page.setViewportSize(original);
}

async function cart(context: Parameters<typeof login>[0]) {
  await context.addInitScript(() => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ 't-ent': 1 })));
}

test('anonimo: muestra el nombre publico en portada y checkout sin perfiles privados', async ({ page, context }) => {
  await cart(context);
  await install(page, { latency: 0 });
  await realCatalog(page);
  await promoterPublic(page, { name: 'Juana Publica', can_sell: true });
  await page.goto('/?r=juana/');
  await expect(page.getByText('Te atiende', { exact: false }).first()).toContainText('Juana Publica');
  await page.goto('/checkout');
  await expect(page.getByText('De parte de Juana Publica.')).toBeVisible();
  await capture(page, 'checkout-nombre');
});

test('codigo valido por link: quitarlo es una accion discreta y anda con teclado', async ({ page, context }) => {
  await login(context, 'cliente'); await cart(context);
  await install(page, { latency: 0 }); await realCatalog(page);
  await promoterPublic(page, { name: 'Juana', can_sell: true });
  await page.goto('/checkout?r=juana');
  await expect(page.getByText('De parte de Juana.')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'no existe' })).toHaveCount(0);
  await capture(page, 'checkout-codigo-valido');
  await page.getByRole('button', { name: 'Quitar c\u00f3digo' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('De parte de Juana.')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem(`mc-ref:${localStorage.getItem('mc-principal')}`))).toBeNull();
});

for (const value of [null, { name: 'Juana Publica', can_sell: false }]) {
  test(`avisa antes de pagar codigo ${value ? 'inactivo' : 'inexistente'} y permite quitarlo`, async ({ page, context }) => {
    await login(context, 'cliente'); await cart(context);
    await install(page, { latency: 0 }); await realCatalog(page); await promoterPublic(page, value);
    await page.goto('/checkout?r=juana');
    await expect(page.getByRole('alert').filter({ hasText: 'Ese c\u00f3digo no existe o no est\u00e1 activo' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Pagar|Reservar y transferir|Sacar mi QR)/ }).first()).toBeDisabled();
    await capture(page, value ? 'codigo-inactivo' : 'codigo-inexistente');
    await page.getByRole('button', { name: 'Quitar c\u00f3digo' }).focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /^(Pagar|Reservar y transferir|Sacar mi QR)/ }).first()).toBeEnabled();
    await expect(page.locator('#co-code')).toHaveValue('');
    expect(await page.evaluate(() => localStorage.getItem(`mc-ref:${localStorage.getItem('mc-principal')}`))).toBeNull();
  });
}

test('codigo escrito: consulta publica; sin conexion permite que decida el checkout', async ({ page, context }) => {
  await login(context, 'cliente'); await cart(context); await install(page, { latency: 0 }); await realCatalog(page);
  await promoterPublic(page, { name: 'Juana Publica', can_sell: true });
  await page.goto('/checkout');
  await page.getByText('\u00bfTe pas\u00f3 el link una p\u00fablica? \u00bfTen\u00e9s cup\u00f3n?').click();
  await page.locator('#co-code').fill('JUANA');
  await expect(page.getByText('De parte de Juana Publica.')).toBeVisible();
  await promoterPublic(page, null, 503);
  await page.locator('#co-code').fill('OTRA');
  await expect(page.getByText('De parte de Juana Publica.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Pagar|Reservar y transferir|Sacar mi QR)/ }).first()).toBeEnabled();
});

const board = { mode: 'mayor', basis: 'ingresadas', rows: [{ promoter_id: 'p1', name: 'Juana', entries: 12, checked_in: 3, vip_units: 0, next_goal: 10, next_reward: 20000, owed: 20000, paid: 0, earned: 20000 }] };
async function owner(page: Parameters<typeof install>[0], context: Parameters<typeof login>[0]) {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rpc\/promoter_board/, (r) => r.fulfill({ json: board, headers: cors }));
  await page.route(/rest\/v1\/promoter_goals/, (r) => r.fulfill({ json: [], headers: cors }));
}

test('cambiar modo o base exige confirmar y permite cancelar sin guardar', async ({ page, context }) => {
  await owner(page, context);
  let updates = 0;
  // La configuración se guarda con la función patch_event_settings (antes era un PATCH directo a events).
  await page.route(/rpc\/patch_event_settings/, async (r) => { updates++; return r.fulfill({ json: null, headers: cors }); });
  await page.goto('/panel/publicas');
  await expect(page.getByRole('progressbar', { name: /Juana/ })).toHaveAttribute('aria-valuenow', '3');
  await page.locator('#goal-mode').selectOption('acumulado');
  const modal = page.getByRole('dialog', { name: 'Cambiar reglas de objetivos' });
  await expect(modal).toContainText('cambia lo que se le debe a todas');
  expect(updates).toBe(0);
  await capture(page, 'confirmacion-reglas');
  await modal.getByRole('button', { name: 'Cancelar' }).click();
  expect(updates).toBe(0);
  await page.locator('#goal-basis').selectOption('pagadas');
  await modal.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect.poll(() => updates).toBe(1);
});

test('pago: bloquea escape y cierre mientras guarda; recarga deuda tras error', async ({ page, context }) => {
  await owner(page, context);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let paying = false;
  let refreshed = false;
  await page.route(/rpc\/owner_pay_promoter/, async (r) => { paying = true; await pending; await r.fulfill({ status: 500, json: { message: 'No confirmado' }, headers: cors }); });
  await page.route(/rpc\/promoter_board/, (r) => {
    if (paying) refreshed = true;
    return r.fulfill({ json: paying ? { ...board, rows: [{ ...board.rows[0], owed: 0, paid: 20000 }] } : board, headers: cors });
  });
  await page.goto('/panel/publicas');
  await page.getByRole('button', { name: 'Marcar pagado' }).filter({ visible: true }).click();
  const modal = page.getByRole('dialog', { name: 'Pagar a Juana' });
  await modal.getByRole('button', { name: 'Registrar pago' }).click();
  await expect.poll(() => paying).toBe(true);
  await page.keyboard.press('Escape');
  await expect(modal).toBeVisible();
  await capture(page, 'pago-guardando');
  await expect(modal.getByRole('button', { name: 'Cerrar', exact: true })).toBeDisabled();
  release();
  await expect.poll(() => refreshed).toBe(true);
  await expect(modal.getByRole('button', { name: 'Registrar pago' })).toBeDisabled();
  await expect(page.locator('#pay-amount')).toHaveValue('0');
});


test('carga fallida de objetivos: error visible y reintento en Publicas', async ({ page, context }) => {
  await owner(page, context);
  let failed = true;
  await page.route(/rest\/v1\/promoter_goals/, (r) => r.fulfill({ status: failed ? 503 : 200, json: failed ? { message: 'Objetivos sin conexion' } : [], headers: cors }));
  await page.goto('/panel/publicas');
  const error = page.getByRole('alert').filter({ hasText: 'No pudimos cargar los objetivos.' });
  await expect(error).toBeVisible();
  failed = false;
  await error.getByRole('button', { name: 'Reintentar' }).click();
  await expect(error).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Agregar objetivo' })).toBeVisible();
});

test('premios: carga fallida nunca ofrece canjear; ranking fallido tiene reintento', async ({ page, context }) => {
  await login(context, 'rrpp'); await install(page, { persona: 'rrpp', latency: 0 });
  let failed = true;
  await page.route(/rpc\/promoter_board/, (r) => r.fulfill({ status: failed ? 503 : 200, json: failed ? { message: 'Ranking sin conexion' } : { ...board, rows: [{ ...board.rows[0], me: true }] }, headers: cors }));
  await page.route(/rest\/v1\/promoter_goals/, (r) => r.fulfill({ json: [{ id: 'g1', min_count: 1, reward: 0, reward_ticket_type_id: 't1', active: true }], headers: cors }));
  await page.route(/rest\/v1\/goal_awards/, (r) => r.fulfill({ status: failed ? 503 : 200, json: failed ? { message: 'Premios sin conexion' } : [], headers: cors }));
  await page.goto('/panel/mi-actividad');
  const awards = page.getByRole('alert').filter({ hasText: 'No pudimos cargar tus premios.' });
  await expect(awards).toBeVisible();
  await capture(page, 'error-premios');
  await expect(page.getByRole('button', { name: 'Canjear premio' })).toHaveCount(0);
  const ranking = page.getByRole('alert').filter({ hasText: 'Ranking sin conexion' });
  await expect(ranking).toBeVisible();
  failed = false;
  await ranking.getByRole('button', { name: 'Reintentar' }).click();
  await awards.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('button', { name: 'Canjear premio' })).toBeEnabled();
});

test('owner fuera de publicas ve selector aun con una sola publica', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  await page.route(/rest\/v1\/promoters/, (r) => r.fulfill({ json: [{ user_id: 'p1', event_id: EVENT_ID, code: 'JUANA', slug: 'juana', can_sell: true }], headers: cors }));
  await page.goto('/panel/links');
  await expect(page.getByRole('combobox', { name: 'P\u00fablica', exact: true })).toBeVisible();
  await expect(page.locator('#link-promoter')).toHaveValue('p1');
  await capture(page, 'selector-publica');
});
