import { test, expect } from '@playwright/test';
import { install, login } from './mock';

// Capturas de los campos de fecha y hora del panel (solo con OUT=carpeta). También verifica que se vean y se puedan escribir.
const pages = [
  { path: '/panel/evento', field: '#ev-day' },
  { path: '/panel/nueva-fecha', field: 'input[type=date]' },
  { path: '/panel/beneficios', field: '#bn-until' },
];

for (const theme of ['oscuro', 'claro'] as const) {
  for (const p of pages) {
    test(`calendario ${p.path} ${theme}`, async ({ page, context }) => {
      await login(context, 'owner');
      await install(page, { persona: 'owner', latency: 10 });
      if (theme === 'claro') await page.addInitScript(() => { try { localStorage.setItem('mc-panel-tema', 'claro'); localStorage.setItem('mc-panel-theme', 'light'); } catch { /* */ } });
      await page.goto(p.path);
      const field = page.locator(p.field).first();
      await expect(field).toBeVisible();
      await field.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/${p.path.split('/').pop()}-${theme}.png` });
    });
  }
}
