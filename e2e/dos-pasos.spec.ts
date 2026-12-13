import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { install, USERS } from './mock';
import { realCatalog } from './fixtures/catalog';

// F9.1 · 2FA de dueños: el panel pide activarlo (QR + código) o escribir el código; la puerta solo si ya está activado.
const cors = { 'access-control-allow-origin': '*' };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (aal: 'aal1' | 'aal2') => `${b64({ alg: 'HS256' })}.${b64({ sub: USERS.owner.id, aal })}.firma`;
const FACTOR = { id: 'f0000000-0000-4000-8000-000000000001', factor_type: 'totp', status: 'verified', friendly_name: 'Celular' };
const QR = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')}`;

async function signIn(ctx: BrowserContext, aal: 'aal1' | 'aal2', factors: object[]) {
  const session = { access_token: token(aal), refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { ...USERS.owner, factors } };
  await ctx.addInitScript((s) => { try { if (!sessionStorage.getItem('dp-set')) { localStorage.setItem('mc-auth-session', s); sessionStorage.setItem('dp-set', '1'); } } catch { /* */ } }, JSON.stringify(session));
}

/** Supabase Auth simulado: alta del factor, desafío y verificación (el código bueno es 123456). */
async function authRoutes(page: Page, factors: object[]) {
  const state = { factors: [...factors], verified: false, enrolled: 0 };
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  await page.route(/\/auth\/v1\/user$/, (r) => r.fulfill(json({ ...USERS.owner, factors: state.factors })));
  await page.route(/\/auth\/v1\/factors$/, (r) => { state.enrolled++; r.fulfill(json({ id: 'f-nuevo', type: 'totp', totp: { qr_code: QR, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Mala%20Costumbre:owner@example.com?secret=JBSWY3DPEHPK3PXP' } })); });
  await page.route(/\/auth\/v1\/factors\/[^/]+\/challenge$/, (r) => r.fulfill(json({ id: 'ch-1', expires_at: 0 })));
  await page.route(/\/auth\/v1\/factors\/([^/]+)\/verify$/, (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    if (body.code !== '123456') return r.fulfill(json({ code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }, 422));
    const id = r.request().url().match(/factors\/([^/]+)\/verify/)![1];
    state.factors = [{ ...FACTOR, id }]; state.verified = true;
    return r.fulfill(json({ access_token: token('aal2'), refresh_token: 'r2', expires_in: 3600, token_type: 'bearer', user: { ...USERS.owner, factors: state.factors } }));
  });
  return state;
}

test('dueño sin 2FA: el panel le pide activarlo, con QR y código, y después entra', async ({ page, context }) => {
  await signIn(context, 'aal1', []);
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  const state = await authRoutes(page, []);
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Protegé tu cuenta de dueño' })).toBeVisible();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('img', { name: 'Código QR para la app de verificación' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en la app/ })).toHaveAttribute('href', /^otpauth:/);
  await page.getByText('No puedo escanear').click();
  await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  const code = page.getByLabel('Código de 6 números');
  await code.fill('111111');
  await page.getByRole('button', { name: 'Activar y entrar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'El código no coincide' })).toBeVisible();
  await code.fill('12 34 56');
  await expect(code).toHaveValue('123456');
  await page.getByRole('button', { name: 'Activar y entrar' }).click();
  await expect(page.getByRole('heading', { name: /hola/i })).toBeVisible();
  expect(state.enrolled).toBe(1);
  expect(state.verified).toBe(true);
});

test('dueño con 2FA: escribe el código de la app y entra; con el segundo paso ya hecho no se le pregunta', async ({ page, context }) => {
  await signIn(context, 'aal1', [FACTOR]);
  await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
  await authRoutes(page, [FACTOR]);
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Escribí el código de tu app' })).toBeVisible();
  await page.getByLabel('Código de 6 números').fill('123456');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /hola/i })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /hola/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Escribí el código de tu app' })).toHaveCount(0);
});

test('puerta: con 2FA activado pide el código; sin activarlo no frena a nadie', async ({ browser }) => {
  for (const [factors, asks] of [[[FACTOR], true], [[], false]] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(context, 'aal1', [...factors]);
    await install(page, { persona: 'owner', latency: 0 }); await realCatalog(page);
    await authRoutes(page, [...factors]);
    await page.goto('/staff/puerta');
    if (asks) await expect(page.getByRole('heading', { name: 'Escribí el código de tu app' })).toBeVisible();
    else {
      await expect(page.locator('.staff-title').first()).toBeVisible();
      await expect(page.getByRole('heading', { name: /Escribí el código|Protegé tu cuenta/ })).toHaveCount(0);
    }
    await context.close();
  }
});
