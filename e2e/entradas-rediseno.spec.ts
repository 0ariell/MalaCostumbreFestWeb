import { expect, test, type Page } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID, realCatalog, TYPES } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const shot = (name: string) => process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`;
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth).then((x) => expect(x).toBe(false));

/** Anota lo que el panel le manda a la base y responde como PostgREST. */
function writes(page: Page, table: 'batches' | 'ticket_types') {
  const log: { method: string; query: string; body: any }[] = [];
  return page.route(new RegExp(`rest/v1/${table}\\?`), (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fallback();
    log.push({ method: req.method(), query: decodeURIComponent(new URL(req.url()).search), body: req.postDataJSON?.() ?? null });
    return r.fulfill({ status: 201, contentType: 'application/json', headers: cors, body: '[{"id":"x"}]' });
  }).then(() => log);
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`entradas: lista sin acordeón, precio en el lugar y hojas (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    const batches = await writes(page, 'batches');
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    const card = page.getByRole('region', { name: 'Entrada', exact: true });
    // Las tandas se ven sin abrir nada, y el estado es real: la general sigue en venta (no "Agotada").
    await expect(card.getByRole('list', { name: 'Tandas de Entrada' }).getByRole('listitem')).toHaveCount(3);
    await expect(card.getByText('En venta').first()).toBeVisible();
    await expect(card.getByRole('progressbar').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'RAKATA' }).getByText('Agotada', { exact: true })).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: shot(`entradas-lista-${size.width}`), fullPage: true });

    // (a) Precio: un toque en el precio, escribir y Enter.
    await card.getByRole('button', { name: /^Precio de Con consumición/ }).click();
    const price = card.getByRole('textbox', { name: 'Precio de Con consumición' });
    await expect(price).toBeFocused();
    await price.fill('12500');
    await page.screenshot({ path: shot(`entradas-precio-${size.width}`) });
    await price.press('Enter');
    await expect.poll(() => batches.find((l) => l.method === 'PATCH')?.body).toEqual({ price: 12500 });
    expect(batches[0].query).toContain('id=eq.t-ent-b1');
    // Escape cancela sin guardar y el foco vuelve al cupo.
    await card.getByRole('button', { name: /vendidas en Entrada sola/ }).click();
    await card.getByRole('textbox', { name: 'Cupo de Entrada sola' }).press('Escape');
    await expect(card.getByRole('button', { name: /vendidas en Entrada sola/ })).toBeFocused();
    expect(batches.filter((l) => l.method === 'PATCH')).toHaveLength(1);

    // Editar entrada: una hoja, lo básico arriba y "Avanzado" plegado.
    await card.getByRole('button', { name: 'Opciones de Entrada' }).click();
    await page.getByRole('menuitem', { name: /Editar entrada/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Editar Entrada' });
    await expect(sheet.getByLabel('Nombre en la web')).toHaveValue('Entrada');
    await sheet.getByText('Avanzado').click();
    await expect(sheet.getByText('Sello VIP en la puerta')).toBeVisible();
    await page.screenshot({ path: shot(`entradas-hoja-entrada-${size.width}`) });
    // Cerrar con cambios pide confirmar.
    await sheet.getByLabel('Nombre en la web').fill('Entrada general');
    await page.keyboard.press('Escape');
    await expect(sheet.getByText('¿Descartar los cambios?')).toBeVisible();
    await sheet.getByRole('button', { name: 'Descartar' }).click();
    await expect(sheet).toBeHidden();

    // (g) Consumo de una tanda: engranaje → Avanzado → Uno propio.
    await card.getByRole('button', { name: 'Editar Entrada sola' }).click();
    const tanda = page.getByRole('dialog', { name: 'Editar Entrada sola' });
    await tanda.getByText('Avanzado').click();
    await tanda.getByText('Uno propio').click();
    await tanda.getByLabel('Consumo propio por unidad').fill('5000');
    await page.screenshot({ path: shot(`entradas-hoja-tanda-${size.width}`) });
    await tanda.getByRole('button', { name: 'Guardar' }).click();
    await expect.poll(() => batches.filter((l) => l.method === 'PATCH')[1]?.body).toEqual({ bar_credit: 5000 });
    await noOverflow(page);
  });

  test(`entradas: crear una general con tandas en un solo formulario (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    const types = structuredClone(TYPES);
    await realCatalog(page, types);
    const created: any[] = [];
    let version = 1;
    await page.route(/rpc\/sync_markers$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ events: `x|${version}` }) }));
    // La base crea la entrada con su primera tanda; el panel la vuelve a leer y suma las demás.
    await page.route(/rpc\/create_ticket_type_with_batch$/, (r) => {
      const b = JSON.parse(r.request().postData() || '{}');
      created.push(b); version++;
      types.push({ ...types[0]!, id: 't-new', name: b.p_name, sort_order: 20, batches: [{ ...types[0]!.batches[0]!, id: 't-new-b0', ticket_type_id: 't-new', name: b.p_batch_name, price: b.p_price, quota: b.p_quota, sold: 0, free: false, entry_until: null, max_per_dni: null }] } as any);
      return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '"t-new"' });
    });
    const batches = await writes(page, 'batches');
    await page.setViewportSize(size);
    await page.goto('/panel/entradas');
    await page.getByRole('button', { name: 'Nueva entrada' }).click();
    const sheet = page.getByRole('dialog', { name: 'Nueva entrada' });
    await sheet.getByRole('button', { name: /Entrada general con tandas/ }).click();
    const form = page.getByRole('dialog', { name: 'Entrada general con tandas' });
    await form.getByLabel('Nombre en la web').fill('Preventa');
    await expect(form.getByRole('textbox', { name: /^Precio de la tanda/ })).toHaveCount(3);
    await form.getByRole('button', { name: 'Quitar Tanda 3' }).click();
    await form.getByRole('textbox', { name: 'Precio de la tanda 2' }).fill('14000');
    await page.screenshot({ path: shot(`entradas-nueva-${size.width}`) });
    await form.getByRole('button', { name: 'Crear' }).click();
    await expect.poll(() => created[0]).toMatchObject({ p_event: EVENT_ID, p_name: 'Preventa', p_batch_name: 'Tanda 1', p_price: 10000, p_quota: 100 });
    await expect.poll(() => batches.find((l) => l.method === 'POST')?.body).toMatchObject({ ticket_type_id: 't-new', name: 'Tanda 2', price: 14000, quota: 100 });
    await expect(page.getByText('Preventa creada con 2 tandas')).toBeVisible();
    expect(batches.filter((l) => l.method === 'POST')).toHaveLength(1);
  });
}

test('entradas: modo selección desde el menú del encabezado (390px)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/panel/entradas');
  await page.getByRole('button', { name: 'Más opciones de entradas' }).click();
  await page.getByRole('menuitem', { name: /Seleccionar varias/ }).click();
  await page.getByRole('checkbox', { name: 'Seleccionar Entrada' }).check();
  await page.getByRole('checkbox', { name: 'Seleccionar GASOLINA' }).check();
  const bar = page.getByRole('region', { name: /Acciones para 2 entradas/ });
  // En el celular la barra entra en una fila.
  const box = await bar.boundingBox();
  expect(box!.height).toBeLessThan(80);
  await page.screenshot({ path: shot('entradas-seleccion-390') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: shot('entradas-seleccion-1440') });
});

test('tanda gratis: tocar el precio deja pasarla a paga ahí mismo', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const log = await writes(page, 'batches');
  await page.goto('/panel/entradas');
  await page.getByRole('button', { name: /Precio de .*: gratis/ }).first().click();
  const sw = page.getByRole('switch', { name: /gratis/i }).first();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/Para cobrarla/)).toHaveCount(0);
  await sw.click();
  await page.getByRole('textbox', { name: /Precio de / }).first().fill('5000');
  await page.getByRole('button', { name: 'Guardar' }).first().click();
  await expect.poll(() => log.at(-1)?.body).toMatchObject({ free: false, price: 5000 });
});
