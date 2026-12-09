import { test, expect } from '@playwright/test';
import { install, login } from './mock';
import { EVENT_ID } from './fixtures/ids';

test('la búsqueda abre con teclado y navega sin recargar el panel', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  let documents = 0;
  page.on('request', (r) => { if (r.resourceType() === 'document') documents++; });
  await page.goto('/panel');
  await expect(page.locator('main h1')).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Buscar sección' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Nombre de la sección' })).toBeFocused();
  await page.getByRole('textbox', { name: 'Nombre de la sección' }).fill('configuracion escaneos');
  // La búsqueda ignora acentos y encuentra tanto el nombre como el grupo.
  await expect(dialog.getByRole('link')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Nombre de la sección' }).fill('escaneos');
  await dialog.getByRole('link', { name: /Escaneos de QR/ }).click();
  await expect(page).toHaveURL(/\/panel\/escaneos$/);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('main h1')).toContainText('Escaneos');
  await expect(page.locator('main')).toBeFocused();
  expect(documents).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/panel$/);
});

test('la búsqueda móvil muestra solo las secciones de la pública y Esc devuelve el foco', async ({ page, context }) => {
  await login(context, 'rrpp');
  await install(page, { persona: 'rrpp', latency: 0 });
  await page.goto('/panel');
  const trigger = page.getByRole('button', { name: 'Buscar sección', exact: true });
  await trigger.click();
  expect(await page.getByRole('textbox', { name: 'Nombre de la sección' }).evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
  const dialog = page.getByRole('dialog', { name: 'Buscar sección' });
  await expect(dialog.getByRole('link', { name: /Links de venta/ })).toBeVisible();
  await expect(dialog.getByRole('link', { name: /Accesos del equipo|Datos del evento|Todas las ventas/ })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Nombre de la sección' }).fill('no existe');
  await expect(dialog.getByText('No encontramos esa sección.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(page.getByRole('textbox', { name: 'Nombre de la sección' })).toHaveValue('');
  await page.goBack();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/panel$/);
});

test('el tema persiste al navegar y la preferencia de movimiento se respeta', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.goto('/panel');
  await expect(page.locator('main h1')).toBeVisible();
  await page.getByRole('button', { name: 'Activar modo claro' }).click();
  expect(await page.getByRole('switch', { name: 'Venta abierta', exact: true }).evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await expect(page.locator('body')).toHaveClass(/panel-light/);
  await page.locator('nav.fixed').getByText('Ventas', { exact: true }).click();
  await expect(page.locator('main h1')).toContainText('Todas las ventas');
  await expect(page.locator('body')).toHaveClass(/panel-light/);
  expect(await page.locator('.panel-route').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(page.locator('body')).toHaveClass(/panel-light/);
});

for (const width of [390, 1440]) test(`la selección viaja entre destinos y se detiene con movimiento reducido (${width}px)`, async ({ page, context }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.goto('/panel');
  await expect(page.locator('main h1')).toBeVisible();
  const menu = width < 1024 ? page.locator('nav.fixed') : page.locator('aside nav');
  const marker = menu.locator('.panel-selection');
  await expect(marker).toHaveAttribute('data-ready', 'true');
  const geometry = () => marker.evaluate((el: HTMLElement) => {
    const current = new DOMMatrix(getComputedStyle(el).transform), target = new DOMMatrix(el.style.transform);
    return { x: current.m41, y: current.m42, targetX: target.m41, targetY: target.m42, duration: getComputedStyle(el).transitionDuration };
  });
  const before = await geometry();
  if (process.env.REVIEW_CAPTURE) await page.screenshot({ path: `.impeccable/review/dashboard/motion-${width}-before.png` });
  await menu.getByRole('link', { name: width < 1024 ? 'Ventas' : 'Todas las ventas', exact: true }).click();
  const moving = await geometry();
  expect(parseFloat(moving.duration)).toBeGreaterThan(0);
  expect(width < 1024 ? moving.targetX : moving.targetY).toBeGreaterThan(width < 1024 ? before.targetX : before.targetY);
  if (process.env.REVIEW_CAPTURE) await page.screenshot({ path: `.impeccable/review/dashboard/motion-${width}-during.png` });
  await expect.poll(async () => { const g = await geometry(); return Math.abs(g.x - g.targetX) + Math.abs(g.y - g.targetY); }).toBeLessThan(1);
  if (process.env.REVIEW_CAPTURE) await page.screenshot({ path: `.impeccable/review/dashboard/motion-${width}-after.png` });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await menu.getByRole('link', { name: width < 1024 ? 'Entradas' : 'Precios y entradas', exact: true }).click();
  const reduced = await geometry();
  expect(reduced.duration).toBe('0s');
  expect(reduced.x).toBeCloseTo(reduced.targetX, 0);
  expect(reduced.y).toBeCloseTo(reduced.targetY, 0);
  expect(await page.locator('.panel-route').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  console.log(JSON.stringify({ viewport: width, before, moving, reduced }));
});

test('con varios roles, el menú abre con todos los grupos cerrados', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  const json = (b: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  await page.route(/rest\/v1\/event_roles/, (r) => r.fulfill(json(new URL(r.request().url()).searchParams.get('select') === 'role' ? [{ role: 'owner' }, { role: 'rrpp' }] : [])));
  await page.route(/rest\/v1\/promoters/, (r) => r.fulfill(json([{ user_id: '22222222-2222-2222-2222-222222222222', event_id: EVENT_ID, code: 'TOMMY', slug: 'tommy', active: true, can_sell: true }])));
  await page.goto('/panel/mi-actividad');
  const groups = page.locator('aside button[aria-controls^="role-menu-desktop-"]');
  await expect(groups.first()).toBeVisible();
  expect(await groups.count()).toBeGreaterThan(1);
  for (const g of await groups.all()) await expect(g).toHaveAttribute('aria-expanded', 'false');
  // Se abre el que se toca.
  await groups.first().click();
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
});
