import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ROW, PLAN, realCatalog, TYPES } from './fixtures/catalog';

// F6.3: el plano es un dato de la fecha (settings.venue_plan): imagen + mesas con número, lugar y la entrada que venden.
// En el catálogo de prueba la mesa 2 (RAKATA) y la 6 (REPLAY) están vendidas; la 3 es GASOLINA.
const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const withRow = async (page: import('@playwright/test').Page, row: Record<string, unknown>, types = TYPES) => {
  await page.route(/rest\/v1\/events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify(new URL(r.request().url()).searchParams.get('select')?.includes('ticket_types(') ? [{ ...row, ticket_types: types }] : [row]) }));
  await page.route(/rpc\/ticket_catalog/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ ...row, ticket_types: types }]) }));
};

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`plano de mesas: libres, vendidas y elegir en el plano (${size.width}px)`, async ({ page }) => {
    await install(page, { latency: 0 }); await realCatalog(page);
    await page.setViewportSize(size);
    await page.goto('/');
    if (size.width < 1024) await page.getByRole('button', { name: 'VIP', exact: true }).click();
    else await page.getByRole('button', { name: 'Mesas y VIP' }).click();
    const map = page.getByRole('group', { name: /^Mapa de mesas de Sucht/ }).filter({ visible: true }).first();
    await map.scrollIntoViewIfNeeded();
    await expect(map).toHaveAccessibleName(/quedan 5 mesas libres\. Tocá una mesa libre para reservarla\.$/);
    await expect(page.getByText('Quedan 5 de 7 mesas').first()).toBeVisible();
    await expect(map.getByRole('img', { name: /^Mesa 2, vendida/ })).toBeVisible();
    await map.getByRole('button', { name: /^Mesa 3,/ }).click();
    await expect(map.getByRole('button', { name: /^Mesa 3, .*elegida/ })).toHaveAttribute('aria-pressed', 'true');
    // Lo elegido en el plano es lo mismo que en la lista.
    await expect(page.getByRole('button', { name: 'Quitar GASOLINA' }).filter({ visible: true })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot(`mapa-mesas-${size.width}`) });
  });
}

test('todas las mesas vendidas: el plano lo dice y no deja tocar ninguna', async ({ page }) => {
  await install(page, { latency: 0 });
  const sold = TYPES.map((t) => ({ ...t, batches: t.batches.map((b) => ({ ...b, sold: t.kind === 'mesa' ? b.quota : b.sold })) }));
  await realCatalog(page, sold);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  await expect(page.getByText('Se vendieron todas las mesas.')).toBeVisible();
  await expect(page.getByText('Sold').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Todavía quedan vouchers VIP.')).toBeVisible();
  const map = page.getByRole('group', { name: /^Mapa de mesas de Sucht: no quedan mesas libres$/ }).filter({ visible: true }).first();
  await map.scrollIntoViewIfNeeded();
  await expect(map.getByRole('button')).toHaveCount(0);
  await expect(map.getByRole('img', { name: /vendida/ })).toHaveCount(7);
  await page.screenshot({ path: shot('mapa-sold-out-390') });
});

test('el plano también se abre desde La noche, y se puede elegir ahí', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'La noche', exact: true }).click();
  await page.getByRole('button', { name: 'Mapa de Sucht' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mapa de Sucht' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: /^Mesa 2, vendida/ })).toBeVisible();
  await dialog.getByRole('button', { name: /^Mesa 4,/ }).click();
  await expect(dialog.getByRole('button', { name: /^Mesa 4,/ })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: shot('mapa-dialogo-390') });
  await dialog.getByRole('button', { name: 'Cerrar el mapa' }).click();
  await expect(dialog).toBeHidden();
});

for (const [what, venue_plan] of [['sin plano', null], ['con un plano viejo que ya no sirve', { layout: 'legacy_vinicius' }]] as const)
test(`${what} no hay mapa`, async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  await withRow(page, { ...EVENT_ROW, venue: 'Vinicius', settings: { ...EVENT_ROW.settings, venue_plan } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  await expect(page.getByText(/entradas VIP|acceso al VIP/i).first()).toBeVisible();
  await expect(page.getByRole('group', { name: /Mapa de mesas/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Mapa de/ })).toHaveCount(0);
});

test('el plano usa el id de la mesa aunque cambie el nombre, y acepta el formato viejo', async ({ page }) => {
  await install(page, { latency: 0 }); await realCatalog(page);
  const types = TYPES.map((type) => type.id === 't-m5' ? { ...type, name: 'Mesa Norte' } : type);
  // Formato de antes (solo entrada y posición): el número sale del nombre de la entrada.
  await withRow(page, { ...EVENT_ROW, venue: 'Club Nuevo', settings: { ...EVENT_ROW.settings,
    venue_plan: { layout: 'image', image: PLAN.image, tables: [{ ticketTypeId: 't-m5', x: 50, y: 30 }] } } }, types);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'VIP', exact: true }).click();
  const map = page.getByRole('group', { name: /^Mapa de mesas de Club Nuevo/ }).filter({ visible: true }).first();
  await map.scrollIntoViewIfNeeded();
  const spot = map.getByRole('button', { name: /^Mesa Norte,/ });
  await spot.click();
  await expect(spot).toHaveAttribute('aria-pressed', 'true');
});

