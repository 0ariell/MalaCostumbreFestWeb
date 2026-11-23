import { test, expect, type BrowserContext, type Page, type Route } from '@playwright/test';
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

  // El esquema de la página: la frase está en Portada. Se guarda sola (sin botón Guardar).
  await page.getByRole('button', { name: /^Portada/ }).click();
  await page.getByLabel('Frase de la portada').fill('La noche vuelve, más mala que nunca');
  await expect(page.locator('.ew-status').first()).toContainText('Guardando');
  await expect.poll(() => calls.save.at(-1)?.p_content?.texts?.tagline, { timeout: 8000 }).toBe('La noche vuelve, más mala que nunca');
  expect(calls.save.at(-1).p_scope).toBe(E20);
  await expect(page.locator('.ew-status').first()).toContainText('Cambios sin publicar: 1');

  // Un artista nuevo.
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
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

  // Publicar muestra "Qué cambia" antes: cada cambio, legible y con su campo.
  await page.locator('.ew-toolbar').getByRole('button', { name: 'Publicar' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('los textos y el lineup');
  await expect(dialog.getByRole('button', { name: /^Frase de la portada: ".*" → "La noche vuelve, más mala que nunca"/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Lineup: \+1 artista: DJ Prueba/ })).toBeVisible();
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
  await page.getByRole('button', { name: /^Estilo/ }).click();
  await page.getByText('Rojo perreo').click();
  await expect.poll(() => calls.save.at(-1)?.p_content?.theme?.primary, { timeout: 8000 }).toBe('#ff3b3b');
  expect(calls.save.at(-1).p_scope).toBe('marca');
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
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

const tagline = 'La noche se nos hizo mala costumbre…';
const desk = { width: 1440, height: 900 };
const preview = (page: Page) => page.frameLocator('iframe[title="Vista previa de la web"]');
async function openEditor(page: Page, context: BrowserContext, calls: Calls = { save: [], publish: [], discard: [] }) {
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 20 });
  await editorMocks(page, calls);
  await page.goto('/panel/editar-web');
  await expect(page.getByRole('button', { name: /^Portada/ })).toBeVisible();
  return calls;
}

test.describe('compu con mouse', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: desk });
test('tocar un texto en la vista previa abre su campo en el panel (y al revés)', async ({ page, context }) => {
  await page.setViewportSize(desk);
  await openEditor(page, context);
  const web = preview(page);
  // En la compu, la web de la derecha: la frase de la portada está marcada para el editor.
  const frase = web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first();
  await expect(frase).toBeVisible({ timeout: 15000 });
  await frase.click();
  await expect(page.getByRole('heading', { name: 'Portada' })).toBeVisible();
  await expect(page.getByLabel('Frase de la portada')).toBeFocused();
  // Tocar una sección la abre.
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
  await web.locator('[data-edit="texts.doors"]').filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { name: 'La noche' })).toBeVisible();
  await expect(page.getByLabel('Horario de puertas')).toBeFocused();
  // Al revés: enfocar otro campo manda a la web a esa parte y la resalta.
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
  await page.getByRole('button', { name: /^Portada/ }).click();
  await expect(web.locator('.mc-edit-box[data-flash]')).toBeAttached();
  // Doble clic edita la frase ahí mismo (en la compu) y el panel la guarda.
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
  await frase.dblclick();
  const ghost = web.locator('.mc-edit-ghost');
  await expect(ghost).toBeFocused();
  await page.keyboard.type('Escrita en la web');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Frase de la portada')).toHaveValue('Escrita en la web');
  await expect(web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first()).toHaveText('Escrita en la web');
});
});

