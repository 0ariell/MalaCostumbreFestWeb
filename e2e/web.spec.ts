import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { install, TEST_NOW } from './mock';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

test.describe('web pública', () => {
  test('la pantalla de espera no revela la noche en las etiquetas de la pestaña', async ({ page }) => {
    await install(page, { latency: 20, settings: { site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' } });
    await page.goto('/');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Mala Costumbre by TTF. Muy pronto.');
    await expect(page).toHaveTitle('Mala Costumbre');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Mala Costumbre');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', 'Mala Costumbre by TTF. Muy pronto.');
  });

  test('cuando termina la espera, la portada se abre sola (sin redibujar todo cada segundo)', async ({ page }) => {
    const until = new Date(TEST_NOW.getTime() + 90_000).toISOString();
    await install(page, { latency: 20, settings: { site_gate_enabled: true, site_gate_until: until } });
    await page.goto('/');
    const buy = page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i });
    await expect(page.getByRole('heading', { name: 'Ya casi.' })).toBeVisible();
    await expect(buy).toHaveCount(0);
    await page.clock.fastForward(95_000);
    await expect(buy).toBeVisible();
  });

  test('la portada carga el catálogo con un solo pedido y sin errores', async ({ page }) => {
    const log: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await install(page, { persona: 'cliente', latency: 50, log });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i })).toBeVisible();
    expect(log.filter((l) => l.startsWith('OPTIONS'))).toHaveLength(0);
    // Un pedido para el catálogo y uno chiquito para la lista de fechas (selector de noche).
    expect(log.filter((l) => l.includes('/rpc/ticket_catalog'))).toHaveLength(1);
    // La lista de fechas llega en public_home (PR #222); si no viniera, se pide aparte una sola vez.
    await expect.poll(() => log.some((l) => l.includes('/rpc/public_home')) || log.filter((l) => l.includes('/rest/v1/events')).length === 2).toBe(true);
    expect(log.filter((l) => l.includes('/rest/v1/events')).length).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test('la portada respeta el presupuesto de peso (plan 13 §7)', async ({ page }) => {
    await install(page, { persona: 'cliente', latency: 20 });
    const sizes: Record<string, number> = { script: 0, total: 0 };
    // Cada archivo cuenta una vez: el simulador de Supabase desactiva la caché del navegador, pero un celular real
    // baja una sola vez la misma imagen aunque la página la use en varios lugares (logo de carga y de portada).
    const seen = new Set<string>();
    page.on('response', async (r) => {
      if (!r.url().startsWith('http://localhost') || seen.has(r.url())) return;
      seen.add(r.url());
      const n = (await r.body().catch(() => Buffer.alloc(0))).length;
      sizes.total += n;
      if (r.request().resourceType() === 'script') sizes.script += n;
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    console.log('peso portada (bytes sin comprimir):', sizes);
    // 20/11/2026: 350 → 360 KB sin comprimir por el set de íconos del menú del panel (se comparte con la web); +0,4 %.
    // 23/11/2026: 360 → 365 KB por el rol invitado (permisos compartidos con la web); +0,03 % real, margen para el editor.
    // 25/11/2026: 365 → 390 KB por el PR #219 (mapa de mesas de Vinicius, barra de arriba nueva, animaciones): 384 KB.
    // Es un techo para que no siga creciendo; el objetivo del plan de escalado (F4.4) es bajarlo a < 80 KB comprimido.
    // 04/12/2026 (F4.4): +0,4 KB por leer los datos que mete el Worker y −9 KB por bajar el mapa de mesas y la pantalla de
    // espera solo cuando se usan: 381 KB. Lo que queda es casi todo React (209 KB) y la capa de datos (40 KB).
    // 08/12/2026: +0,1 KB por la dirección (DSN) de Sentry para avisos de error (decisión 008): 386,1 KB.
    // 13/12/2026 (F9.1): medido 387,2 KB con el 2FA de dueños (+0,3 KB en la capa de sesión; su pantalla baja aparte) → techo 388 KB.
    // 22/12/2026 (decisión 022): medido 388,5 KB con la sección del bus en la venta (+0,5 KB) → techo 389 KB.
    // 23/12/2026 (decisión 023): medido 391,4 KB: la tarjeta dice qué lleva sí o sí cada entrada y cuánto suma (+2,9 KB; los
    // textos y la elección del pago bajan aparte) → techo 392 KB.
    // 24/12/2026 (decisión 024): medido 394,4 KB: el tope compartido entre entradas y adicionales, y los textos del VIP según lo
    // que hay cargado (+3 KB) → techo 395 KB.
    // 28/12/2026 (decisión 028): medido 396,3 KB: la sesión también se abre con un código por mail (+1,9 KB; las pantallas del
    // código bajan aparte) → techo 397 KB.
    expect(sizes.script, 'JS de la portada').toBeLessThan(397_000); // +1 KB el 08/12: el store compartido solo baja la base si una pantalla la pidió (F5.5).
    // 25/11/2026: 700 → 800 KB por el logo nuevo de la portada (135 KB contra 20 del anterior) y el PR #219: 793 KB.
    // Desde el 01/12 el logo de carga y el de portada son el mismo archivo (antes se bajaban dos: 216 KB).
    // 05/12/2026 (F4.6): logo en AVIF de 72 KB en vez del WebP de 135 KB: 666 KB → techo 700 KB.
    expect(sizes.total, 'peso total de la portada').toBeLessThan(700_000);
  });

  test('la barra de compra queda a mano en el celular', async ({ page }) => {
    await install(page, { persona: 'cliente', latency: 20 });
    await page.goto('/');
    await page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i }).click();
    await page.getByRole('button', { name: /^Agregar/ }).first().click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole('link', { name: /Pagar/ })).toBeInViewport();
  });

  test('sin saltos de diseño en login, registro y checkout', async ({ page }) => {
    await install(page, { persona: 'cliente', latency: 300 });
    for (const path of ['/login', '/registro', '/checkout']) {
      await page.addInitScript(() => {
        (window as any).__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value; })
          .observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(path);
      await page.waitForTimeout(1200);
      const cls = await page.evaluate(() => (window as any).__cls as number);
      expect(cls, `CLS en ${path}`).toBeLessThan(0.1);
    }
  });

  test('botones y links con tamaño cómodo para el dedo', async ({ page }) => {
    await install(page, { persona: 'cliente', latency: 20 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Sacá tu entrada a partir de|Sacar mi QR|^Comprar$/i })).toBeVisible();
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a[href]')]
        .filter((el) => el.offsetParent && !el.closest('p, li, footer') && !el.matches('.sr-only') && el.getAttribute('href') !== '#contenido')
        .map((el) => ({ t: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30), h: el.getBoundingClientRect().height }))
        .filter((x) => x.h > 0 && x.h < 44));
    expect(small).toEqual([]);
  });

  test('Acceder abre un menú compacto y usable con teclado', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await install(page, { latency: 20 });
    await page.goto('/login');
    const trigger = page.locator('summary').filter({ hasText: 'Acceder' });
    await trigger.press('Enter');
    const menu = page.locator('.account-menu');
    const signIn = menu.getByRole('link', { name: 'Iniciar sesión' });
    await expect(signIn).toBeVisible();
    expect((await menu.boundingBox())!.width).toBeLessThan(240);
    expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await signIn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Tab');
    await expect(signIn).toBeFocused();
    await expect(signIn).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.mouse.click(8, 320);
    await expect(menu).toBeHidden();
  });

  for (const path of ['/', '/login', '/registro', '/terminos', '/arrepentimiento', '/checkout']) {
    test(`accesibilidad sin problemas graves: ${path}`, async ({ page }) => {
      await install(page, { persona: 'cliente', latency: 20 });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      if (path === '/') await expect(page.locator('main h1:visible')).toBeVisible();
      await page.addScriptTag({ path: AXE });
      const violations = await page.evaluate(async () => {
        const r = await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
        return r.violations as { id: string; impact: string; nodes: unknown[] }[];
      });
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    });
  }
});
