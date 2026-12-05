import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { signatureManifest } from '../../supabase/functions/_shared/mp';

// mp-webhook (Edge Function) con Deno, Mercado Pago y la base simulados (plan de escalado F3.2: guardar primero).
type Handler = (req: Request) => Promise<Response>;
let handler: Handler;
const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'tok' };
const ORDER = '11111111-2222-4333-8444-555555555555';

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { handler = h; } });
  await import('../../supabase/functions/mp-webhook/index.ts');
});
afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] } }); delete env.MP_WEBHOOK_SECRET; });

function setup(opts: { begin?: { id: number; repetido: boolean } | null; mp?: number; payment?: object; confirmOk?: boolean } = {}) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.startsWith('https://api.mercadopago.com/')) {
      calls.push({ fn: 'mp', body: {} });
      if (opts.mp && opts.mp !== 200) return new Response('{}', { status: opts.mp });
      return Response.json(opts.payment ?? { id: 99, status: 'approved', external_reference: ORDER, transaction_amount: 1000, currency_id: 'ARS' });
    }
    const fn = u.split('/rpc/')[1];
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ fn, body });
    if (fn === 'webhook_event_begin') return opts.begin === null ? new Response('{}', { status: 500 }) : Response.json(opts.begin ?? { id: 7, repetido: false });
    if (fn === 'confirm_mp_payment') return opts.confirmOk === false ? new Response('{"message":"x"}', { status: 400 }) : Response.json({ ok: true });
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}
const notify = (body: object = { id: 555, type: 'payment', action: 'payment.updated', data: { id: '99' } }) =>
  handler(new Request('https://fn.test/mp-webhook', { method: 'POST', body: JSON.stringify(body), headers: { 'x-request-id': 'req-1' } }));

describe('mp-webhook', () => {
  it('guarda el aviso, confirma el pago y lo cierra como procesado', async () => {
    const calls = setup();
    const res = await notify();
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.fn)).toEqual(['webhook_event_begin', 'mp', 'confirm_mp_payment', 'webhook_event_finish']);
    // Sin clave configurada no se deduplica (el cuerpo no está verificado).
    expect(calls[0].body).toMatchObject({ p_key: null, p_topic: 'payment', p_data_id: '99', p_signature: 'sin_clave' });
    expect(calls[3].body).toMatchObject({ p_id: 7, p_status: 'procesado' });
  });

  it('un aviso ya procesado no vuelve a consultar ni confirmar nada', async () => {
    const calls = setup({ begin: { id: 7, repetido: true } });
    const res = await notify();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ repetido: true });
    expect(calls.map((c) => c.fn)).toEqual(['webhook_event_begin']);
  });

  it('si no se pudo guardar el aviso, igual confirma el pago (sin cerrar el registro)', async () => {
    const calls = setup({ begin: null });
    expect((await notify()).status).toBe(200);
    expect(calls.map((c) => c.fn)).toEqual(['webhook_event_begin', 'mp', 'confirm_mp_payment']);
  });

  it('firma inválida: queda guardado sin el cuerpo y contesta 401', async () => {
    env.MP_WEBHOOK_SECRET = 'clave';
    const calls = setup();
    expect((await notify()).status).toBe(401);
    expect(calls.map((c) => c.fn)).toEqual(['webhook_event_begin']);
    expect(calls[0].body).toMatchObject({ p_signature: 'invalida', p_note: 'sin_firma', p_body: {} });
  });

  it('Mercado Pago caído: queda en error y 502 (MP reintenta)', async () => {
    const calls = setup({ mp: 503 });
    expect((await notify()).status).toBe(502);
    expect(calls.at(-1)).toMatchObject({ fn: 'webhook_event_finish', body: { p_status: 'error', p_error: 'mp_503' } });
  });

  it('la base no confirmó: queda en error y 500', async () => {
    const calls = setup({ confirmOk: false });
    expect((await notify()).status).toBe(500);
    expect(calls.at(-1)).toMatchObject({ fn: 'webhook_event_finish', body: { p_status: 'error' } });
  });

  it('avisos que no son de pagos o de otra venta quedan como ignorados', async () => {
    let calls = setup();
    await notify({ id: 1, type: 'merchant_order', data: { id: '5' } });
    expect(calls.at(-1)).toMatchObject({ fn: 'webhook_event_finish', body: { p_status: 'ignorado' } });
    calls = setup({ payment: { id: 99, status: 'approved', external_reference: 'otra-cosa', transaction_amount: 1, currency_id: 'ARS' } });
    await notify();
    expect(calls.map((c) => c.fn)).toEqual(['webhook_event_begin', 'mp', 'webhook_event_finish']);
    expect(calls.at(-1)?.body).toMatchObject({ p_status: 'ignorado' });
  });
  it('con la firma verificada, deduplica por notificación, acción y pago', async () => {
    env.MP_WEBHOOK_SECRET = 'clave';
    const calls = setup();
    const ts = String(Date.now());
    const v1 = createHmac('sha256', 'clave').update(signatureManifest('99', 'req-1', ts)).digest('hex');
    const res = await handler(new Request('https://fn.test/mp-webhook', { method: 'POST',
      body: JSON.stringify({ id: 555, type: 'payment', action: 'payment.updated', data: { id: '99' } }),
      headers: { 'x-request-id': 'req-1', 'x-signature': `ts=${ts},v1=${v1}` } }));
    expect(res.status).toBe(200);
    expect(calls[0].body).toMatchObject({ p_key: 'n:555:payment.updated:99', p_signature: 'ok' });
  });
});
