import { test, expect, type Page, type Route } from '@playwright/test';
import { install, login } from './mock';

// Panel → Editar la web (solo dueños): borrador que se guarda solo, publicar y la vista previa en vivo.
const E20 = 'd7138412-78d0-4091-831a-7864c674dc00';
const E27 = 'e7777777-0000-0000-0000-000000000027';
const day = (d: number) => new Date(Math.floor(Date.now() / 864e5) * 864e5 + d * 864e5 + 2 * 3600e3).toISOString();
const MINE = [
  { id: E20, name: 'Mala Costumbre', starts_at: day(1), venue: 'Sucht', status: 'en_venta', cover: null, capacity: 400, roles: ['owner'], sold: 10, quota: 400, revenue: 0, inside: 0 },
  { id: E27, name: 'Mala Costumbre X Vinicius', starts_at: day(8), venue: 'Sucht', status: 'borrador', cover: null, capacity: 400, roles: ['owner'], sold: 0, quota: 400, revenue: 0, inside: 0 },
];
const shot = (page: Page, name: string) => process.env.OUT ? page.screenshot({ path: `${process.env.OUT}/${name}.png`, fullPage: false }) : Promise.resolve();
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

interface Calls { save: any[]; publish: any[]; discard: any[] }
async function editorMocks(page: Page, calls: Calls, versions: unknown[] = []) {
  await page.route(/rest\/v1\/rpc\/my_events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(MINE) }));
  const rpc = (name: string, body: (req: any) => unknown) => page.route(new RegExp(`rest/v1/rpc/${name}$`), (r: Route) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body(r.request().postDataJSON())) });
  });
  await rpc('owner_web_get', () => ({ draft: null, published: null, draft_at: null, published_at: null, versions }));
  await rpc('owner_web_save', (b) => { calls.save.push(b); return null; });
  await rpc('owner_web_publish', (b) => { calls.publish.push(b); return null; });
  await rpc('owner_web_discard', (b) => { calls.discard.push(b); return null; });
  await rpc('web_public', () => ({ marca: null, fecha: null }));
  // La web de adentro del iframe: anota lo que le manda el panel y avisa que está lista (como hará la web real).
  await page.addInitScript(() => {
    // (El iframe arranca en about:blank y reusa la misma ventana: lo de la dirección se mira recién al llegar cada mensaje.)
    if (window.top === window) return;
    (window as any).__preview = [];
    addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.type === 'mc-web-preview') (window as any).__preview.push(e.data); });
    addEventListener('load', () => { if (location.search.includes('editor=1')) parent.postMessage({ type: 'mc-web-preview-ready' }, location.origin); });
  });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
}

