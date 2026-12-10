import { test } from '@playwright/test';
import { install, login } from '../mock';
import { realCatalog } from '../fixtures/catalog';
// Recorrido visual del panel y las apps de staff (no es una prueba): TOUR=1 OUT=/carpeta npx playwright test e2e/tour/panel
const OUT = process.env.OUT || '/tmp/claude-0/tour-panel';
const VP = [{ n: 'm', w: 390, h: 844 }, { n: 'd', w: 1440, h: 900 }];
const PAGES = ['', 'ventas', 'publicas', 'beneficios', 'compradores', 'estado', 'entradas', 'barra', 'evento', 'usuarios', 'operacion', 'celulares', 'blacklist', 'auditoria', 'bandeja'];
test.skip(!process.env.TOUR, 'solo con TOUR=1');
for (const vp of VP) {
  for (const p of PAGES) {
    test(`panel-${p || 'inicio'}-${vp.n}`, async ({ page, context }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
      await page.goto(`/panel${p ? `/${p}` : ''}`); await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${vp.n}-${p || 'inicio'}.png`, fullPage: true });
    });
  }
  for (const [n, url, who] of [['puerta', '/staff/puerta', 'owner'], ['barra', '/staff/barra', 'owner']] as const) {
    test(`staff-${n}-${vp.n}`, async ({ page, context }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await login(context, who);
      await install(page, { persona: who, latency: 0 }); await realCatalog(page);
      await page.goto(url); await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${vp.n}-staff-${n}.png`, fullPage: true });
    });
  }
}
