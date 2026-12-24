import { test, expect } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID } from './fixtures/ids';
import { BUS, PANTALON, realCatalog, REMERA, TYPES, VASO } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });

test('link de beneficio: con cuenta se reclama con un toque', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 20 });
  let claimed = false;
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state: claimed ? 'reclamado' : 'disponible', title: 'Sorteo historia', kind: 'entrada', quantity: 2, type_name: 'Voucher VIP', mine: claimed })));
  await page.route(/rpc\/claim_benefit/, (r) => { claimed = true; return r.fulfill(json('link-1')); });
  await page.goto('/beneficio?c=abc123');
  await expect(page.getByText('2 × Voucher VIP')).toBeVisible();
  await page.getByRole('button', { name: 'Reclamar mi beneficio' }).click();
  await expect(page.getByText('¡Es tuyo!')).toBeVisible();
});

test('link de beneficio sin cuenta: pide ingresar y guarda el código', async ({ page }) => {
  await install(page, { persona: 'cliente', latency: 20 });
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state: 'disponible', title: 'Regalo', kind: 'saldo', amount: 15000 })));
  await page.goto('/beneficio?c=zzz999');
  await expect(page.getByText(/15\.000 de saldo para la barra/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', /registro\?next=%2Fbeneficio%3Fc%3Dzzz999/);
  expect(await page.evaluate(() => localStorage.getItem('mc-beneficio'))).toBe('zzz999');
});

test('dueño: crea un beneficio y copia los links', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let body: Record<string, unknown> = {};
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['t1', 't2'])); });
  await page.goto('/panel/beneficios');
  await page.getByRole('radio', { name: /Saldo para la barra/ }).click();
  await page.fill('#bn-title', 'Sorteo IG');
  await page.locator('#bn-amount').fill('20000');
  await page.fill('#bn-links', '2');
  await page.getByRole('button', { name: 'Crear y copiar links' }).click();
  await expect.poll(() => body.p_kind).toBe('saldo');
  expect(body.p_amount).toBe(20000);
  expect(body.p_links).toBe(2);
});

test('dueño: una entrada de regalo para varias personas (se puede borrar el 1 y escribir otro número)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  let body: Record<string, unknown> = {};
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['t1'])); });
  await page.goto('/panel/beneficios');
  await page.fill('#bn-title', 'Free para 3');
  await page.locator('#bn-type').selectOption({ index: 1 });
  const qty = page.locator('#bn-qty');
  await qty.click();
  await qty.press('Backspace');
  await expect(qty).toHaveValue('');
  await qty.pressSequentially('3');
  await expect(qty).toHaveValue('3');
  await page.locator('#bn-links').fill('1');
  await page.getByRole('button', { name: 'Crear y copiar links' }).click();
  await expect.poll(() => body.p_kind).toBe('entrada');
  expect(body.p_quantity).toBe(3);
  expect(body.p_links).toBe(1);
});

