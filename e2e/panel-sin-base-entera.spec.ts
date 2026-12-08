import { test, expect } from '@playwright/test';
import { install, login } from './mock';

// Plan F5.5: el panel ya no baja "toda la base" (compras, entradas, billeteras, ventas de barra, marcadores de
// sincronización). Cada sección pide lo suyo: los datos básicos de la fecha y sus consultas por página o resumen.
test('el dueño recorre el panel sin bajar toda la base', async ({ page, context }) => {
  const asked: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/rest/v1/') && r.method() !== 'OPTIONS') asked.push(u.pathname.replace('/rest/v1/', '')); });
  await login(context, 'owner');
  await install(page, { persona: 'owner', latency: 0 });
  await page.goto('/panel');
  await expect(page.getByRole('region', { name: 'Para resolver' })).toBeVisible();
  for (const section of ['ventas', 'entradas', 'evento', 'compradores']) {
    await page.goto(`/panel/${section}`);
    await expect(page.locator('main .panel-route')).not.toContainText('Cargando', { timeout: 10_000 });
  }
  expect(asked).toContain('events');
  for (const t of ['rpc/sync_markers', 'tickets', 'wallets', 'bar_sales']) expect(asked, t).not.toContain(t);
});
