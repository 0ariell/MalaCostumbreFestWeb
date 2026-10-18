import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { install, login } from './mock';
import { realCatalog } from './fixtures/catalog';
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
// Panel y staff en celular: sin problemas graves de accesibilidad (contraste, etiquetas, roles).
for (const path of ['/panel', '/panel/ventas', '/panel/publicas', '/panel/entradas', '/panel/usuarios', '/panel/estado', '/staff/puerta', '/staff/barra']) {
  test(`accesibilidad sin problemas graves: ${path}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(600);
    await page.addScriptTag({ path: AXE });
    const violations = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      return r.violations as { id: string; impact: string; nodes: unknown[] }[];
    });
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}
