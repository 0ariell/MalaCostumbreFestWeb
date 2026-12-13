import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// F9.1: las funciones del servidor que actúan por un dueño frenan a una sesión sin el segundo paso (403) antes de hacer
// nada. Deno, Supabase Auth y la base simulados; devolver-pago tiene su propia prueba (devolverPago.test.ts).
type Handler = (req: Request) => Promise<Response>;
const handlers: Record<string, Handler> = {};
const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'tok' };
const EVENT = 'e0000000-0000-4000-8000-000000000001';
const OTHER = '99999999-0000-4000-8000-000000000009';
const FUNCS = ['conciliar-mp', 'conciliar-auto', 'borrar-cuenta', 'entorno-prueba'] as const;

beforeAll(async () => {
  for (const name of FUNCS) {
    vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handlers[name] = h; } });
    await import(`../../supabase/functions/${name}/index.ts`);
  }
});
afterEach(() => vi.unstubAllGlobals());

/** La base dice que es dueño; el segundo paso lo decide `mfa`. Anota todo lo que se pide después del control. */
function setup(mfa: boolean) {
  const after: string[] = [];
  let checked = false;
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: () => {} });
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
    const u = String(input);
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: 'owner-1', email: 'owner@example.com' });
    if (u.includes('/rpc/owner_mfa_ok_for')) { checked = true; return Response.json(mfa); }
    if (checked) after.push(u.replace('https://db.test', ''));
    if (u.includes('/rest/v1/event_roles')) return Response.json([{ role: 'owner', event_id: EVENT }]);
    if (u.includes('/rest/v1/events?')) return Response.json([{ is_sandbox: true, sandbox_closed_at: null }]);
    if (u.includes('/rest/v1/profiles')) return Response.json([{ name: 'Lucía', email: 'lucia@example.com' }]);
    if (u.includes('mercadopago.com')) return Response.json({ results: [], paging: { total: 0 } });
    return Response.json([]);
  }));
  return { after, wasChecked: () => checked };
}

const BODIES: Record<(typeof FUNCS)[number], object> = {
  'conciliar-mp': { eventId: EVENT },
  'conciliar-auto': { eventId: EVENT },
  'borrar-cuenta': { user_id: OTHER, confirm: 'lucia@example.com', event_id: EVENT },
  'entorno-prueba': { action: 'crear_usuario', eventId: EVENT, role: 'cliente', name: 'Prueba' },
};
const call = (name: (typeof FUNCS)[number]) => handlers[name](new Request(`https://fn.test/${name}`, {
  method: 'POST', body: JSON.stringify(BODIES[name]), headers: { Authorization: 'Bearer jwt-del-duenio', Origin: 'https://malacostumbrefest.com.ar' },
}));

describe('F9.1 · funciones del servidor que actúan por un dueño', () => {
  for (const name of FUNCS) {
    it(`${name}: sin el segundo paso responde 403 y no hace nada más`, async () => {
      const { after, wasChecked } = setup(false);
      const res = await call(name);
      expect(wasChecked()).toBe(true);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/código de tu app de verificación/);
      expect(after).toEqual([]);
    });
    it(`${name}: con el segundo paso sigue de largo`, async () => {
      const { after, wasChecked } = setup(true);
      const res = await call(name);
      expect(wasChecked()).toBe(true);
      expect(res.status).not.toBe(401);
      expect((await res.clone().json().catch(() => ({}))).error ?? '').not.toMatch(/código de tu app de verificación/);
      expect(after.length).toBeGreaterThan(0);
    });
  }
});
