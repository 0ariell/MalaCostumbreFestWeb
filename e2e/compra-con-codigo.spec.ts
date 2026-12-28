import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { install, login, TEST_NOW } from './mock';
import { realCatalog, EVENT_ROW, TYPES } from './fixtures/catalog';

/** Decisión 028: comprar sin contraseña, novedades, invitar amigos, movimiento de las públicas y su kit para compartir. */
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const json = (b: unknown, status = 200) => ({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
const NEW_USER = { id: '55555555-5555-5555-5555-555555555555', email: 'nueva@example.com', user_metadata: { name: 'Nueva Persona', dni: '40999888' } };
const OUT = process.env.OUT;
const shot = async (page: Page, name: string) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }); };

async function guest(page: Page, context: BrowserContext, opts: { types?: typeof TYPES } = {}) {
  await context.addInitScript(() => sessionStorage.setItem(`mc-cart:${localStorage.getItem('mc-principal')}`, JSON.stringify({ 't-ent': 1 })));
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page, opts.types);
  const log = { otp: [] as any[], verify: [] as any[], pay: [] as any[], news: [] as any[] };
  await page.route(/auth\/v1\/otp/, (r) => { if (r.request().method() === 'OPTIONS') return r.fallback(); log.otp.push(r.request().postDataJSON()); return r.fulfill(json({})); });
  await page.route(/auth\/v1\/verify/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fallback();
    const b = r.request().postDataJSON(); log.verify.push(b);
    return b.token === '123456' ? r.fulfill(json({ access_token: 'fake', refresh_token: 'fake-r', expires_in: 3600, user: NEW_USER }))
      : r.fulfill(json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403));
  });
  await page.route(/auth\/v1\/user/, (r) => r.fulfill(json(NEW_USER)));
  await page.route(/functions\/v1\/crear-pago/, (r) => { if (r.request().method() === 'OPTIONS') return r.fallback(); log.pay.push(r.request().postDataJSON()); return r.fulfill(json({ orderId: 'cccccccc-0000-0000-0000-000000000099', transfer: { code: 'MC-1', total: 10000, reserved_until: null, alias: 'mala.costumbre.mp' } })); });
  await page.route(/rest\/v1\/profiles/, (r) => { if (r.request().method() === 'PATCH') { log.news.push(r.request().postDataJSON()); return r.fulfill({ status: 204, headers: cors }); } return r.fulfill(json([{ marketing_opt_in: false }])); });
  await page.goto('/checkout');
  return log;
}
async function fill(page: Page) {
  await page.locator('#co-name').fill('Nueva Persona');
  await page.locator('#co-dni').fill('40.999.888');
  await page.locator('#co-birth').fill('20031999');
  await page.locator('#co-email').fill('nueva@example.com');
  await page.check('#co-terms');
}

for (const vp of [{ n: 'celular', width: 390, height: 844 }, { n: 'compu', width: 1440, height: 900 }])
  test(`${vp.n}: compra sin cuenta, con el código del mail, y la compra sigue sola`, async ({ page, context }) => {
    await page.setViewportSize(vp);
    const log = await guest(page, context);
    await expect(page.locator('#co-birth')).toBeVisible();
    await fill(page);
    await page.check('#co-news');
    await shot(page, `${vp.n}-compra-sin-cuenta`);
    await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
    await expect(page.locator('#codigo')).toBeFocused();
    await expect(page.locator('#codigo')).toBeInViewport();
    expect(log.otp[0]).toMatchObject({ email: 'nueva@example.com', create_user: true, data: { name: 'Nueva Persona', dni: '40999888', birth_date: '1999-03-20', via: 'codigo', marketing_opt_in: true } });
    await shot(page, `${vp.n}-codigo`);
    await page.locator('#codigo').fill('999999');
    await page.getByRole('button', { name: 'Confirmar y seguir' }).click();
    await expect(page.getByText('Ese código no es correcto o ya venció.')).toBeVisible();
    expect(log.pay).toHaveLength(0);
    await page.locator('#codigo').fill('123 456');
    await page.getByRole('button', { name: 'Confirmar y seguir' }).click();
    await page.waitForURL(/orden=cccccccc/);
    expect(log.pay).toHaveLength(1);
    expect(log.pay[0]).toMatchObject({ expectedTotal: 10000, method: 'transferencia', buyer: { name: 'Nueva Persona', dni: '40999888', email: 'nueva@example.com' } });
    expect(log.news).toEqual([{ marketing_opt_in: true }]);
  });