test('panel: el dueño agrega una mesa al plano, la mueve con el teclado y guarda', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  let sent: any = null;
  await page.route(/rpc\/patch_event_settings/, (r) => { sent = r.request().postDataJSON(); return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' }, body: '' }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/evento');
  const card = page.locator('div').filter({ has: page.getByText('Plano del lugar', { exact: true }) }).last();
  await expect(page.getByText('Mesas en el plano (7)')).toBeVisible();
  await page.getByRole('button', { name: 'Agregar mesa' }).click();
  await expect(page.getByRole('group', { name: 'Mesa 8' })).toBeVisible();
  await page.getByText('Redonda', { exact: true }).click();
  const spot = page.getByRole('button', { name: /^Mesa 8, solo dibujo\. Posición 50 % y 50 %/ });
  await spot.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('button', { name: /^Mesa 8, solo dibujo\. Posición 55 % y 50 %/ })).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot('plano-editor-1280') });
  // Arrastrar la mesa 1 con el mouse: se mueve lo mismo que el mouse (sin saltar al centro).
  const one = page.getByRole('button', { name: /^Mesa 1, vende LA MALA\. Posición 12\.3 % y 33 %/ });
  await one.scrollIntoViewIfNeeded();
  const box = (await one.boundingBox())!;
  const board = (await one.locator('..').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 3 + board.width * 0.1, box.y + box.height / 2 + board.height * 0.05, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: /^Mesa 1, vende LA MALA\. Posición 22(\.\d)? % y 3[78](\.\d)? %/ })).toBeVisible();
  // Cambiar el tamaño arrastrando la esquina de la mesa elegida (la 1).
  await page.getByRole('button', { name: /^Mesa 1, vende LA MALA/ }).click();
  await expect(page.getByLabel('Ancho (% del plano)')).toHaveValue('10.6');
  const grip = page.locator('[title="Arrastrá para cambiar el tamaño"]');
  await grip.scrollIntoViewIfNeeded();
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2 + board.width * 0.03, g.y + g.height / 2 + board.height * 0.01, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByLabel('Ancho (% del plano)')).toHaveValue(/^1[67](\.\d)?$/);
  await page.locator('[title="Arrastrá para cambiar el tamaño"]').locator('..').screenshot({ path: shot('plano-tamano-1280') });
  // Con Alt + flechas también (más ancho y más alto).
  const ancho = Number(await page.getByLabel('Ancho (% del plano)').inputValue());
  const alto = Number(await page.getByLabel('Alto (% del plano)').inputValue());
  await page.getByRole('button', { name: /^Mesa 1, vende LA MALA/ }).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.getByLabel('Ancho (% del plano)')).toHaveValue(String(Math.round((ancho + 0.5) * 10) / 10));
  await expect(page.getByLabel('Alto (% del plano)')).toHaveValue(String(Math.round((alto + 0.5) * 10) / 10));
  // "Mismo tamaño en todas" iguala a la mesa elegida.
  await page.getByRole('button', { name: 'Mismo tamaño en todas' }).click();
  await expect(page.getByRole('button', { name: 'Mismo tamaño en todas' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Mesa 8, solo dibujo/ }).click();
  await expect(page.getByLabel('Ancho (% del plano)')).toHaveValue(String(Math.round((ancho + 0.5) * 10) / 10));
  // Duplicar y quitar: la copia aparece y al quitarla se vuelve a 8.
  await page.getByRole('button', { name: 'Duplicar abajo' }).click();
  await expect(page.getByText('Mesas en el plano (9)')).toBeVisible();
  await page.getByRole('button', { name: 'Quitar mesa' }).click();
  await expect(page.getByText('Mesas en el plano (8)')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar plano' }).click();
  await expect.poll(() => sent?.p_patch?.venue_plan?.tables?.length).toBe(8);
  const added = sent.p_patch.venue_plan.tables[7];
  expect(added).toMatchObject({ n: '8', x: 55, y: 50, shape: 'round' });
  expect(added.ticketTypeId).toBeUndefined();
  expect(sent.p_patch.venue_plan.image).toBe(PLAN.image);
  expect(sent.p_patch.venue_plan.tables[0].x).toBeGreaterThan(20);
  expect(new Set(sent.p_patch.venue_plan.tables.map((t: any) => `${t.w}x${t.h}`)).size).toBe(1);
});

