import { expect, test } from '@playwright/test';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';

const cors = { 'access-control-allow-origin': '*' };
const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
// Inicio de un día en hora de Argentina, como agrupa la base.
const dayStart = (d: number) => new Date(Math.floor((Date.now() - 3 * 36e5) / 864e5 - d) * 864e5 + 3 * 36e5).toISOString();
const usuarios = [
  { id: 'u1', nombre: 'Ana Gómez', email: 'ana@mail.com', dni: '40111222', telefono: '1155550000', alta: ago(30), ultimo_ingreso: ago(2), verificado: true, novedades: true,
    compras: 1, gastado: 45000, entradas: 2, adentro: 1, detalle: [{ tipo: 'ENTRADA GENERAL', estado: 'usada', titular: 'Ana Gómez' }, { tipo: 'ENTRADA GENERAL', estado: 'valida', titular: 'Sofi Ruiz' }],
    saldo: 8000, bando: 'infiel', regalos: 1, regalos_detalle: ['Trago de bienvenida'], roles: [], ultima_visita: ago(1), vistas: 12 },
  { id: 'u2', nombre: 'Bruno Paz', email: 'bruno@mail.com', alta: ago(200), verificado: true, novedades: true, compras: 0, entradas: 0, pendientes: 1, bando: 'cornudo', roles: [], ultima_visita: ago(50), vistas: 4 },
  { id: 'u3', nombre: 'Carla Ríos', email: 'carla@mail.com', alta: ago(5), verificado: false, novedades: false, compras: 0, entradas: 0, roles: [] },
  { id: 'u4', nombre: 'Rami Puerta', email: 'rami@mail.com', alta: ago(400), verificado: true, roles: ['puerta'] },
];
const analiticas = {
  visitantes: 320, sesiones: 410, vistas: 1260, clics: 980, con_cuenta: 64, en_vivo: 7,
  serie: [{ t: dayStart(4), visitantes: 40, vistas: 120 }, { t: dayStart(2), visitantes: 90, vistas: 300 }, { t: dayStart(1), visitantes: 120, vistas: 520 }, { t: dayStart(0), visitantes: 70, vistas: 320 }],
  paginas: [{ path: '/', vistas: 800, visitantes: 300 }, { path: '/checkout', vistas: 220, visitantes: 95 }, { path: '/mi-cuenta', vistas: 140, visitantes: 60 }],
  clics_top: [
    { target: 'Agregar ENTRADA GENERAL', section: 'Elegí tus entradas', path: '/', clics: 310, visitantes: 150 },
    { target: 'Ver el mapa de Sucht', section: 'Elegí tus entradas', path: '/', clics: 120, visitantes: 90 },
    { target: 'Términos', section: 'Pie de página', path: '/', clics: 14, visitantes: 12 },
    { target: 'Pagar con Mercado Pago', section: null, path: '/checkout', clics: 80, visitantes: 70 },
  ],
  scroll: [{ path: '/', hasta: 25, visitantes: 280 }, { path: '/', hasta: 50, visitantes: 190 }, { path: '/', hasta: 75, visitantes: 120 }, { path: '/', hasta: 100, visitantes: 60 }],
  fuentes: [{ fuente: 'Instagram', visitas: 210 }, { fuente: 'Directo', visitas: 120 }, { fuente: 'Link de pública: juani', visitas: 80 }],
  entradas: [{ path: '/', visitas: 360 }, { path: '/mi-cuenta', visitas: 50 }],
  dispositivos: { celular: 270, compu: 45, tablet: 5 },
  embudo: { entraron: 320, eligieron: 150, checkout: 95, compras: 48, compradores: 44 },
};

