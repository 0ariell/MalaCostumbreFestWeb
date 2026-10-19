import { describe, expect, it } from 'vitest';
import { failureMessage, mapPayment, windowDays } from '../../supabase/functions/_shared/recon';

describe('pagos de Mercado Pago para conciliar', () => {
  it('convierte un pago de la API en la fila que se guarda, con comisión y neto', () => {
    const row = mapPayment({
      id: 123456789, status: 'approved', status_detail: 'accredited', transaction_amount: 10000, transaction_amount_refunded: 0,
      transaction_details: { net_received_amount: 9400 }, fee_details: [{ type: 'mercadopago_fee', amount: 400 }, { type: 'financing_fee', amount: 200 }],
      operation_type: 'regular_payment', payment_type_id: 'account_money', payment_method_id: 'account_money', external_reference: '',
      description: 'Transferencia', payer: { first_name: 'Juan', last_name: 'Pérez', email: 'juan@mail.com' }, date_created: '2026-11-21T01:00:00.000-03:00', date_approved: '2026-11-21T01:00:05.000-03:00',
    });
    expect(row).toMatchObject({ id: '123456789', status: 'approved', amount: 10000, net: 9400, fee: 600, refunded: 0, payer_name: 'Juan Pérez', payer_email: 'juan@mail.com', external_reference: null, payment_method: 'account_money' });
  });

  it('un pago casi vacío no rompe nada', () => {
    expect(mapPayment({ id: 7 })).toMatchObject({ id: '7', status: 'unknown', amount: 0, net: null, fee: 0, payer_name: null, date_approved: null });
  });

  it('toma el nombre del titular de la tarjeta si el pagador no trae nombre', () => {
    expect(mapPayment({ id: 1, card: { cardholder: { name: 'ANA GOMEZ' } } }).payer_name).toBe('ANA GOMEZ');
  });

  it('la corrida automática mira 3 días; a mano se puede pedir más, con tope de 90', () => {
    expect(windowDays('auto', 60)).toBe(3);
    expect(windowDays('manual', 30)).toBe(30);
    expect(windowDays('manual', 500)).toBe(90);
    expect(windowDays('manual', 0)).toBe(1);
    expect(windowDays('manual', 'x')).toBe(3);
  });

  it('los mensajes de falla son para el dueño, sin términos técnicos', () => {
    expect(failureMessage('sin_token')).toContain('todavía no está conectado');
    expect(failureMessage('mp')).toContain('no respondió');
  });
});