test('el dueño edita la frase y el lineup de una fecha, se guarda solo y publica', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = { save: [], publish: [], discard: [] };
  await editorMocks(page, calls);
  await page.goto('/panel/editar-web');
  await expect(page.getByRole('heading', { name: 'Editar la web' })).toBeVisible();
  await expect(page.getByLabel('Qué editás')).toHaveValue(E20);

  // La frase de la portada: se guarda sola (sin botón Guardar).
  await page.getByLabel('Frase de la portada').fill('La noche vuelve, más mala que nunca');
  await expect(page.locator('.ew-status')).toContainText('Guardando');
  await expect.poll(() => calls.save.at(-1)?.p_content?.texts?.tagline, { timeout: 8000 }).toBe('La noche vuelve, más mala que nunca');
  expect(calls.save.at(-1).p_scope).toBe(E20);
  await expect(page.locator('.ew-status')).toContainText('Guardado');

  // Un artista nuevo.
  await page.getByRole('button', { name: /^Lineup/ }).click();
  await page.getByRole('button', { name: 'Agregar artista' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('DJ Prueba');
  await page.getByLabel('Horario', { exact: true }).fill('03:00 – 04:00');
  await expect.poll(() => (calls.save.at(-1)?.p_content?.lineup ?? []).map((a: any) => a.name), { timeout: 8000 }).toContain('DJ Prueba');
  const artist = calls.save.at(-1).p_content.lineup.find((a: any) => a.name === 'DJ Prueba');
  expect(artist.time).toBe('03:00 – 04:00');

  // La vista previa recibió lo que se está editando (marca y fecha juntas).
  const frame = page.frameLocator('iframe[title="Vista previa de la web"]');
  await expect(page.locator('iframe[title="Vista previa de la web"]')).toHaveAttribute('src', `/?fecha=${E20}&editor=1`);
  await expect.poll(async () => {
    const msgs = await frame.locator('body').evaluate(() => (window as any).__preview ?? []);
    const last = msgs.at(-1);
    return last && last.marca?.theme && last.fecha?.texts?.tagline;
  }, { timeout: 8000 }).toBe('La noche vuelve, más mala que nunca');

  // La web avisó que está lista ("ready") y el panel lo muestra.
  await expect(page.locator('.ew-preview-note')).toHaveText(/En vivo/);

  // Publicar pide confirmación con un resumen.
  await page.locator('.ew-toolbar').getByRole('button', { name: 'Publicar' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('los textos y el lineup');
  await dialog.getByRole('button', { name: 'Publicar' }).click();
  await expect.poll(() => calls.publish.length).toBe(1);
  expect(calls.publish[0]).toEqual({ p_scope: E20 });
});

test('toda la marca: tema armado y preguntas frecuentes', async ({ page, context }) => {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  const calls: Calls = { save: [], publish: [], discard: [] };
  await editorMocks(page, calls);
  await page.goto('/panel/editar-web');
  await page.getByLabel('Qué editás').selectOption('marca');
  await page.getByText('Rojo perreo').click();
  await expect.poll(() => calls.save.at(-1)?.p_content?.theme?.primary, { timeout: 8000 }).toBe('#ff3b3b');
  expect(calls.save.at(-1).p_scope).toBe('marca');
  await page.getByRole('button', { name: /^Preguntas frecuentes/ }).click();
  await page.getByRole('button', { name: 'Agregar pregunta' }).click();
  await page.getByLabel('Pregunta', { exact: true }).last().fill('¿Hay guardarropa?');
  await expect.poll(() => (calls.save.at(-1)?.p_content?.faq ?? []).map((f: any) => f.q), { timeout: 8000 }).toContain('¿Hay guardarropa?');
});

test('una pública no ve "Editar la web" ni puede abrirla', async ({ page, context }) => {
  await login(context, 'rrpp');
  await install(page, { persona: 'rrpp', latency: 20 });
  await page.addInitScript(() => localStorage.setItem('mc-fecha-elegida', '1'));
  await page.goto('/panel/editar-web');
  await expect(page.getByText('No tenés acceso a esta sección.')).toBeVisible();
  await page.getByRole('button', { name: 'Más' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Editar la web' })).toHaveCount(0);
});

// Capturas para revisar a ojo (solo con OUT=carpeta): marca y fecha, celular y compu.
test.describe('capturas del editor', () => {
  test.skip(!process.env.OUT, 'solo con OUT');
  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`capturas ${vp.width}`, async ({ page, context }) => {
      await page.setViewportSize(vp);
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 20 });
      await editorMocks(page, { save: [], publish: [], discard: [] }, [
        { id: 2, at: day(-1), by: 'Martina Owner' }, { id: 1, at: day(-3), by: 'Thomas' },
      ]);
      await page.goto('/panel/editar-web');
      await expect(page.getByLabel('Frase de la portada')).toBeVisible();
      await page.waitForTimeout(800);
      await shot(page, `fecha-${vp.width}`);
      await page.getByRole('button', { name: /^Lineup/ }).click();
      await page.getByRole('button', { name: /^Secciones/ }).click();
      await page.waitForTimeout(400);
      await shot(page, `fecha-lineup-${vp.width}`);
      await page.getByRole('button', { name: 'Agregar artista' }).click();
      await page.getByLabel('Nombre', { exact: true }).fill('DJ con un nombre bastante largo');
      await page.waitForTimeout(300);
      await shot(page, `fecha-artista-${vp.width}`);
      if (vp.width < 1024) { await page.getByRole('tab', { name: 'Ver' }).click(); await page.waitForTimeout(800); await shot(page, `fecha-ver-${vp.width}`); await page.getByRole('tab', { name: 'Editar' }).click(); }
      await page.getByLabel('Qué editás').selectOption('marca');
      await expect(page.getByText('Temas armados')).toBeVisible();
      await page.waitForTimeout(800);
      await shot(page, `marca-${vp.width}`);
      await page.getByText('Papel (claro)').click();
      await page.getByLabel('Acento', { exact: true }).fill('#eeeeee');
      await page.waitForTimeout(300);
      await page.locator('.ew-warn').scrollIntoViewIfNeeded();
      await shot(page, `marca-aviso-${vp.width}`);
      await page.getByRole('button', { name: 'Más opciones del editor' }).click();
      await shot(page, `menu-${vp.width}`);
      await page.getByRole('menuitem', { name: /Historial/ }).click();
      await expect(page.getByRole('dialog')).toContainText('Volver a esta');
      await shot(page, `historial-${vp.width}`);
    });
  }

  test('captura tema claro', async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });
    await editorMocks(page, { save: [], publish: [], discard: [] });
    await page.addInitScript(() => localStorage.setItem('mc-panel-theme', 'light'));
    await page.goto('/panel/editar-web');
    await page.getByLabel('Qué editás').selectOption('marca');
    await expect(page.getByText('Temas armados')).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, 'marca-claro-1440');
  });
});