test('dueño: el mensaje va adelante del link; copiando varios, uno por párrafo y sin el mensaje', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  let body: Record<string, unknown> = {};
  const now = new Date().toISOString();
  const link = (id: string, token: string) => ({ id, benefit_id: 'b1', event_id: EVENT_ID, token, claimed_by: null, claimed_at: null, redeemed_at: null, revoked: false, created_at: now });
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([{ id: 'b1', event_id: EVENT_ID, title: 'Sorteo IG', kind: 'entrada', quantity: 1, note: 'Felicitaciones, este es el QR que ganaste', created_at: now, ticket_types: { name: 'FREE PASS' }, benefit_links: [link('l1', 'aaa111'), link('l2', 'bbb222')] }])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['ccc333'])); });
  await page.goto('/panel/beneficios');
  // Crear uno con mensaje: se copia "Mensaje: link".
  await page.fill('#bn-title', 'Ganador story');
  await page.locator('#bn-type').selectOption({ index: 1 });
  await page.locator('#bn-links').fill('1');
  await page.fill('#bn-message', 'Felicitaciones, este es el QR que ganaste');
  await page.getByRole('button', { name: 'Crear y copiar links' }).click();
  await expect.poll(() => body.p_note).toBe('Felicitaciones, este es el QR que ganaste');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Felicitaciones, este es el QR que ganaste: http.*\/beneficio\?c=ccc333$/);
  // En la tarjeta: copiar los 2 libres → uno por párrafo, sin el mensaje, y avisa.
  await expect(page.getByText('“Felicitaciones, este es el QR que ganaste”')).toBeVisible();
  await expect(page.getByText(/Copiando más de uno, el mensaje no se incluye/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Copiar 2 links libres' }).click();
  // Windows guarda los saltos de línea del portapapeles como \r\n: se aceptan los dos formatos.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^http\S*aaa111\r?\n\r?\nhttp\S*bbb222$/);
  // Uno solo desde la lista: con el mensaje.
  await page.getByText('Ver cada link').click();
  await page.getByRole('button', { name: 'Copiar', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Felicitaciones, este es el QR que ganaste: http\S*aaa111$/);
  await page.screenshot({ path: process.env.OUT ? `${process.env.OUT}/beneficios-mensaje.png` : 'test-results/beneficios-mensaje.png', fullPage: true });
});

test('dueño: regala una tanda puntual (sin consumo)', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  let body: Record<string, unknown> = {};
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.route(/rpc\/create_benefit/, (r) => { body = JSON.parse(r.request().postData() || '{}'); return r.fulfill(json(['t1'])); });
  await page.goto('/panel/beneficios');
  await page.fill('#bn-title', 'Premio');
  const values = await page.locator('#bn-type option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  for (const v of values) { await page.selectOption('#bn-type', v); if (await page.locator('#bn-batch').count()) break; }
  await expect(page.locator('#bn-batch')).toBeVisible();
  const batch = await page.locator('#bn-batch option').nth(2).getAttribute('value');
  await page.selectOption('#bn-batch', batch!);
  if (process.env.OUT) { await page.locator("#bn-batch").scrollIntoViewIfNeeded(); await page.locator("#bn-batch").evaluate((e) => e.scrollIntoView({ block: "center" })); await page.screenshot({ path: `${process.env.OUT}/beneficio-tanda.png` }); }
  await page.getByRole('button', { name: /Crear y copiar/ }).click();
  await expect.poll(() => body.p_batch).toBe(batch);
});

test('una mesa canjeada sale de los premios disponibles y queda en el historial', async ({ page, context }) => {
  await login(context, 'cliente');
  await install(page, { persona: 'cliente', latency: 0 });
  let redeemedAt: string | null = null;
  await page.route(/rest\/v1\/benefit_links\?/, (r) => r.fulfill(json([{
    id: 'mesa-link', redeemed_at: redeemedAt, revoked: false,
    benefits: { title: 'Regalo', kind: 'entrada', quantity: 1, ticket_types: { name: 'Mesa Norte' } },
  }])));
  await page.route(/rpc\/redeem_benefit/, (r) => { redeemedAt = new Date().toISOString(); return r.fulfill(json({ ok: true })); });
  await page.goto('/premios');
  await page.getByRole('button', { name: 'Canjear premio' }).click();
  await expect(page.getByRole('button', { name: 'Canjear premio' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Mesa Norte/ })).toBeHidden();
  await page.getByText('Historial de premios (1)', { exact: true }).click();
  await expect(page.getByRole('heading', { name: /Mesa Norte/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver mi QR' })).toBeVisible();
});

test('dueño: regalar una entrada dice qué incluye y frena si no alcanzan los lugares', async ({ page, context }) => {
  await login(context, 'owner'); await install(page, { persona: 'owner', latency: 0 });
  const vaso = { ...VASO, batches: [{ ...VASO.batches[0]!, quota: 4 }] };
  const regla = (options: string[]) => [{ id: 'r', title: 'Elegí', pick: 1, per: 'entrada', included: true, options }];
  const con = (id: string, name: string, options: string[]) => ({ ...BUS, id, name, sector: 'comun', extra_kind: null, choices: regla(options), batches: [{ ...BUS.batches[0]!, id: `${id}-b0`, ticket_type_id: id, name }] });
  await realCatalog(page, [con('t-combo', 'Combo', ['t-vas']), con('t-elige', 'A elección', ['t-rem', 't-pan']), vaso, REMERA, PANTALON] as unknown as typeof TYPES);
  await page.route(/rest\/v1\/benefits\?/, (r) => r.fulfill(json([])));
  await page.goto('/panel/beneficios');
  await page.locator('#bn-type').selectOption('t-combo');
  await expect(page.getByText('Incluye Vaso y abanico. Hay lugar para 4 links y pediste 5: bajá la cantidad o sumá cupo.')).toBeVisible();
  const crear = page.getByRole('button', { name: 'Crear y copiar links' });
  await expect(crear).toBeDisabled();
  await page.fill('#bn-links', '3');
  await expect(page.getByText('Incluye Vaso y abanico. Hay lugar para 4 links.')).toBeVisible();
  await expect(crear).toBeEnabled();
  await page.screenshot({ path: `${process.env.OUT ?? 'test-results'}/regalo-lugares.png`, fullPage: true });
  await page.locator('#bn-type').selectOption('t-elige');
  await expect(page.getByText(/por ahora no se puede regalar por link/)).toBeVisible();
  await expect(crear).toBeDisabled();
});

test('link de beneficio: dice qué incluye; con la fiesta terminada no promete nada', async ({ page, context }) => {
  await login(context, 'cliente'); await install(page, { persona: 'cliente', latency: 0 });
  let state = 'disponible';
  await page.route(/rpc\/benefit_preview/, (r) => r.fulfill(json({ state, title: 'Sorteo', kind: 'entrada', quantity: 1, type_name: 'VIP', includes: 'Vaso y abanico' })));
  await page.goto('/beneficio?c=abc');
  await expect(page.getByText('Incluye Vaso y abanico.')).toBeVisible();
  state = 'terminado';
  await page.reload();
  await expect(page.getByText('La fiesta ya terminó: este regalo no se puede usar.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reclamar mi beneficio' })).toHaveCount(0);
});
