import { test } from '@playwright/test';
import { install } from '../mock';
import { realCatalog } from '../fixtures/catalog';
import { FECHA, MARCA, PHOTO, webPublic } from '../fixtures/webContent';
// Recorrido visual de la web con contenido de "Editar la web" (no es una prueba). Corre con TOUR=1, como e2e/tour.
const OUT = process.env.OUT || '/tmp/claude-0/tour';
const VP = [{ n: 'm', w: 390, h: 844 }, { n: 'd', w: 1440, h: 900 }];

const VARIANTES: Record<string, { marca: unknown; fecha: unknown }> = {
  // Otro color y Anton, botones redondeados, lineup aparte con foto, fotos y preguntas propias.
  anton: { marca: MARCA, fecha: FECHA },
  // Fondo claro, Unbounded, botones rectos, fondo de imagen oscurecido.
  claro: {
    marca: { ...MARCA, logo: '', theme: { bg: '#f4efe6', primary: '#1d1a3a', accent: '#c2185b', titleFont: 'unbounded', buttonShape: 'square', background: { kind: 'color', url: '', dim: 40 } } },
    fecha: { ...FECHA, marquee: true, sections: undefined, gallery: [] },
  },
  // Dela Gothic One, fondo de imagen con oscurecido, lineup pegado a La noche con fotos.
  dela: {
    marca: { theme: { bg: '#050505', primary: '#c6ff3d', accent: '#ff5a1f', titleFont: 'dela', buttonShape: 'pill', background: { kind: 'image', url: PHOTO.humo, dim: 60 } } },
    fecha: { ...FECHA, marquee: true, sections: undefined, lineup: FECHA.lineup.map((a, i) => ({ ...a, photo: i ? PHOTO.logo : PHOTO.board })) },
  },
};

for (const [name, content] of Object.entries(VARIANTES)) {
  for (const vp of VP) {
    test(`web-${name}-${vp.n}`, async ({ page }) => {
      page.setDefaultTimeout(4000);
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page); await webPublic(page, content);
      await page.goto('/'); await page.locator('main h1:visible').waitFor();
      const n = vp.n === 'd' ? 1 : await page.locator('.story-track > *').count();
      for (let i = 0; i < n; i++) {
        await page.screenshot({ path: `${OUT}/${vp.n}-web-${name}-${i}.png` });
        if (vp.n === 'm') await page.mouse.click(vp.w * 0.85, vp.h * 0.2);
        await page.waitForTimeout(600);
      }
      await page.screenshot({ path: `${OUT}/${vp.n}-web-${name}-full.png`, fullPage: true });
      if (vp.n === 'm') { await page.getByRole('navigation', { name: 'Capítulos' }).getByRole('button', { name: 'Fotos' }).click().catch(() => {}); await page.waitForTimeout(500); }
      const foto = page.locator('button[aria-label^="Ver foto"]:visible').first();
      if (await foto.count()) {
        await foto.click().catch(() => {});
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${OUT}/${vp.n}-web-${name}-foto.png` });
      }
    });
  }
}