test('sin cuenta: un menor no puede seguir y no sale ningún mail', async ({ page, context }) => {
  const log = await guest(page, context);
  await fill(page);
  await page.locator('#co-birth').fill('');
  await page.locator('#co-birth').fill('01012010');
  await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
  await expect(page.getByText('La fiesta es para mayores de 18 el día del evento.')).toBeVisible();
  expect(log.otp).toHaveLength(0);
});

test('sin cuenta: si el precio cambió mientras confirmaba el mail, no se paga solo', async ({ page, context }) => {
  const log = await guest(page, context);
  await fill(page);
  await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
  await expect(page.locator('#codigo')).toBeVisible();
  const dearer = TYPES.map((t) => (t.id === 't-ent' ? { ...t, batches: t.batches.map((b) => ({ ...b, price: b.price ? 12000 : 0 })) } : t));
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill(json({ event: EVENT_ROW, ticket_types: dearer.map(({ batches: _b, ...t }) => t), batches: dearer.flatMap((t) => t.batches), orders: [], tickets: [], wallets: [], secrets: {}, roles: [] })));
  await page.locator('#codigo').fill('123456');
  await page.getByRole('button', { name: 'Confirmar y seguir' }).click();
  await expect(page.getByText('Ya confirmamos tu mail. Revisá el total')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reservar y transferir \$\s?12\.000/ })).toBeVisible();
  await expect(page.locator('#co-name')).toHaveValue('Nueva Persona');
  expect(log.pay).toHaveLength(0);
});

test('con cupón se revisa el descuento antes de pagar', async ({ page, context }) => {
  const log = await guest(page, context);
  await page.route(/rpc\/coupon_preview/, (r) => r.fulfill(json({ ok: true, code: 'AMIGA', discount: 2000 })));
  await fill(page);
  await page.getByText('¿Te pasó el link una pública?').click();
  await page.locator('#co-coupon').fill('AMIGA');
  await expect(page.getByText('El cupón se revisa cuando confirmes tu mail').first()).toBeAttached();
  await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
  await page.locator('#codigo').fill('123456');
  await page.getByRole('button', { name: 'Confirmar y seguir' }).click();
  await expect(page.getByRole('button', { name: /Reservar y transferir \$\s?8\.000/ })).toBeVisible();
  expect(log.pay).toHaveLength(0);
});

