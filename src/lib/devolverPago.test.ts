import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// devolver-pago (Edge Function) con Deno, Mercado Pago y la base simulados (plan de escalado F3.3: anota el detalle de MP).
type Handler = (req: Request) => Promise<Response>;
let handler: Handler;
const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'tok' };
const ORDER = '11111111-2222-4333-8444-555555555555';

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } });
  await import('../../supabase/functions/devolver-pago/index.ts');
});
afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] } }); });

function setup(opts: { cut?: string; refund?: number; paymentStatus?: string; detailOk?: boolean; mfa?: boolean } = {}) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
    const u = String(input);
    if (opts.cut && u.endsWith(opts.cut)) throw new DOMException('tarde', 'TimeoutError');
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: 'owner-1' });
    if (u.endsWith('/refunds')) {
      calls.push({ fn: 'mp_refund', body: {} });
      return opts.refund && opts.refund !== 201 ? new Response('{}', { status: opts.refund }) : Response.json({ id: 4455, status: 'approved' }, { status: 201 });
    }
    if (u.startsWith('https://api.mercadopago.com/v1/payments/')) return Response.json({ status: opts.paymentStatus ?? 'approved' });
    const fn = u.split('/rpc/')[1];
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ fn, body });
    if (fn === 'owner_mfa_ok_for') return Response.json(opts.mfa ?? true);
    if (fn === 'reserve_order_refund') return Response.json({ payment_id: '9001', reservation_token: 'tk' });
    if (fn === 'mark_order_refunded') return Response.json('devuelto');
    if (fn === 'refund_mp_detail') return opts.detailOk === false ? new Response('{}', { status: 500 }) : new Response(null, { status: 204 });
    return Response.json(true);
  }));
  return calls;
}
const refund = () => handler(new Request('https://fn.test/devolver-pago', {
  method: 'POST', body: JSON.stringify({ orderId: ORDER }), headers: { Authorization: 'Bearer jwt', Origin: 'https://malacostumbrefest.com.ar' },
}));

describe('devolver-pago', () => {
  it('F9.1: sin el segundo paso no devuelve nada ni reserva', async () => {
    const calls = setup({ mfa: false });
    const res = await refund();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/código de tu app de verificación/);
    expect(calls.map((c) => c.fn)).toEqual(['owner_mfa_ok_for']);
  });
  it('devuelve, anota la venta y guarda el número de devolución de MP', async () => {
    const calls = setup();
    const res = await refund();
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.fn)).toEqual(['owner_mfa_ok_for', 'reserve_order_refund', 'mp_refund', 'mark_order_refunded', 'refund_mp_detail']);
    expect(calls[4].body).toEqual({ p_order: ORDER, p_payment_id: '9001', p_refund_id: '4455', p_status: 'approved' });
  });

  it('si ya estaba devuelto en MP, lo anota como "ya_devuelto"', async () => {
    const calls = setup({ refund: 400, paymentStatus: 'refunded' });
    expect((await refund()).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ fn: 'refund_mp_detail', body: { p_refund_id: null, p_status: 'ya_devuelto' } });
  });

  it('si no se pudo guardar el detalle, la devolución igual sale bien', async () => {
    setup({ detailOk: false });
    expect((await refund()).status).toBe(200);
  });

  it('MP rechazó y el pago sigue aprobado: libera la reserva y no anota nada', async () => {
    const calls = setup({ refund: 400 });
    expect((await refund()).status).toBe(502);
    expect(calls.map((c) => c.fn)).toEqual(['owner_mfa_ok_for', 'reserve_order_refund', 'mp_refund', 'release_order_refund']);
  });

  it('si la base se corta después de devolver la plata, lo dice (no "sin conexión")', async () => {
    setup({ cut: '/rpc/mark_order_refunded' });
    const res = await refund();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/La plata se devolvió/);
  });
  it('si la base se corta al reservar, no dice "no se puede" ni llega a Mercado Pago', async () => {
    const calls = setup({ cut: '/rpc/reserve_order_refund' });
    const res = await refund();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/no se devolvió plata/);
    expect(calls.map((c) => c.fn)).not.toContain('mp_refund');
  });
  it.each([['no contesta', { cut: '/refunds' }], ['da error 500', { refund: 500 }]])('si Mercado Pago %s, la plata pudo haber salido: la compra queda reservada', async (_, opts) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls = setup(opts);
    const res = await refund();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/quedó reservada para revisión manual/);
    expect(calls.map((c) => c.fn)).not.toContain('release_order_refund');
    expect(calls.map((c) => c.fn)).not.toContain('mark_order_refunded');
  });
  it('si no se puede comprobar la sesión por un corte, contesta con mensaje y permisos de la web', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('tarde', 'TimeoutError'); }));
    const res = await refund();
    expect(res.status).toBe(503);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://malacostumbrefest.com.ar');
  });
});
