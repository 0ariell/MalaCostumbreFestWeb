import { test, expect, type Page } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';
import { FECHA, MARCA, webPublic } from './fixtures/webContent';

// La web pública con lo que publica el dueño en "Editar la web" (rpc/web_public), y la vista previa del editor.

const rail = (page: Page) => page.getByRole('navigation', { name: 'Capítulos' });
const bodyVar = (page: Page, name: string) => page.evaluate((n) => document.body.style.getPropertyValue(n), name);

async function open(page: Page, content: unknown, path = '/') {
  await install(page, { persona: 'cliente', latency: 0 });
  await realCatalog(page);
  await webPublic(page, content);
  await page.goto(path);
  await expect(page.locator('#entradas')).toBeAttached();
}

test.describe('web editable', () => {
  test('identidad publicada editable en cabecera, metadatos, portada y pie', async ({ page }) => {
    await open(page, { marca: { identity: { name: 'Estudio Horizonte', tagline: 'Una nueva fecha', description: 'Eventos de Horizonte',
      showMark: false, coverLogo: '', favicon: '', footer: 'Producción Horizonte', headerCss: 'border-bottom-width: 6px;' } }, fecha: null });
    await expect(page.locator('[data-web-name]')).toHaveText('Estudio Horizonte');
    await expect(page.locator('[data-web-mark]')).toBeHidden();
    await expect(page.locator('[data-hero-logo]')).toHaveCount(0);
    await expect(page.locator('[data-web-footer]')).toHaveText('Producción Horizonte');
    await expect(page.locator('[data-web-header]')).toHaveCSS('border-bottom-width', '6px');
    await expect(page).toHaveTitle(/Estudio Horizonte/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Eventos de Horizonte/);
  });

  test('composición publicada: campaña por dispositivo, agenda y acceso a VIP', async ({ page }) => {
    await open(page, { marca: null, fecha: { composition: { version: 1, enabled: true, sections: [
      { id: 'hero', name: 'Portada', blocks: [
        { id: 'title', kind: 'heading', text: 'Una noche distinta' },
        { id: 'cta', kind: 'button', text: 'Reservá tu lugar', target: 'tickets' },
        { id: 'story', kind: 'notice', text: 'Solo en celular', styles: { tablet: { visible: false } } },
      ] },
      { id: 'future', name: 'Campaña futura', starts: '2099-11-27T22:00', blocks: [{ id: 'futurecopy', kind: 'text', text: 'Futura promoción' }] },
      { id: 'sales', name: 'Venta', blocks: [{ id: 'sale', kind: 'tickets' }] },
    ] } } });
    await expect(page.getByRole('heading', { name: 'Una noche distinta', level: 1 })).toBeVisible();
    await expect(page.getByText('Solo en celular')).toBeVisible();
    await expect(page.getByText('Futura promoción')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Reservá tu lugar' })).toHaveAttribute('href', '#entradas');
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/composicion-publica-celular.png` });
    await page.getByRole('link', { name: 'Reservá tu lugar' }).click();
    await expect(page).toHaveURL(/#entradas$/);
    await page.getByRole('group', { name: 'Tipo de entrada' }).getByRole('button', { name: 'Mesas y VIP' }).click();
    await expect(page.getByRole('heading', { name: 'VIP', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Reservar LA MALA', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Pagar', exact: true })).toHaveAttribute('href', /^\/checkout\?fecha=/);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByText('Solo en celular')).toHaveCount(0);
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/composicion-publica-computadora.png` });
  });

  test('con contenido publicado: textos, secciones, lineup, fotos, preguntas, estilo, logo, cinta y pie', async ({ page }) => {
    await open(page, { marca: MARCA, fecha: FECHA });
    await expect(page.getByText(FECHA.texts.tagline).filter({ visible: true })).toBeVisible();
    await expect(page.getByText('Volaron los QR gratis').filter({ visible: true })).toBeVisible();
    // Estilo: variables en <body class="web">, fuente elegida y botones redondeados.
    expect(await bodyVar(page, '--color-chrome')).toBe('#ff4fa3');
    expect(await bodyVar(page, '--web-btn-radius')).toBe('14px');
    await expect(page.locator('body')).toHaveAttribute('data-title-font', 'anton');
    // Cinta apagada, logo propio y pie.
    await expect(page.locator('[data-web-marquee]')).toBeHidden();
    await expect(page.locator('[data-web-home] img[data-web-logo]')).toBeVisible();
    await expect(page.locator('[data-web-age]')).toHaveText('Solo mayores de 21, con DNI.');
    // Capítulos en el orden publicado, sin VIP (apagado).
    await expect(rail(page).getByRole('button')).toHaveText(['Fecha', 'Entradas', 'Line-up', 'Fotos', 'La noche']);
    await rail(page).getByRole('button', { name: 'Line-up' }).click();
    await expect(page.getByRole('link', { name: 'DJ Destacada' })).toBeVisible();
    await expect(page.getByText('04:00 – 05:30').filter({ visible: true })).toBeVisible();
    await expect(page.getByText('Artista oculto')).toHaveCount(0);
    await rail(page).getByRole('button', { name: 'Fotos' }).click();
    const fotos = page.getByRole('region', { name: 'Fotos' }).getByRole('button');
    await expect(fotos).toHaveCount(2);
    await fotos.first().click();
    const dialog = page.getByRole('dialog', { name: 'Fotos' });
    await expect(dialog.getByRole('img', { name: 'La pista llena de humo' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('img', { name: 'El flyer de la noche' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await rail(page).getByRole('button', { name: 'La noche' }).click();
    await expect(page.getByText('Dembow, Trap, RKT').filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '@otra.cuenta' })).toBeVisible();
    // Preguntas de la marca (las ocultas no).
    await expect(page.locator('#preguntas summary')).toHaveText(['¿Hay guardarropa?']);
  });

  test('en la compu: lineup y fotos debajo de la portada, sin la pestaña VIP', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { marca: MARCA, fecha: FECHA });
    await expect(page.getByRole('heading', { name: 'Line-up' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fotos' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Tipo de entrada' })).toHaveCount(0);
    const order = await page.locator('main h2').evaluateAll((hs) => hs.filter((h) => (h as HTMLElement).offsetParent).map((h) => h.textContent?.trim()));
    expect(order.slice(-3)).toEqual(['Line-up', 'Fotos', 'Preguntas']);
  });

  for (const [name, content] of [['vacío', { marca: null, fecha: null }], ['caído', 'error']] as const) {
    test(`con web_public ${name}, la web es la de siempre`, async ({ page }) => {
      await open(page, content);
      await expect(page.getByText('La noche se nos hizo mala costumbre…').filter({ visible: true })).toBeVisible();
      await expect(page.getByText('Ya se fue la primera tanda').filter({ visible: true })).toBeVisible();
      await expect(page.locator('[data-web-marquee]')).toBeVisible();
      await expect(page.locator('[data-web-home] img')).toHaveCount(0);
      await expect(page.locator('[data-web-age]')).toHaveText('Mayores de 18, con DNI físico.');
      expect(await page.evaluate(() => document.body.getAttribute('style'))).toBeNull();
      await expect(rail(page).getByRole('button')).toHaveText(['Fecha', 'Entradas', 'VIP', 'La noche']);
      await expect(page.locator('#preguntas summary').first()).toHaveText('¿Cómo pago?');
    });
  }

  test('video de portada: mudo y en bucle; con "reducir movimiento", solo la imagen', async ({ page }) => {
    const fecha = { ...FECHA, heroVideo: 'https://tdjcdjnonufvieicazxz.supabase.co/storage/v1/object/public/web/portada.mp4' };
    await open(page, { marca: null, fecha });
    const video = page.locator('video[src$="portada.mp4"]').first();
    await expect(video).toHaveJSProperty('muted', true);
    await expect(video).toHaveJSProperty('loop', true);
    await expect(page.getByRole('button', { name: 'Pausar el video' }).first()).toBeAttached();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByText(FECHA.texts.tagline).filter({ visible: true })).toBeVisible();
    await expect(page.locator('video')).toHaveCount(0);
  });

  test('vista previa del editor: un postMessage cambia la web al instante, sin guardar ni contar', async ({ page }) => {
    await install(page, { persona: 'cliente', latency: 0 });
    await realCatalog(page);
    await webPublic(page, { marca: MARCA, fecha: FECHA });
    const fromPreview: string[] = [];
    page.on('request', (r) => { if (r.frame().url().includes('editor=1') && /web_public|\/rest\/v1\/rpc\/track|analytics/.test(r.url())) fromPreview.push(r.url()); });
    // El panel y la vista previa son del mismo origen: la página de prueba arma el iframe dentro de la web.
    await page.goto('/terminos');
    await page.evaluate(() => {
      (window as any).__ready = 0;
      window.addEventListener('message', (e) => { if (e.data?.type === 'mc-web-preview-ready') (window as any).__ready++; });
      const f = document.createElement('iframe');
      f.src = '/?editor=1'; f.style.width = '390px'; f.style.height = '800px'; f.id = 'vista';
      document.body.append(f);
    });
    await page.waitForFunction(() => (window as any).__ready > 0);
    const frame = page.frameLocator('#vista');
    await page.evaluate(() => {
      const w = (document.getElementById('vista') as HTMLIFrameElement).contentWindow!;
      w.postMessage({ type: 'mc-web-preview', marca: {}, fecha: { texts: { tagline: 'Frase desde el editor' } } }, location.origin);
    });
    await expect(frame.getByText('Frase desde el editor').filter({ visible: true })).toBeVisible();
    // Lo publicado no se pidió ni se guardó: manda el editor.
    await page.evaluate(() => {
      const w = (document.getElementById('vista') as HTMLIFrameElement).contentWindow!;
      w.postMessage({ type: 'mc-web-preview', marca: { ageNote: 'Otra edad' }, fecha: { texts: { tagline: 'Segunda frase' }, marquee: false } }, location.origin);
    });
    await expect(frame.getByText('Segunda frase').filter({ visible: true })).toBeVisible();
    await expect(frame.locator('[data-web-marquee]')).toBeHidden();
    await expect(frame.locator('[data-web-age]')).toHaveText('Otra edad.');
    // La vista previa no pidió lo publicado (no lo guarda) ni contó visitas.
    expect(fromPreview).toEqual([]);
    await expect(frame.getByText(FECHA.texts.tagline)).toHaveCount(0);
  });
});
