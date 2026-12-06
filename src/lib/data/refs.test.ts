import { describe, expect, it } from 'vitest';
import { asDB, buildRefs } from './refs';
import { readiness } from '@/lib/domain/readiness';

const raw = {
  event: { id: 'e1', name: 'Fiesta', starts_at: '2026-12-20T03:00:00Z', capacity: 500, status: 'en_venta', settings: { mp_fee_pct: 7, bar_enabled: false } },
  types: [{ id: 't1', name: 'General', sold_outside: false }], batches: [{ id: 'b1', ticket_type_id: 't1', quota: 100, sold: 10 }],
  promoters: [{ user_id: 'u1', event_id: 'e1', can_sell: true }], roles: [{ user_id: 'u1', role: 'rrpp', parent_id: 'u2' }],
  invitations: [], profiles: [{ id: 'u1', name: 'Juana' }], products: [{ id: 'p1', name: 'Fernet', active: true }],
};

describe('buildRefs', () => {
  it('arma los datos básicos con la forma del store', () => {
    const r = buildRefs(raw)!;
    expect(r.event).toMatchObject({ id: 'e1', date: '2026-12-20T03:00:00Z', capacity: 500 });
    expect(r.settings).toMatchObject({ mpFeePct: 7, barEnabled: false, reservationMinutes: 15 });
    expect(r.batches[0]).toMatchObject({ ticketTypeId: 't1', quota: 100 });
    expect(r.roles[0]).toMatchObject({ userId: 'u1', parentId: 'u2' });
    expect(r.promoters[0]).toMatchObject({ userId: 'u1', canSell: true });
    expect(r.products[0]).toMatchObject({ id: 'p1', name: 'Fernet' });
  });
  it('sin fecha: null', () => {
    expect(buildRefs({ ...raw, event: undefined })).toBeNull();
  });
  it('asDB completa lo demás vacío', () => {
    const db = asDB(buildRefs(raw)!);
    expect(db.orders).toEqual([]);
    expect(db.ticketTypes).toHaveLength(1);
  });
  it('la carta de la barra cargada cuenta en la puesta en marcha', () => {
    const withBar = { ...raw, event: { ...raw.event, venue: 'Sucht', address: 'Calle 1', doors_open: '00:00', settings: {} } };
    const step = (products: Record<string, unknown>[]) => readiness(asDB(buildRefs({ ...withBar, products })!), { contactEmail: true, onlinePayments: true, ownEmail: true, legalReviewed: true }).items.find((i) => i.id === 'barra');
    expect(step([{ id: 'p1', name: 'Fernet', active: true }])?.state).toBe('ok');
    expect(step([])?.state).toBe('todo');
  });
});
