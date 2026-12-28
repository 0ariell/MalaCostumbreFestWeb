import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAuthEmail, wantsCodeOnly } from '../../../supabase/functions/send-auth-email/email';

/** Compra e ingreso sin contraseña (decisión 028). */
const res = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
const NOW = '2026-12-28T15:00:00Z';
const user = (created: string, confirmed = NOW, via?: string) => ({ id: 'u', user_metadata: { via }, email: 'ana@example.invalid', created_at: created, email_confirmed_at: confirmed, last_sign_in_at: NOW });
const session = (u: object) => ({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600, user: u });
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
/** Servidor de mentira: anota cada pedido y contesta según la dirección. */
function server(answer: (url: string, body: any, method: string) => { data: unknown; status?: number }) {
  const calls: { url: string; body: any; method: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const call = { url: String(url), body: init.body ? JSON.parse(String(init.body)) : undefined, method: init.method ?? 'GET' };
    calls.push(call);
    const a = answer(call.url, call.body, call.method);
    return res(a.data, a.status);
  }));
  return calls;
}

describe('pedir el código', () => {
  it('al comprar crea la cuenta con los datos; las novedades solo si las aceptó', async () => {
    const calls = server(() => ({ data: {} }));
    const { auth } = await import('./auth');
    const person = { name: ' Ana ', dni: '30111222', birthDate: '1999-03-20' };
    await auth.sendCode(' ana@example.invalid ', { person });
    await auth.sendCode('ana@example.invalid', { person: { ...person, news: true } });
    expect(calls[0]!.body).toMatchObject({ email: 'ana@example.invalid', create_user: true, data: { name: 'Ana', dni: '30111222', birth_date: '1999-03-20', via: 'codigo' } });
    expect(decodeURIComponent(calls[0]!.url)).toMatch(/otp\?redirect_to=https:.*\/login\?codigo=1$/);
    expect(calls[0]!.body.data).not.toHaveProperty('marketing_opt_in');
    expect(calls[1]!.body.data.marketing_opt_in).toBe(true);
  });
  it('si hace menos de un minuto ya salió uno, lo dice en vez de fallar', async () => {
    server(() => ({ data: { error_code: 'over_email_send_rate_limit', msg: 'For security purposes, you can only request this after 40 seconds.' }, status: 429 }));
    const { auth } = await import('./auth');
    await expect(auth.sendCode('ana@example.invalid')).resolves.toBe(false);
    server(() => ({ data: { error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }, status: 429 }));
    await expect(auth.sendCode('ana@example.invalid')).rejects.toThrow('límite de mails');
  });
  it('al ingresar no crea cuentas ni cuenta si el mail existe', async () => {
    const calls = server(() => ({ data: { error_code: 'otp_disabled', msg: 'Signups not allowed for otp' }, status: 422 }));
    const { auth } = await import('./auth');
    await expect(auth.sendCode('nadie@example.invalid')).resolves.toBe(true);
    expect(calls[0]!.body).toMatchObject({ create_user: false });
    await expect(auth.sendCode('nadie@example.invalid', { person: { name: 'A', dni: '1', birthDate: '1999-01-01' } })).rejects.toThrow();
  });
});

