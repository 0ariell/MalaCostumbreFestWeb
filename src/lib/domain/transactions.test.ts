import { describe, expect, it } from 'vitest';
import { mergeMethods, mergeRows, parseRows, parseStatus, parseTotals, parseUnmatched, reconHealth, transferTotals, type TxRow } from './transactions';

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

describe('entradas y barra juntas', () => {
  const row = (o: Partial<TxRow>): TxRow => ({ id: 'x', at: '2026-11-21T03:00:00Z', who: 'a', detail: '', method: 'transferencia', amount: 0, state: 'verificada', recon: 'no_aplica', note: null, paymentId: null, mp: null, extra: {}, ...o });
  it('suma los medios de pago con el mismo nombre', () => {
    expect(mergeMethods([{ name: 'efectivo', amount: 100, count: 1 }, { name: 'mp', amount: 500, count: 2 }], [{ name: 'efectivo', amount: 300, count: 3 }]))
      .toEqual([{ name: 'mp', amount: 500, count: 2 }, { name: 'efectivo', amount: 400, count: 4 }]);
  });
  it('transferencias: en la barra cuenta solo lo pagado por transferencia; las pendientes van aparte', () => {
    const t = transferTotals([
      { scope: 'entradas', row: row({ amount: 20000 }) },
      { scope: 'entradas', row: row({ amount: 15000, state: 'pendiente' }) },
      { scope: 'barra', row: row({ amount: 30000, extra: { transferencia: 10000, saldo: 20000 } }) },
      { scope: 'barra', row: row({ amount: 8000, state: 'anulada', extra: { transferencia: 8000 } }) },
    ]);
    expect(t).toMatchObject({ entradas: { amount: 20000, count: 1 }, barra: { amount: 10000, count: 1 }, pending: { amount: 15000, count: 1 }, total: 30000, count: 2 });
  });
  it('mezcla las dos listas por fecha', () => {
    const m = mergeRows([row({ id: 'e', at: '2026-11-21T01:00:00Z' })], [row({ id: 'b', at: '2026-11-21T02:00:00Z' })]);
    expect(m.map((x) => `${x.scope}:${x.row.id}`)).toEqual(['barra:b', 'entradas:e']);
  });
});
