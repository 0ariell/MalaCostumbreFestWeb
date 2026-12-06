import { describe, expect, it } from 'vitest';
import { parseSalesPage } from './salesPage';

const base = { counts: { confirmadas: 1, pendientes: 0, anuladas: 0 }, paid: { count: 1, gross: 1500, mp: 1000, transfer: 500, cash: 0 }, matching: 1 };

describe('parseSalesPage', () => {
  it('pasa las compras a la forma de la web, con sus renglones', () => {
    const p = parseSalesPage({ ...base, rows: [{ id: 'o1', created_at: '2026-11-10T00:00:00Z', buyer_name: 'Ana', balance_paid: 500, contract_total: null,
      items: [{ ticket_type_id: 't', unit_price: 1000, quantity: 1 }] }], next: { created: '2026-11-10T00:00:00Z', id: 'o1' } });
    expect(p?.rows[0]).toMatchObject({ id: 'o1', createdAt: '2026-11-10T00:00:00Z', buyerName: 'Ana', balancePaid: 500, contractTotal: undefined });
    expect(p?.rows[0].items[0]).toMatchObject({ ticketTypeId: 't', unitPrice: 1000 });
    expect(p?.next).toEqual({ created: '2026-11-10T00:00:00Z', id: 'o1' });
    expect(p?.paid.gross).toBe(1500);
  });
  it('sin siguiente: next null', () => {
    expect(parseSalesPage({ ...base, rows: [], next: null })?.next).toBeNull();
  });
  it('rechaza respuestas incompletas (nunca números a medias)', () => {
    expect(parseSalesPage([])).toBeNull();
    expect(parseSalesPage({ ...base, rows: [] , paid: { ...base.paid, gross: null } })).toBeNull();
    expect(parseSalesPage({ ...base, rows: [{ id: 1 }] })).toBeNull();
    expect(parseSalesPage({ ...base })).toBeNull();
  });
});
