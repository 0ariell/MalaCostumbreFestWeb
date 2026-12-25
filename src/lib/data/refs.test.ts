import { describe, expect, it, vi } from 'vitest';
import { asDB, buildRefs, fetchRefs } from './refs';
import { select } from '@/lib/data/client';
import { readiness } from '@/lib/domain/readiness';

vi.mock('@/lib/data/client', async (original) => ({ ...(await original<object>()), select: vi.fn() }));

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
  it('suma la comisión y los ajustes internos que solo reciben los dueños', () => {
    const base = { ...raw, event: { ...raw.event, settings: { reservation_minutes: 20 } }, types: [{ id: 't1', name: 'VIP', commission_pct: null }, { id: 't2', name: 'General', commission_pct: null }] };
    const owner = buildRefs({ ...base, typePrivate: [{ ticket_type_id: 't1', commission_pct: 0 }], eventPrivate: [{ event_id: 'e1', mp_fee_pct: 6, goal_mode: null, goal_basis: 'pagadas' }] })!;
    expect(owner.ticketTypes.map((t) => t.commissionPct)).toEqual([0, null]);
    expect(owner.settings).toMatchObject({ mpFeePct: 6, goalBasis: 'pagadas', reservationMinutes: 20 });
    expect(owner.settings).not.toHaveProperty('eventId');
    const promoter = buildRefs({ ...base, typePrivate: [], eventPrivate: [] })!;
    expect(promoter.ticketTypes[0]!.commissionPct).toBeNull();
    expect(promoter.settings.mpFeePct).toBe(0);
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

describe('fetchRefs', () => {
  const answer = (code: string) => vi.mocked(select).mockImplementation(async (table: string) =>
    (table.endsWith('_private') ? { ok: false, error: 'no está', code } : { ok: true, value: { rows: table === 'events' ? [raw.event] : [], total: null, next: null } }) as never);
  it('si la base todavía no tiene las tablas internas, sigue con lo demás', async () => {
    answer('PGRST205');
    const r = await fetchRefs();
    expect(r.ok && r.value.settings.mpFeePct).toBe(7);
  });
  it('otra falla en las tablas internas no se tapa', async () => {
    answer('PGRST301');
    expect((await fetchRefs()).ok).toBe(false);
  });
});