async function server(page: import('@playwright/test').Page, data: { users?: unknown; stats?: unknown } = {}) {
  await page.route(/rpc\/registered_users$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(data.users ?? usuarios) }));
  await page.route(/rpc\/site_analytics$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(data.stats ?? analiticas) }));
}
const shot = (name: string) => (process.env.OUT ? `${process.env.OUT}/${name}.png` : `test-results/${name}.png`);
const noOverflow = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`usuarios registrados: quién compró y quién no (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    await server(page);
    await page.setViewportSize(size);
    await page.goto('/panel/personas');
    await expect(page.getByRole('heading', { name: 'Usuarios registrados' })).toBeVisible();
    await expect(page.getByText('Se registraron y todavía no compraron')).toBeVisible();
    await expect(page.getByRole('button', { name: /Ana Gómez/ })).toBeVisible();
    await page.getByRole('radio', { name: /Sin entrada/ }).click();
    await expect(page.getByRole('button', { name: /Bruno Paz/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ana Gómez/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Rami Puerta/ })).toHaveCount(0);
    await expect(page.getByText(/1 persona aceptó recibir novedades/)).toBeVisible();
    await page.getByRole('radio', { name: /Cornudos/ }).click();
    await expect(page.getByRole('button', { name: /Bruno Paz/ })).toContainText('Cornudo');
    await page.getByRole('radio', { name: /Infieles/ }).click();
    await expect(page.getByRole('button', { name: /Ana Gómez/ })).toContainText('Infiel');
    await expect(page.getByRole('button', { name: /Bruno Paz/ })).toHaveCount(0);
    await page.getByRole('radio', { name: /Todos/ }).click();
    await page.getByRole('searchbox').fill('sofi');
    await expect(page.getByText('Nadie con esos filtros')).toBeVisible();
    await page.getByRole('searchbox').fill('4011');
    const ana = page.getByRole('button', { name: /Ana Gómez/ });
    await ana.click();
    await expect(ana).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Trago de bienvenida')).toBeVisible();
    await expect(page.getByText(/Sofi Ruiz/)).toBeVisible();
    await expect(page.getByText('$8.000')).toBeVisible();
    expect(await noOverflow(page)).toBe(false);
    await page.screenshot({ path: shot(`personas-${size.width}`), fullPage: true });
  });

  test(`analíticas de la web: visitas, clics y compras (${size.width}px)`, async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    await server(page);
    await page.setViewportSize(size);
    await page.goto('/panel/analiticas');
    await expect(page.getByRole('heading', { name: 'Analíticas de la web' })).toBeVisible();
    await expect(page.getByText('7 personas')).toBeVisible();
    await expect(page.getByRole('group', { name: /Personas que entraron a la web/ })).toBeVisible();
    await expect(page.getByText('14% de los que entraron compró')).toBeVisible();
    await expect(page.getByRole('list', { name: 'De dónde llegan' }).getByText('Instagram', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Clics por parte de la página' }).getByText('Elegí tus entradas')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Clics por parte de la página' }).getByText('430 clics')).toBeVisible();
    await page.getByRole('radio', { name: 'Pago (checkout)' }).click();
    await expect(page.getByRole('list', { name: 'Clics por botón o link' }).getByText('Pagar con Mercado Pago')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Hasta dónde bajan en la portada' }).getByText('Hasta el final')).toBeVisible();
    expect(await noOverflow(page)).toBe(false);
    await page.screenshot({ path: shot(`analiticas-${size.width}`), fullPage: true });
  });
}

test('tema claro del panel', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await server(page);
  await page.addInitScript(() => localStorage.setItem('mc-panel-theme', 'light'));
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const s of ['personas', 'analiticas']) {
    await page.goto(`/panel/${s}`);
    await expect(page.locator('body')).toHaveClass(/panel-light/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.screenshot({ path: shot(`${s}-claro`) });
  }
});

test('analíticas vacías y con error', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await server(page, { stats: {}, users: [] });
  await page.goto('/panel/analiticas');
  await expect(page.getByText('Todavía nadie entró en este período.').first()).toBeVisible();
  await page.goto('/panel/personas');
  await expect(page.getByText('Todavía no se registró nadie')).toBeVisible();
  await page.route(/rpc\/registered_users$/, (r) => r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: JSON.stringify({ message: 'Sin permiso' }) }));
  await page.reload();
  await expect(page.getByText('No pudimos cargar los usuarios.')).toBeVisible();
});

test('la web pública mide visitas y clics sin molestar', async ({ page }) => {
  await realCatalog(page);
  const sent: any[] = [];
  await page.route(/rpc\/track_page_events$/, (r) => { sent.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '1' }); });
  // Playwright marca navigator.webdriver: se apaga solo para esta prueba, para ver que la web manda lo que mide.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.goto('/terminos?utm_source=flyer');
  await page.getByRole('link', { name: 'Privacidad' }).click();
  await expect(page).toHaveURL(/privacidad/);
  await expect.poll(() => sent.flatMap((b) => b.p_events), { timeout: 10_000 }).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'vista', path: '/terminos', source: 'flyer' }),
    expect.objectContaining({ kind: 'clic', path: '/terminos', target: 'Privacidad', section: 'Legales' }),
    expect.objectContaining({ kind: 'vista', path: '/privacidad' }),
  ]));
  expect(new Set(sent.map((b) => b.p_visitor)).size).toBe(1);
  expect(sent[0].p_visitor).toMatch(/^[A-Za-z0-9-]{8,64}$/);
});
