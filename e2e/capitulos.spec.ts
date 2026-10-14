import { test, expect } from '@playwright/test';
import { install } from './mock';
import { realCatalog } from './fixtures/catalog';
test('portada: al volver de a un capítulo, la línea retrocede sin saltos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { persona: 'cliente', latency: 0 }); await realCatalog(page);
  await page.goto('/'); await page.waitForTimeout(800);
  const next = page.getByRole('button', { name: 'Capítulo siguiente' });
  for (let i = 0; i < 3; i++) { await next.click(); await page.waitForTimeout(700); }
  // registra el capítulo actual cada 16 ms mientras vuelve de a uno
  await page.evaluate(() => { (window as any).log = []; const nav = document.querySelector('nav[aria-label="Capítulos"]')!; const t = setInterval(() => (window as any).log.push(nav.querySelector('[aria-current="step"]')?.textContent), 16); setTimeout(() => clearInterval(t), 4000); });
  const prev = page.getByRole('button', { name: 'Capítulo anterior' });
  for (let i = 0; i < 3; i++) { await prev.click(); await page.waitForTimeout(150); }
  await page.waitForTimeout(1200);
  const log: string[] = await page.evaluate(() => (window as any).log);
  const seq = log.filter((x, i) => x !== log[i - 1]);
  console.log(seq.join(' > '));
  expect(seq).toEqual(['La noche', 'VIP', 'Entradas', 'Fecha']);
});
