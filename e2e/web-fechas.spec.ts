import { test, expect, type Page } from '@playwright/test';
import { install } from './mock';

// Web con varias fechas: selector de noche en la portada, link por fecha y la fecha en la compra.
const cors = { 'access-control-allow-origin': '*' };
const E20 = 'd7138412-78d0-4091-831a-7864c674dc00';
const E27 = 'e7777777-0000-0000-0000-000000000027';
const now = new Date().toISOString();
const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
if (process.env.VW) test.use({ viewport: { width: Number(process.env.VW), height: 900 } });
const shot = (page: Page, name: string) => process.env.OUT ? page.screenshot({ path: `${process.env.OUT}/${name}.png` }) : Promise.resolve();

const ev = (id: string, venue: string, starts: string, tt: string) => ({
  id, name: 'Mala Costumbre', starts_at: starts, venue, address: 'Calle 123', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', updated_at: now,
  settings: { sector_capacity: { comun: 400, vip: 0 } },
  ticket_types: [{ id: tt, event_id: id, name: venue === 'Sucht' ? 'ENTRADA GENERAL' : 'FREE PASS', kind: 'general', description: 'Entrada', people_per_unit: 1, bar_credit: 0, max_per_order: 1, sort_order: 1, sector: 'comun', vip: false, active: true, sellable: true, group_pass: true, detail: '', updated_at: now,
    batches: [{ id: `${tt.slice(0, -1)}b`, ticket_type_id: tt, name: 'Tanda', sort_order: 1, price: venue === 'Sucht' ? 10000 : 1, service_fee: 0, quota: 100, sold: 0, reserved: 0, free: venue !== 'Sucht', bar_credit: 0, entry_until: null, max_per_dni: 1, updated_at: now }] }],
});
const EV20 = ev(E20, 'Sucht', day(2), 'aaaaaaa1-0000-0000-0000-00000000020a');
const EV27 = ev(E27, 'Vinicius', day(9), 'aaaaaaa1-0000-0000-0000-00000000027a');

const slugOf = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })
  .format(new Date(Date.parse(iso) - 8 * 3600e3)).replace('/', '-');

async function twoNights(page: Page, current = () => [EV20, EV27]) {
  await install(page, { latency: 20 });
  await page.route(/rest\/v1\/rpc\/public_home/, (route) => {
    const fecha = new URL(route.request().url()).searchParams.get('p_fecha');
    const events = current().map((e) => ({
      id: e.id, name: e.name, venue: e.venue, status: e.status, starts_at: e.starts_at, ends_at: day(10),
      slug: new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })
        .format(new Date(Date.parse(e.starts_at) - 8 * 3600e3)).replace('/', '-'),
    }));
    // Como la base: también por el nombre pasado a link (acá "mala-costumbre-<lugar>").
    const event = fecha ? events.find((e) => e.id === fecha || e.slug === fecha || `mala-costumbre-${e.venue.toLowerCase()}` === fecha) : events[0];
    return route.fulfill({ json: { brand: null, event: event ?? null, events, server_now: new Date().toISOString() }, headers: cors });
  });
  await page.route(/rpc\/ticket_catalog/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify([new URL(r.request().url()).searchParams.get('p_event') === E27 ? EV27 : EV20]) }));
  await page.route(/rest\/v1\/events\?/, (r) => {
    const u = new URL(r.request().url());
    const sel = u.searchParams.get('select') ?? '';
    const body = sel.includes('starts_at,venue,status')
      ? [EV20, EV27].map((e) => ({ id: e.id, name: e.name, starts_at: e.starts_at, venue: e.venue, status: 'en_venta', cover: null }))
      : [u.searchParams.get('id') === `eq.${E27}` ? EV27 : EV20].map((e) => (sel.includes('ticket_types(') ? e : { ...e, ticket_types: undefined }));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  });
}

test('la portada tiene el selector de noche y cada noche muestra lo suyo', async ({ page }) => {
  await twoNights(page);
  await page.goto('/');
  const picker = page.getByRole('navigation', { name: 'Elegí la noche' }).filter({ visible: true });
  await expect(picker.getByRole('link')).toHaveCount(2);
  await expect(picker.getByRole('link', { name: /Sucht/ })).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveTitle(/Mala Costumbre · .* · Sucht$/);
  await shot(page, `web-fechas-20-${page.viewportSize()!.width}`);
  // Cada noche tiene su link corto (F6.1): /fecha/<día>, servido sin redirigir.
  await expect(picker.getByRole('link', { name: /Vinicius/ })).toHaveAttribute('href', `/fecha/${slugOf(EV27.starts_at)}`);
  await picker.getByRole('link', { name: /Vinicius/ }).click();
  await expect(page).toHaveURL(new RegExp(`/fecha/${slugOf(EV27.starts_at)}$`));
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Vinicius');
  await expect(page).toHaveTitle(/Mala Costumbre · .* · Vinicius$/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title());
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /en Vinicius\./);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /en Vinicius\./);
  await expect(page.getByRole('navigation', { name: 'Elegí la noche' }).filter({ visible: true }).getByRole('link', { name: /Vinicius/ })).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => sessionStorage.getItem('mc-fecha-web'))).toBe(E27);
  await shot(page, `web-fechas-27-${page.viewportSize()!.width}`);
});

test('el link corto de una fecha abre esa noche aunque sea la primera visita', async ({ page }) => {
  await twoNights(page);
  const slug = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(new Date(EV27.starts_at).getTime() - 8 * 3600e3)) /* día de la noche */.replace('/', '-');
  await page.goto(`/?fecha=${slug}`);
  await expect(page).toHaveURL(new RegExp(`fecha=${slug}`));
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Vinicius');
});

test('el link /fecha/<día> y el link por nombre /e/<nombre> abren esa noche sin redirigir (F6.1)', async ({ page }) => {
  await twoNights(page);
  await page.goto(`/fecha/${slugOf(EV27.starts_at)}`);
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Vinicius');
  await expect(page).toHaveURL(new RegExp(`/fecha/${slugOf(EV27.starts_at)}$`));
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/e/mala-costumbre-vinicius');
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Vinicius');
  await expect(page).toHaveURL(/\/e\/mala-costumbre-vinicius$/);
});

test('con una sola fecha no aparece el selector', async ({ page }) => {
  await install(page, { latency: 20 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Elegí la noche' })).toHaveCount(0);
});

test('la portada de otra pestaña sigue la fecha publicada por el backend', async ({ page, context }) => {
  await twoNights(page);
  await page.goto(`/?fecha=${E27}`);
  await expect(page.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Vinicius');
  const other = await context.newPage();
  await twoNights(other);
  await other.goto('/');
  await expect(other.getByRole('heading', { level: 1 }).filter({ visible: true }).first()).toContainText('Sucht');
});

test('la portada pasa a la siguiente fecha y termina en Próximamente', async ({ page }) => {
  let events = [EV20, EV27];
  await twoNights(page, () => events);
  await page.clock.install();
  await page.goto('/');
  await expect(page).toHaveTitle(/Sucht$/);
  events = [EV27];
  await page.clock.fastForward(61_000);
  await expect(page).toHaveTitle(/Vinicius$/);
  events = [];
  await page.clock.fastForward(61_000);
  await expect(page.getByRole('heading', { name: 'Próximamente' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mis entradas' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Elegí la noche' })).toHaveCount(0);
});