test('panel: sumar las mesas que faltan, descartar y quitar el plano', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  // Plano con 5 de las 7 mesas: faltan PERREO (t-ra) y SAFAERA (t-sf).
  const row = { ...EVENT_ROW, settings: { ...EVENT_ROW.settings, venue_plan: { ...PLAN, tables: PLAN.tables.filter((t) => t.ticketTypeId !== 't-ra' && t.ticketTypeId !== 't-sf') } } };
  await realCatalog(page);
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: row, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches), orders: [], tickets: [], wallets: [], secrets: {}, roles: [] }) }));
  await withRow(page, row);
  const sent: any[] = [];
  await page.route(/rpc\/patch_event_settings/, (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' }, body: '' }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/evento');
  await expect(page.getByText('Mesas en el plano (5)')).toBeVisible();
  await expect(page.getByText('2 mesas a la venta no están en el plano', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Sumar las 2 mesas que faltan' }).click();
  await expect(page.getByText('Mesas en el plano (7)')).toBeVisible();
  await expect(page.getByText(/no están en el plano/)).toHaveCount(0);
  // Descartar vuelve a lo guardado, sin mandar nada.
  await page.getByRole('button', { name: 'Descartar cambios' }).click();
  await expect(page.getByText('Mesas en el plano (5)')).toBeVisible();
  // Sumar y guardar: las nuevas llevan su entrada y el número sale del nombre.
  await page.getByRole('button', { name: 'Sumar las 2 mesas que faltan' }).click();
  await page.getByRole('button', { name: 'Guardar plano' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].p_patch.venue_plan.tables.slice(5)).toMatchObject([{ n: 'PERREO', ticketTypeId: 't-ra' }, { n: 'SAFAERA', ticketTypeId: 't-sf' }]);
  // Quitar el plano y guardar manda null.
  await page.getByRole('button', { name: 'Quitar plano' }).click();
  await page.getByRole('button', { name: 'Guardar plano' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].p_patch.venue_plan).toBeNull();
});

test('panel: un plano de una versión vieja se puede quitar', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const row = { ...EVENT_ROW, settings: { ...EVENT_ROW.settings, venue_plan: { layout: 'legacy_vinicius' } } };
  await realCatalog(page);
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: row, ticket_types: TYPES.map(({ batches, ...t }) => t), batches: TYPES.flatMap((t) => t.batches), orders: [], tickets: [], wallets: [], secrets: {}, roles: [] }) }));
  await withRow(page, row);
  const sent: any[] = [];
  await page.route(/rpc\/patch_event_settings/, (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' }, body: '' }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/panel/evento');
  await expect(page.getByRole('button', { name: 'Subir plano' })).toBeVisible();
  await page.getByRole('button', { name: 'Quitar plano' }).click();
  await page.getByRole('button', { name: 'Guardar plano' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].p_patch.venue_plan).toBeNull();
});

test('panel en el celular: deslizar el dedo sobre el plano desplaza la página y no mueve la mesa elegida', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.goto('/panel/evento');
  const one = page.getByRole('button', { name: /^Mesa 1, vende LA MALA/ });
  await one.scrollIntoViewIfNeeded();
  await one.tap();
  const img = page.getByRole('img', { name: 'Plano de la fecha' });
  // El fondo deja desplazar; las mesas toman el dedo para arrastrarlas.
  expect(await img.locator('..').evaluate((el) => getComputedStyle(el).touchAction)).not.toBe('none');
  expect(await one.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
  const scrolled = () => page.evaluate(() => {
    let top = document.scrollingElement?.scrollTop ?? 0;
    for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0) top += el.scrollTop;
    return top;
  });
  // Dedo apoyado sobre el fondo del plano (no sobre una mesa) y deslizado hacia arriba.
  await img.scrollIntoViewIfNeeded();
  const box = (await img.boundingBox())!;
  const x = Math.round(box.x + box.width * 0.6), y = Math.round(box.y + 400);
  const before = await scrolled();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 15; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(scrolled).toBeGreaterThan(before + 100);
  await expect(page.getByRole('button', { name: /^Mesa 1, vende LA MALA\. Posición 12\.3 % y 33 %/ })).toHaveCount(1);
  await context.close();
});
