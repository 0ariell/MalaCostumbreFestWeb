import { describe, expect, it } from 'vitest';
import { parseRows, parseStatus, parseTotals, parseUnmatched, reconHealth } from './transactions';

const NOW = new Date('2026-11-21T02:00:00-03:00').getTime();
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();

describe('lectura de transacciones', () => {
  it('convierte una fila de barra con su pago de Mercado Pago', () => {
    const [row] = parseRows([{ id: 'a', at: 'x', who: 'Ana', detail: '2× Fernet', method: 'transferencia', amount: 20000, state: 'verificada', recon: 'conciliada', note: null, payment_id: 'T-1', mp_amount: 20000, mp_fee: 0, mp_net: 20000, mp_method: 'account_money', mp_payer: 'Juan Pérez', mp_at: 'y', extra: { barra: 'Barra 1' } }]);
    expect(row).toMatchObject({ amount: 20000, recon: 'conciliada', paymentId: 'T-1', mp: { payer: 'Juan Pérez', amount: 20000 }, extra: { barra: 'Barra 1' } });
  });
  it('una fila sin pago no inventa datos de Mercado Pago', () => {
    expect(parseRows([{ id: 'b', at: 'x', who: 'Beto', detail: '', method: 'efectivo', amount: 5000, state: 'verificada', recon: 'no_aplica' }])[0].mp).toBeNull();
    expect(parseRows(null)).toEqual([]);
  });
  it('los totales vacíos son ceros', () => {
    expect(parseTotals(null)).toMatchObject({ total: 0, reconciled: 0, unreconciledCount: 0, errorCount: 0 });
    expect(parseTotals({ total: 1000, cantidad_error: 2, error: 400 })).toMatchObject({ total: 1000, errorCount: 2, error: 400 });
  });
  it('lee los pagos sueltos de Mercado Pago', () => {
    expect(parseUnmatched([{ id: 'T-2', hora: 'h', monto: 9000, pagador: 'Ana', medio: 'account_money' }])[0]).toMatchObject({ id: 'T-2', amount: 9000, payer: 'Ana', fee: null });
  });
});

describe('estado de la conciliación automática', () => {
  const ok = (min: number) => ({ at: at(min), ok: true, source: 'auto' as const, fetched: 10, matched: 3, errors: 0, message: null });
  it('sin ninguna corrida avisa', () => {
    expect(reconHealth(parseStatus(null), NOW)).toMatchObject({ tone: 'warn' });
  });
  it('al día: verde y con lo que hizo', () => {
    const h = reconHealth({ last: ok(4), lastOk: at(4) }, NOW);
    expect(h.tone).toBe('ok');
    expect(h.text).toContain('hace 4 min');
    expect(h.text).toContain('3 conciliadas');
  });
  it('si la última falló lo dice con el motivo', () => {
    const h = reconHealth({ last: { ...ok(12), ok: false, message: 'Mercado Pago no respondió.' }, lastOk: at(40) }, NOW);
    expect(h).toMatchObject({ tone: 'bad' });
    expect(h.text).toContain('Mercado Pago no respondió');
  });
  it('si pasó más de media hora sin una corrida buena, avisa aunque la última haya andado', () => {
    expect(reconHealth({ last: ok(1), lastOk: at(45) }, NOW).tone).toBe('warn');
  });
  it('muestra los errores de la última corrida', () => {
    expect(reconHealth({ last: { ...ok(2), errors: 2 }, lastOk: at(2) }, NOW).text).toContain('2 con error');
  });
});