describe('confirmar el código', () => {
  const answers = (u: object, change = 200) => (url: string) => url.includes('/verify') ? { data: session(u) } : url.endsWith('/user') ? { data: {}, status: change } : { data: [] };
  it('entra, y no toca la contraseña de una cuenta recién creada con el código o ya confirmada', async () => {
    for (const u of [user('2026-12-28T14:58:00Z', NOW, 'codigo'), user('2026-10-01T00:00:00Z', '2026-10-01T00:05:00Z')]) {
      vi.resetModules();
      const calls = server(answers(u));
      const { auth, authStore } = await import('./auth');
      await auth.verifyCode('ana@example.invalid', '123456');
      expect(authStore.snapshot()?.id).toBe('u');
      expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    }
  });
  it('cuenta registrada antes y sin confirmar: la contraseña que tenía deja de servir', async () => {
    // Hace días, aunque diga que nació con un código; o recién, con contraseña.
    for (const u of [user('2026-12-20T00:00:00Z', NOW, 'codigo'), user('2026-12-28T14:58:00Z')]) {
      vi.resetModules();
      const calls = server(answers(u));
      const { auth, authStore } = await import('./auth');
      await auth.verifyCode('ana@example.invalid', '123456');
      expect(calls.find((c) => c.method === 'PUT')!.body.password).toHaveLength(52);
      expect(authStore.snapshot()?.id).toBe('u');
    }
  });
  it('si no se pudo cambiar esa contraseña, no entra', async () => {
    server(answers(user('2026-12-20T00:00:00Z'), 500));
    const { auth, authStore } = await import('./auth');
    await expect(auth.verifyCode('ana@example.invalid', '123456')).rejects.toThrow();
    expect(authStore.snapshot()).toBeNull();
    // La próxima vez la cuenta ya figura confirmada: igual se cambia.
    vi.resetModules();
    const calls = server(answers(user('2026-12-20T00:00:00Z', '2026-12-28T14:58:00Z')));
    const again = await import('./auth');
    await again.auth.verifyCode('Ana@example.invalid', '654321');
    expect(calls.some((c) => c.method === 'PUT')).toBe(true);
    expect(again.authStore.snapshot()?.id).toBe('u');
  });
  it('si se perdió la respuesta y la cuenta quedó confirmada, el código siguiente igual cambia la contraseña', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const { auth } = await import('./auth');
    await expect(auth.verifyCode('ana@example.invalid', '123456')).rejects.toThrow('No hay conexión');
    const calls = server(answers({ ...user('2026-12-20T00:00:00Z'), last_sign_in_at: '2026-12-28T15:20:00Z' }));
    await auth.verifyCode('ana@example.invalid', '654321');
    expect(calls.some((c) => c.method === 'PUT')).toBe(true);
  });
  it('si el cambio entró y se perdió la respuesta, el reintento vale', async () => {
    let puts = 0;
    server((url) => url.endsWith('/user') ? (puts++ ? { data: { error_code: 'same_password' }, status: 422 } : { data: {}, status: 500 }) : answers(user('2026-12-20T00:00:00Z'))(url));
    const { auth, authStore } = await import('./auth');
    await auth.verifyCode('ana@example.invalid', '123456');
    expect(authStore.snapshot()?.id).toBe('u');
  });
  it('un código equivocado o vencido lo dice claro', async () => {
    server(() => ({ data: { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, status: 403 }));
    const { auth, authStore } = await import('./auth');
    await expect(auth.verifyCode('ana@example.invalid', '000000')).rejects.toThrow('no es correcto o ya venció');
    expect(authStore.snapshot()).toBeNull();
  });
});

describe('mail del código', () => {
  const build = (action: string, opts: object) => buildAuthEmail(action, 'hash', 'https://p.supabase.co', 'https://s.example.org', opts);
  it('lleva el código en el asunto y ningún link de ingreso', () => {
    const m = build('magiclink', { name: 'Ana Paz', code: '482913', codeOnly: true });
    expect(m.subject).toBe('482913 es tu código de Mala Costumbre');
    expect(m.text).toContain('Ana, escribilo');
    expect(m.html + m.text).not.toContain('/auth/v1/verify');
  });
  it('lo decide el pedido y no la cuenta: la compra nunca manda un link', () => {
    expect(wantsCodeOnly('signup', 'https://s.example.org/login?codigo=1')).toBe(true);
    expect(wantsCodeOnly('signup', 'https://s.example.org/login')).toBe(false);
    expect(wantsCodeOnly('signup', '')).toBe(false);
    expect(wantsCodeOnly('magiclink')).toBe(true);
    expect(wantsCodeOnly('recovery', 'https://s.example.org/login?codigo=1')).toBe(false);
  });
  it('un registro común lleva el link y también el código', () => {
    const m = build('signup', { code: '482913' });
    expect(m.text).toContain('/auth/v1/verify');
    expect(m.text).toContain('Si la pantalla te pide un código, es 482913');
    expect(m.subject).not.toContain('482913');
  });
  it('un código con otra forma no se imprime', () => {
    expect(build('magiclink', { code: '<b>1', codeOnly: true }).html).not.toContain('<b>1');
  });
});
