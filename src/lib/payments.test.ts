import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildPreference, parseSignature, signatureManifest, verifySignature, signatureFailure } from '../../supabase/functions/_shared/mp';

const order = { id: '6f1c2a8e-1111-4222-8333-944455556666', total: 31500, reservedUntil: '2026-11-01T20:15:00.000Z', buyerEmail: 'ana@mail.com', buyerName: 'Ana Pérez', lines: [{ title: 'General', quantity: 2 }] };

describe('Mercado Pago', () => {
  it('cobra exactamente el total de la orden y la referencia es la orden', () => {
    const p = buildPreference(order, 'https://web.test', 'https://x.supabase.co/functions/v1/mp-webhook');
    expect(p.items).toHaveLength(1);
    expect(p.items[0]).toMatchObject({ quantity: 1, unit_price: 31500, currency_id: 'ARS' });
    expect(p.external_reference).toBe(order.id);
    expect(p.binary_mode).toBe(true);
    expect(p.expiration_date_to).toBe(order.reservedUntil);
    expect(p.back_urls.success).toBe(`https://web.test/checkout?orden=${order.id}&estado=aprobado`);
    expect(p.notification_url).toBe('https://x.supabase.co/functions/v1/mp-webhook?source_news=webhooks');
    expect(p.payment_methods.excluded_payment_types.map((t) => t.id)).toEqual(['ticket', 'atm']);
  });

  it('arma la plantilla de firma oficial', () => {
    expect(parseSignature('ts=1704908010,v1=abc')).toEqual({ ts: '1704908010', v1: 'abc' });
    expect(parseSignature('basura')).toBeNull();
    expect(signatureManifest('123456', 'req-1', '1704908010')).toBe('id:123456;request-id:req-1;ts:1704908010;');
    expect(signatureManifest('ORD01ABC', null, '1')).toBe('id:ord01abc;ts:1;');
  });

  it('acepta solo avisos firmados con la clave secreta y recientes', async () => {
    const secret = 'clave-del-webhook';
    const now = 1_760_000_000_000;
    const ts = String(now);
    const v1 = createHmac('sha256', secret).update(`id:123456;request-id:req-1;ts:${ts};`).digest('hex');
    const base = { xSignature: `ts=${ts},v1=${v1}`, xRequestId: 'req-1', dataId: '123456', secret, now };
    expect(await verifySignature(base)).toBe(true);
    expect(await verifySignature({ ...base, dataId: '999999' })).toBe(false);          // otro pago
    expect(await verifySignature({ ...base, secret: 'otra' })).toBe(false);            // clave equivocada
    expect(await verifySignature({ ...base, now: now + 60 * 60_000 })).toBe(false);    // aviso viejo (reenvío)
    expect(await verifySignature({ ...base, xSignature: null })).toBe(false);
  });

  it('acepta timestamps en segundos y diagnostica rechazos sin exponer el secreto', async () => {
    const secret = 'secreto-de-prueba';
    const now = 1_760_000_000_000;
    const ts = String(now / 1000);
    const v1 = createHmac('sha256', secret).update(signatureManifest('123456', 'req-1', ts)).digest('hex');
    const base = { xSignature: `ts=${ts},v1=${v1}`, xRequestId: 'req-1', dataId: '123456', secret, now };
    expect(await signatureFailure(base)).toBeNull();
    expect(await signatureFailure({ ...base, secret: 'otro' })).toBe('firma_no_coincide');
    expect(await signatureFailure({ ...base, now: now + 3600_000 })).toBe('firma_fuera_de_plazo');
    expect(await signatureFailure({ ...base, xSignature: null })).toBe('sin_firma');
    expect(await signatureFailure({ ...base, xSignature: 'basura' })).toBe('firma_malformada');
    expect(await signatureFailure({ ...base, xSignature: 'ts=NaN,v1=abc' })).toBe('timestamp_invalido');
  });
});
