import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { install } from './mock';

// F9.2 · CSP sin 'unsafe-inline' en scripts. La vista previa local no aplica dist/_headers, así que cada página se sirve
// acá con la CSP que arma el build (las huellas de sus scripts) y se mira que el navegador no bloquee nada.
const CSP = readFileSync('dist/_headers', 'utf8').split('\n')
  .find((l) => /^\s*Content-Security-Policy:/i.test(l))!.replace(/^\s*Content-Security-Policy:\s*/i, '').trim();

async function withCsp(page: Page) {
  const blocked: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      ((window as unknown as { __csp: string[] }).__csp ??= []).push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  await page.route((url) => url.origin === new URL(page.url() === 'about:blank' ? 'http://localhost' : page.url()).origin || /localhost|127\.0\.0\.1/.test(url.hostname), async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': CSP } });
  });
  return async () => {
    const seen = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
    return [...blocked, ...seen];
  };
}

test.describe('CSP sin unsafe-inline (F9.2)', () => {
  test('la cabecera del build no permite scripts sueltos', () => {
    const scriptSrc = CSP.match(/script-src ([^;]*)/)?.[1] ?? '';
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).toMatch(/'sha256-/);
  });

  const PUBLIC = ['/', '/login', '/registro', '/mi-cuenta', '/terminos', '/privacidad', '/premios', '/prueba', '/no-existe'];
  for (const path of PUBLIC) {
    test(`web pública ${path}: nada bloqueado`, async ({ page }) => {
      await install(page, { latency: 0 });
      const check = await withCsp(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await check()).toEqual([]);
    });
  }

  const STAFF = ['/panel', '/panel/ventas', '/staff/puerta', '/staff/barra'];
  for (const path of STAFF) {
    test(`con sesión de dueño ${path}: nada bloqueado`, async ({ page }) => {
      await install(page, { persona: 'owner', latency: 0 });
      const check = await withCsp(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await check()).toEqual([]);
    });
  }

  test('portada con una compra empezada (islas que cargan después): nada bloqueado', async ({ page }) => {
    await install(page, { latency: 0 });
    const check = await withCsp(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Comprar|Sacá tu entrada|Sacar mi QR/i }).first().click();
    await page.waitForLoadState('networkidle');
    expect(await check()).toEqual([]);
  });
});
