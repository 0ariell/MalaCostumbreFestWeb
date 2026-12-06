import { describe, expect, it } from 'vitest';
import { parseBuyersPage } from './buyersPage';

describe('parseBuyersPage', () => {
  it('pasa las entradas a la forma de la web, con el saldo de barra', () => {
    const p = parseBuyersPage({ total: 10, rows: [{ id: 't1', order_id: 'o1', holder_name: 'Ana', holder_dni: '1', wallet_balance: 3200, used_at: null }] });
    expect(p?.total).toBe(10);
    expect(p?.rows[0]).toMatchObject({ id: 't1', orderId: 'o1', holderName: 'Ana', walletBalance: 3200, usedAt: undefined });
  });
  it('sin billetera: sin saldo', () => {
    expect(parseBuyersPage({ total: 1, rows: [{ id: 't1', wallet_balance: null }] })?.rows[0].walletBalance).toBeUndefined();
  });
  it('rechaza respuestas incompletas', () => {
    expect(parseBuyersPage(null)).toBeNull();
    expect(parseBuyersPage({ rows: [] })).toBeNull();
    expect(parseBuyersPage({ total: 1, rows: [{}] })).toBeNull();
  });
});
