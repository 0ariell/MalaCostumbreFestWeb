import { afterEach, describe, expect, it, vi } from 'vitest';

const event = 'e0000000-0000-4000-8000-000000000001';
const order = 'aa0b224a-6d89-4cb5-98f1-0d42ff95d336';
const payment = { id: '188911920243', external_reference: order, status: 'approved', currency_id: 'ARS', transaction_amount: 250000, transaction_amount_refunded: 0, operation_type: 'regular_payment' };

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function run(failConfirmation = false, events = [event], mpDown = false) {
  let handler: (r: Request) => Promise<Response>;
  const calls: { name: string; body: any }[] = [];
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const u = new URL(input);
    const name = u.pathname.split('/').at(-1)!;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ name, body });
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (u.hostname === 'api.mercadopago.com' && mpDown) return json({}, 503);
    if (u.hostname === 'api.mercadopago.com') return json({ results: [payment], paging: { total: 1 } });
    if (name === 'recon_worker_authorize') return json(true);
    if (name === 'recon_worker_events') return json(events);
    if (name === 'recon_ingest') return json(1);
    if (name === 'orders') {
      if (u.searchParams.get('event_id') !== `eq.${event}`) return json([]);
      expect(u.searchParams.get('mp_payment_id')).toBe('is.null');
      expect(u.searchParams.get('id')).toBe(`in.(${order})`);
      return json([{ id: order, event_id: event, status: 'expirada', channel: 'online', pay_method: 'mp', total: 250000, mp_payment_id: null, order_items: [{ ticket_types: { sold_outside: false } }] }]);
    }
    if (name === 'confirm_mp_payment') return json(failConfirmation ? { error: 'temporal' } : 'aprobado', failConfirmation ? 503 : 200);
    if (name === 'recon_finish') return json({ conciliadas: 1, errores: 0 });
    throw new Error(`Llamada inesperada: ${name}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Deno', { env: { get: (name: string) => ({ SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'test-service', MP_ACCESS_TOKEN: 'test-mp' }[name]) },
    serve: (fn: typeof handler) => { handler = fn; } });
  await import('../../supabase/functions/conciliar-auto/index');
  const response = await handler!(new Request('https://worker.example', { method: 'POST', headers: { Authorization: `Bearer ${'a'.repeat(64)}` }, body: '{"source":"auto"}' }));
  return { response, calls, body: await response.json() };
}

describe('conciliación automática completa', () => {
  it('recupera la compra antes de conciliar y usa monto y moneda obtenidos de Mercado Pago', async () => {
    const { response, calls, body } = await run();
    expect(response.status).toBe(200);
    expect(body.results[0]).toMatchObject({ ok: true, recovered: 1, matched: 1 });
    expect(calls.find(c => c.name === 'confirm_mp_payment')?.body).toEqual({ p_order: order, p_payment_id: payment.id, p_status: 'approved', p_amount: 250000, p_currency: 'ARS' });
    expect(calls.findIndex(c => c.name === 'confirm_mp_payment')).toBeLessThan(calls.findIndex(c => c.name === 'recon_finish'));
  });
  it('una confirmación fallida queda registrada para reintento, sin declarar éxito', async () => {
    const { calls, body } = await run(true);
    expect(body.results[0].ok).toBe(false);
    expect(calls.find(c => c.name === 'recon_finish')?.body).toMatchObject({ p_ok: false });
  });
  it('si Mercado Pago no contesta, cada fecha queda anotada como fallida sin pedirle de nuevo', async () => {
    const { calls } = await run(false, [event, 'e0000000-0000-4000-8000-000000000002'], true);
    expect(calls.filter(c => c.name === 'search')).toHaveLength(1);
    expect(calls.filter(c => c.name === 'recon_finish').map(c => c.body.p_ok)).toEqual([false, false]);
  });
  it('con varias fechas baja y guarda los pagos una sola vez, y concilia cada una', async () => {
    const other = 'e0000000-0000-4000-8000-000000000002';
    const { calls, body } = await run(false, [event, other]);
    expect(calls.filter(c => c.name === 'search')).toHaveLength(1);
    expect(calls.filter(c => c.name === 'recon_ingest')).toHaveLength(1);
    expect(calls.filter(c => c.name === 'recon_finish').map(c => c.body.p_event)).toEqual([event, other]);
    expect(body.results.map((r: { ok: boolean }) => r.ok)).toEqual([true, true]);
  });
});