test('celular: la web a pantalla completa y tocar algo abre sus ajustes en una hoja', async ({ page, context }) => {
  await openEditor(page, context);
  await page.getByRole('tab', { name: 'Ver' }).click();
  await expect(page.getByRole('button', { name: 'Volver a editar' })).toBeVisible();
  const web = preview(page);
  await web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Ajustes: Portada' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Frase de la portada').fill('Desde la hoja');
  await expect(web.getByText('Desde la hoja').filter({ visible: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cerrar los ajustes' }).click();
  await page.getByRole('button', { name: 'Volver a editar' }).click();
  await expect(page.getByRole('button', { name: /^Portada/ })).toBeVisible();
});

test('reordenar y ocultar secciones (arrastrar y teclado)', async ({ page, context }) => {
  const calls = await openEditor(page, context);
  const order = () => (calls.save.at(-1)?.p_content?.sections ?? []).map((s: any) => s.id);
  // Teclado: con la manija enfocada, flecha abajo.
  await page.getByRole('button', { name: /^Mover Mesas y VIP/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(order, { timeout: 8000 }).toEqual(['portada', 'entradas', 'lineup', 'vip', 'noche', 'galeria', 'preguntas']);
  await expect(page.getByRole('button', { name: /^Mover Mesas y VIP \(lugar 2/ })).toBeFocused();
  // Arrastrar: La noche arriba de todo.
  const handle = page.getByRole('button', { name: /^Mover La noche/ });
  const box = (await handle.boundingBox())!;
  const top = (await page.getByRole('button', { name: /^Mover Lineup/ }).boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x, box.y + box.height / 2 - ((box.y - top.y + 20) * i) / 8);
  await page.mouse.up();
  await expect.poll(order, { timeout: 8000 }).toEqual(['portada', 'entradas', 'noche', 'lineup', 'vip', 'galeria', 'preguntas']);
  // El ojo oculta la sección.
  await page.getByRole('button', { name: 'Mostrar Lineup en la web' }).click();
  await expect.poll(() => calls.save.at(-1)?.p_content?.sections?.find((s: any) => s.id === 'lineup')?.on, { timeout: 8000 }).toBe(false);
});

test('deshacer y rehacer (botones y teclado)', async ({ page, context }) => {
  const calls = await openEditor(page, context);
  await page.getByRole('button', { name: /^Portada/ }).click();
  const field = page.getByLabel('Frase de la portada');
  await field.fill('Primera');
  await expect.poll(() => calls.save.at(-1)?.p_content?.texts?.tagline, { timeout: 8000 }).toBe('Primera');
  const undoBtn = page.locator('.ew-toolbar').getByRole('button', { name: 'Deshacer' });
  await undoBtn.click();
  await expect(field).toHaveValue(tagline);
  await expect.poll(() => calls.save.at(-1)?.p_content?.texts?.tagline, { timeout: 8000 }).toBe(tagline);
  await expect(undoBtn).toBeDisabled();
  await expect(page.locator('[data-target="texts.tagline"]').getByText('Por defecto')).toBeVisible();
  await page.keyboard.press('Control+Shift+Z');
  await expect(field).toHaveValue('Primera');
  await page.keyboard.press('Control+Z');
  await expect(field).toHaveValue(tagline);
});

test('qué cambia: tocar un cambio lleva a su campo', async ({ page, context }) => {
  await openEditor(page, context);
  await page.getByRole('button', { name: /^La noche/ }).click();
  await page.getByLabel('Horario de puertas').fill('00:30');
  await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
  await page.locator('.ew-toolbar').getByRole('button', { name: 'Publicar' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Horario de puertas');
  await dialog.getByRole('button', { name: /^Horario de puertas/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel('Horario de puertas')).toBeFocused();
});

test('paleta desde una imagen y herencia de colores de la marca', async ({ page, context }) => {
  const calls = await openEditor(page, context);
  await page.getByRole('button', { name: /^Estilo/ }).click();
  await expect(page.getByText('Esta fecha usa el estilo de')).toBeVisible();
  const colores = page.locator('[data-target="estilo.colores"]');
  await expect(colores.getByText('De la marca')).toBeVisible();
  await page.locator('.ew-palettes input[type=file]').setInputFiles('public/brand/mala-costumbre-ttf-board.jpg');
  const props = page.getByRole('list', { name: 'Combinaciones propuestas' }).getByRole('button');
  await expect(props.first()).toBeVisible();
  expect(await props.count()).toBeGreaterThanOrEqual(2);
  await props.first().click();
  await expect.poll(() => calls.save.at(-1)?.p_content?.theme?.bg, { timeout: 8000 }).toMatch(/^#[0-9a-f]{6}$/);
  // Solo guarda lo que la fecha cambia: la letra sigue siendo la de la marca.
  expect(calls.save.at(-1).p_content.theme.titleFont).toBeUndefined();
  await expect(page.locator('.ew-warn')).toHaveCount(0);
  await expect(colores.getByText('Cambiado para esta fecha')).toBeVisible();
  await colores.getByRole('button', { name: 'Volver al de la marca' }).click();
  await expect.poll(() => calls.save.at(-1)?.p_content?.theme ?? null, { timeout: 8000 }).toBeNull();
});

test('buscar ajuste lleva al campo (y a la marca si hace falta)', async ({ page, context }) => {
  const calls = await openEditor(page, context);
  await page.getByLabel('Buscar ajuste').fill('instagram');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Qué editás')).toHaveValue('marca');
  await expect(page.getByLabel('Instagram')).toBeFocused();
  await page.getByLabel('Instagram').fill('mala.costumbre.ok');
  await expect.poll(() => calls.save.at(-1)?.p_content?.instagram, { timeout: 8000 }).toBe('mala.costumbre.ok');
  expect(calls.save.at(-1).p_scope).toBe('marca');
});

test('sin red: el borrador queda en el navegador y se guarda solo al volver', async ({ page, context }) => {
  const calls = await openEditor(page, context);
  let down = true;
  await page.route(/rest\/v1\/rpc\/owner_web_save$/, (r) => (down ? r.abort('internetdisconnected') : r.fallback()));
  await page.getByRole('button', { name: /^Portada/ }).click();
  await page.getByLabel('Frase de la portada').fill('Sin señal');
  await expect(page.locator('.ew-status').first()).toContainText('se reintenta solo', { timeout: 8000 });
  expect(await page.evaluate((id) => sessionStorage.getItem(`mc-editor-web-borrador:${id}`), E20)).toContain('Sin señal');
  down = false;
  await expect.poll(() => calls.save.at(-1)?.p_content?.texts?.tagline, { timeout: 15000 }).toBe('Sin señal');
  await expect(page.locator('.ew-status').first()).toContainText('Cambios sin publicar');
});

// Capturas para revisar a ojo (solo con OUT=carpeta): cada estado importante, celular y compu.
test.describe('capturas del editor', () => {
  test.skip(!process.env.OUT, 'solo con OUT');
  for (const vp of [{ width: 390, height: 844 }, desk]) {
    test(`capturas ${vp.width}`, async ({ page, context }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(vp);
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 20 });
      await editorMocks(page, { save: [], publish: [], discard: [] }, [
        { id: 2, at: day(-1), by: 'Martina Owner' }, { id: 1, at: day(-3), by: 'Thomas' },
      ]);
      await page.goto('/panel/editar-web');
      await expect(page.getByRole('button', { name: /^Portada/ })).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `esquema-${vp.width}`);
      await page.getByRole('button', { name: /^Lineup/ }).click();
      await page.getByRole('button', { name: 'Agregar artista' }).click();
      await page.getByLabel('Nombre', { exact: true }).fill('DJ con un nombre bastante largo');
      await page.waitForTimeout(600);
      await shot(page, `detalle-lineup-${vp.width}`);
      await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
      const web = preview(page);
      if (vp.width < 1024) {
        await page.getByRole('tab', { name: 'Ver' }).click();
        await page.waitForTimeout(1500);
        await shot(page, `vista-completa-${vp.width}`);
        await web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first().click();
        await page.waitForTimeout(900);
        await shot(page, `hoja-movil-${vp.width}`);
        await page.getByRole('button', { name: 'Cerrar los ajustes' }).click();
        await page.getByRole('button', { name: 'Volver a editar' }).click();
      } else {
        await web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first().hover();
        await page.waitForTimeout(300);
        await shot(page, `vista-hover-${vp.width}`);
        await web.locator('[data-edit="texts.tagline"]').filter({ visible: true }).first().click();
        await page.waitForTimeout(700);
        await shot(page, `seleccion-${vp.width}`);
        await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
      }
      await page.getByRole('button', { name: /^Estilo/ }).click();
      await page.locator('.ew-palettes input[type=file]').setInputFiles('public/brand/mala-costumbre-ttf-board.jpg');
      await expect(page.getByRole('list', { name: 'Combinaciones propuestas' })).toBeVisible();
      await page.locator('.ew-palettes').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await shot(page, `paleta-${vp.width}`);
      await page.getByRole('list', { name: 'Combinaciones propuestas' }).getByRole('button').first().click();
      await page.locator('[data-target="estilo.colores"]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      await shot(page, `estilo-herencia-${vp.width}`);
      await page.locator('[data-target="estilo.letra"]').scrollIntoViewIfNeeded();
      await shot(page, `letras-${vp.width}`);
      await page.locator('.ew-toolbar').getByRole('button', { name: 'Publicar' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, `que-cambia-${vp.width}`);
      await page.getByRole('button', { name: 'Seguir editando' }).click();
      await page.getByRole('button', { name: 'Volver al esquema de la página' }).click();
      await page.getByLabel('Buscar ajuste').fill('col');
      await shot(page, `buscar-${vp.width}`);
    });
  }

  test('captura tema claro', async ({ page, context }) => {
    await page.setViewportSize(desk);
    await page.addInitScript(() => localStorage.setItem('mc-panel-theme', 'light'));
    await openEditor(page, context);
    await page.waitForTimeout(1500);
    await shot(page, 'esquema-claro-1440');
    await page.getByRole('button', { name: /^Estilo/ }).click();
    await page.waitForTimeout(600);
    await shot(page, 'estilo-claro-1440');
  });
});