test('cambiar el mail vuelve al formulario con todo escrito', async ({ page, context }) => {
  await guest(page, context);
  await fill(page);
  await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
  await expect(page.locator('#codigo')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#co-name')).toHaveValue('Nueva Persona');
  await page.getByRole('button', { name: 'Seguir con mi compra' }).click();
  await page.getByRole('button', { name: 'Cambiar el mail' }).click();
  await expect(page.locator('#co-email')).toBeFocused();
  await expect(page.locator('#co-name')).toHaveValue('Nueva Persona');
  await expect(page.locator('#co-terms')).toBeChecked();
});

test('ingreso: con código entra; al panel no se ofrece', async ({ page, context }) => {
  const log = await guest(page, context);
  await page.goto('/login?next=%2Fpanel');
  await expect(page.getByRole('button', { name: 'Olvidé mi contraseña' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar con un código' })).toHaveCount(0);
  await page.goto('/login?next=%2Fmi-cuenta');
  await page.getByRole('button', { name: 'Entrar con un código' }).click();
  await page.locator('#auth-email').fill('nueva@example.com');
  await shot(page, 'login-codigo');
  await page.getByRole('button', { name: 'Mandarme el código' }).click();
  await page.locator('#codigo').fill('123456');
  expect(log.otp[0]).toMatchObject({ create_user: false });
  expect(log.otp[0].data).toBeUndefined();
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.waitForURL(/\/mi-cuenta/);
});

test('después de pagar se puede invitar, y el link sigue nombrando a la pública', async ({ page, context }) => {
  await login(context, 'cliente');
  await context.addInitScript(() => {
    localStorage.setItem(`mc-ref:${localStorage.getItem('mc-principal')}`, JSON.stringify({ slug: 'juana', at: Date.now() }));
    Object.defineProperty(navigator, 'share', { value: async (d: unknown) => { (window as any).__shared = d; } });
  });
  await install(page, { persona: 'cliente', latency: 0, orderStatus: ['pagada'] });
  await realCatalog(page);
  await page.goto('/checkout?orden=cccccccc-0000-0000-0000-000000000099');
  await expect(page.getByText('adentro')).toBeVisible();
  await page.getByRole('button', { name: 'Invitar a mis amigos' }).click();
  const shared = await page.evaluate(() => (window as any).__shared);
  expect(shared.url).toMatch(/\?fecha=.+&r=juana$/);
  expect(shared.text).toContain('¿Venís?');
  await shot(page, 'invitar');
});

test('mi cuenta: dejar de recibir novedades se guarda al tocar', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 0 });
  let saved: unknown = null;
  await page.route(/rest\/v1\/profiles/, (r) => { if (r.request().method() === 'PATCH') { saved = r.request().postDataJSON(); return r.fulfill({ status: 204, headers: cors }); } return r.fulfill(json([{ marketing_opt_in: true }])); });
  await page.goto('/mi-cuenta#datos');
  await page.getByRole('tab', { name: /datos/i }).click();
  await expect(page.locator('#cuenta-news')).toBeChecked();
  await page.uncheck('#cuenta-news');
  await expect(page.getByText('no te mandamos más novedades')).toBeVisible();
  expect(saved).toEqual({ marketing_opt_in: false });
  await shot(page, 'cuenta-novedades');
});

for (const vp of [{ n: 'celular', width: 390, height: 844 }, { n: 'compu', width: 1440, height: 900 }]) {
  test(`${vp.n}: el dueño ve quién está compartiendo, primero las que no trajeron a nadie`, async ({ page, context }) => {
    await page.setViewportSize(vp);
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 });
    const rows = Array.from({ length: 11 }, (_, i) => ({ promoter_id: `p${i}`, name: i === 3 ? 'Maximiliana de los Ángeles Fernández Echeverría' : `Pública ${i + 1}`, visitors: Math.max(0, i - 5) * 7, orders: i > 8 ? 2 : 0, last_seen: i % 3 ? new Date(+TEST_NOW - i * 864e5).toISOString() : null }));
    await page.route(/rpc\/promoter_traffic/, (r) => r.fulfill(json(rows)));
    await page.route(/rpc\/promoter_board/, (r) => r.fulfill(json({ mode: 'mayor', basis: 'pagadas', rows: rows.map((x) => ({ promoter_id: x.promoter_id, name: x.name, entries: 0, checked_in: 0, vip_units: 0, me: false, earned: 0, paid: 0, owed: 0 })) })));
    await page.goto('/panel/publicas');
    const section = page.getByRole('region', { name: 'Quién está compartiendo' });
    await expect(section.getByText('todavía no trajeron ninguna visita')).toBeVisible();
    await expect(section.getByRole('listitem')).toHaveCount(8);
    await section.getByRole('button', { name: 'Ver las 11' }).press('Enter');
    await expect(section.getByRole('listitem')).toHaveCount(11);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (OUT) await section.screenshot({ path: `${OUT}/${vp.n}-movimiento.png` });
  });
  test(`${vp.n}: la pública tiene su imagen y mensajes listos`, async ({ page, context }) => {
    await page.setViewportSize(vp);
    await login(context, 'rrpp');
    await install(page, { persona: 'rrpp', latency: 0 });
    await page.route(/rpc\/promoter_board/, (r) => r.fulfill(json({ mode: 'mayor', basis: 'pagadas', rows: [] })));
    await page.goto('/panel');
    await page.getByText('Imagen y mensajes listos para compartir').click();
    const img = page.getByRole('img', { name: /Imagen para historias/ });
    await expect(img).toBeVisible();
    const size = await img.evaluate((el: HTMLImageElement) => el.decode().then(() => [el.naturalWidth, el.naturalHeight]));
    expect(size).toEqual([1080, 1920]);
    await expect(page.getByRole('link', { name: 'WhatsApp' }).first()).toHaveAttribute('href', /wa\.me\/\?text=.*r%3Dtomi/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (OUT) {
      await shot(page, `${vp.n}-kit`);
      const b64 = await img.evaluate(async (el: HTMLImageElement) => { const b = await (await fetch(el.src)).arrayBuffer(); let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); });
      (await import('node:fs')).writeFileSync(`${OUT}/historia.jpg`, Buffer.from(b64, 'base64'));
    }
  });
}
