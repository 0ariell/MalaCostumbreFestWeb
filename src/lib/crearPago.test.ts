import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// crear-pago (Edge Function) con Deno, Mercado Pago y la base simulados: cortes, reintento y respuesta sin demoras (plan de infraestructura I14).
type Handler = (req: Request) => Promise<Response>;
let handler: Handler;
const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'tok' };
const deno = { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } };
const ORDER = '11111111-2222-4333-8444-555555555555';
const EVENT = 'e0000000-0000-4000-8000-000000000001';

beforeAll(async () => {
  vi.stubGlobal('Deno', deno);
  await import('../../supabase/functions/crear-pago/index.ts');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.stubGlobal('Deno', deno); });

const cut = () => { throw new DOMException('tarde', 'TimeoutError'); };
function setup(o: { mp?: (n: number) => Response; preference?: () => Response | Promise<Response>; attempt?: () => Response; user?: () => Response } = {}) {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const mp: { key: string | null; body: string }[] = [];
  const timeouts: boolean[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    timeouts.push(!!init?.signal);
    const u = String(input);
    if (u.includes('api.mercadopago.com')) {
      mp.push({ key: new Headers(init?.headers).get('X-Idempotency-Key'), body: String(init?.body) });
      return o.mp ? o.mp(mp.length) : Response.json({ id: 'pref-1', init_point: 'https://mp.test/pagar' });
    }
    if (u.endsWith('/auth/v1/user')) return o.user ? o.user() : Response.json({ id: 'user-1' });
    if (u.endsWith('/start_checkout_attempt')) return o.attempt ? o.attempt() : Response.json({ orderId: ORDER });
    if (u.endsWith('/set_order_preference')) return o.preference ? o.preference() : new Response(null, { status: 204 });
    if (u.includes('/orders?')) {
      return Response.json([{ id: ORDER, total: 5000, status: 'pendiente', short_code: 'MC-1', reserved_until: new Date(Date.now() + 6e5).toISOString(),
        buyer_email: 'a@b.test', buyer_name: 'Ana', events: { is_sandbox: false }, order_items: [{ quantity: 1, ticket_types: { name: 'General', sector: 'comun' } }] }]);
    }
    throw new Error(`Llamada inesperada: ${u}`);
  }));
  return { mp, timeouts };
}
const buy = () => handler(new Request('https://fn.test/crear-pago', {
  method: 'POST', headers: { Authorization: 'Bearer jwt', Origin: 'https://malacostumbrefest.com.ar' },
  body: JSON.stringify({ eventId: EVENT, items: [{ ticketTypeId: ORDER, quantity: 1 }], buyer: { name: 'Ana', dni: '40000000', email: 'a@b.test' } }),
}));

describe('crear-pago', () => {
  it('devuelve el link de pago y toda consulta tiene tiempo máximo', async () => {
    const { mp, timeouts } = setup();
    const res = await buy();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ orderId: ORDER, initPoint: 'https://mp.test/pagar', total: 5000 });
    expect(mp).toHaveLength(1);
    expect(timeouts.every(Boolean)).toBe(true);
  });
  it.each([['no contesta', cut], ['falla', () => new Response('', { status: 502 })]])('si Mercado Pago %s, prueba una vez más con la misma clave y el mismo pedido', async (_, bad) => {
    const { mp } = setup({ mp: (n) => n === 1 ? bad() : Response.json({ id: 'p', init_point: 'https://mp.test/2' }) });
    expect((await (await buy()).json()).initPoint).toBe('https://mp.test/2');
    expect(mp).toHaveLength(2);
    expect(mp[1]).toEqual(mp[0]);
    expect(mp[0].key).toBe(ORDER);
  });
  it('si Mercado Pago no contesta dos veces, lo dice', async () => {
    const { mp } = setup({ mp: cut });
    const res = await buy();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Mercado Pago no respondió/);
    expect(mp).toHaveLength(2);
  });
  it('un rechazo de Mercado Pago no se reintenta', async () => {
    const { mp } = setup({ mp: () => Response.json({ message: 'inválido' }, { status: 400 }) });
    expect((await buy()).status).toBe(502);
    expect(mp).toHaveLength(1);
  });
  it('guardar la preferencia no demora la respuesta, y si falla el pago sigue', async () => {
    let done!: (r: Response) => void;
    const background: Promise<unknown>[] = [];
    setup({ preference: () => new Promise<Response>((r) => { done = r; }) });
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => { background.push(p); } });
    expect((await buy()).status).toBe(200);
    expect(background).toHaveLength(1);
    done(new Response('', { status: 500 }));
    await background[0];
  });
  it('si la base se corta, contesta con un mensaje y no llega a Mercado Pago', async () => {
    const { mp } = setup({ attempt: cut });
    const res = await buy();
    expect(res.status).toBe(503);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://malacostumbrefest.com.ar');
    expect((await res.json()).error).toMatch(/Probá de nuevo/);
    expect(mp).toHaveLength(0);
  });
  it('si el ingreso está caído no dice que la sesión venció', async () => {
    setup({ user: () => new Response('', { status: 503 }) });
    const res = await buy();
    expect(res.status).toBe(503);
    expect((await res.json()).error).not.toMatch(/sesión/);
  });
});
