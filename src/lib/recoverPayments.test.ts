import { describe, expect, it, vi } from 'vitest';
import { recoverPayments, type ApiPayment, type RecoverableOrder } from '../../supabase/functions/_shared/recoverPayments';

const event = 'e0000000-0000-4000-8000-000000000001';
const id = 'aa0b224a-6d89-4cb5-98f1-0d42ff95d336';
const order: RecoverableOrder = { id, event_id: event, status: 'expirada', channel: 'online', pay_method: 'mp', total: 250000, mp_payment_id: null, order_items: [{ ticket_types: { sold_outside: false } }] };
const payment: ApiPayment = { id: '188911920243', external_reference: id, status: 'approved', currency_id: 'ARS', transaction_amount: 250000, transaction_amount_refunded: 0, operation_type: 'regular_payment' };

describe('recuperación de pagos cuyo aviso falló', () => {
  it('confirma el pago aprobado y permite a la base recuperar el cupo vencido', async () => {
    const confirm = vi.fn().mockResolvedValue('aprobado');
    expect(await recoverPayments(event, [payment], async () => [order], confirm)).toBe(1);
    expect(confirm).toHaveBeenCalledExactlyOnceWith({ p_order: id, p_payment_id: '188911920243', p_status: 'approved', p_amount: 250000, p_currency: 'ARS' });
  });
  it.each([
    { status: 'rejected' }, { currency_id: 'USD' }, { transaction_amount: 1 },
    { transaction_amount_refunded: 100 }, { operation_type: 'money_transfer' },
    { external_reference: 'otra-venta' }, { id: 'no-es-un-id' },
  ])('no emite con un pago que no cumple los controles: %j', async patch => {
    const confirm = vi.fn();
    expect(await recoverPayments(event, [{ ...payment, ...patch }], async () => [order], confirm)).toBe(0);
    expect(confirm).not.toHaveBeenCalled();
  });
  it.each([
    { event_id: 'otro-evento' }, { status: 'anulada' }, { status: 'reembolsada' },
    { status: 'pagada' }, { channel: 'puerta' }, { pay_method: 'transferencia' }, { mp_payment_id: '188911920243' },
    { order_items: [{ ticket_types: { sold_outside: true } }] }, { order_items: [] },
    { order_items: [{ ticket_types: null }] },
  ])('no reactiva compras ya procesadas o ajenas: %j', async patch => {
    const confirm = vi.fn();
    expect(await recoverPayments(event, [payment], async () => [{ ...order, ...patch }], confirm)).toBe(0);
    expect(confirm).not.toHaveBeenCalled();
  });
  it('un pago aprobado hace segundos se confirma, pero no cuenta como recuperado (el webhook puede venir en camino)', async () => {
    const now = Date.parse('2026-12-05T22:00:00Z');
    const confirm = vi.fn().mockResolvedValue('aprobado');
    expect(await recoverPayments(event, [{ ...payment, date_approved: '2026-12-05T21:59:00Z' }], async () => [order], confirm, now)).toBe(0);
    expect(confirm).toHaveBeenCalledOnce();
    expect(await recoverPayments(event, [{ ...payment, date_approved: '2026-12-05T21:50:00Z' }], async () => [order], confirm, now)).toBe(1);
  });
  it('conserva la idempotencia si el webhook confirma mientras corre la recuperación', async () => {
    expect(await recoverPayments(event, [payment], async () => [order], vi.fn().mockResolvedValue('repetido'))).toBe(0);
  });
  it('delega falta de cupo y cobros duplicados a la RPC, sin duplicar entradas', async () => {
    const confirm = vi.fn().mockResolvedValueOnce('aprobado').mockResolvedValueOnce('pago_duplicado');
    expect(await recoverPayments(event, [payment, { ...payment, id: '188911920244' }], async () => [order], confirm)).toBe(1);
    expect(await recoverPayments(event, [payment], async () => [order], vi.fn().mockResolvedValue('sin_cupo'))).toBe(0);
  });
  it('propaga errores para reintentar y no declarar exitosa una corrida incompleta', async () => {
    await expect(recoverPayments(event, [payment], async () => [order], vi.fn().mockRejectedValue(new Error('red')))).rejects.toThrow('red');
    await expect(recoverPayments(event, [payment], async () => [order], vi.fn().mockResolvedValue('monto_distinto'))).rejects.toThrow('No se pudo recuperar');
  });
});
