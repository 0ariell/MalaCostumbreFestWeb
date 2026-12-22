import { describe, expect, it } from 'vitest';
import { readiness } from './readiness';
import { createSeed as seed } from '@/lib/data/mock/seed';
import type { DB } from './types';

const none = { onlinePayments: false, ownEmail: false, legalReviewed: false, contactEmail: false };
const all = { onlinePayments: true, ownEmail: true, legalReviewed: true, contactEmail: true };
function emptyDb(): DB {
  const db = seed();
  return { ...db, event: { ...db.event, address: 'Dirección a confirmar', doorsOpen: '', status: 'borrador' }, ticketTypes: [], batches: [], roles: [], products: [] };
}

describe('puesta en marcha', () => {
  it('con la base vacía solo está lista la cuenta del dueño', () => {
    const r = readiness(emptyDb(), none);
    expect(r.done).toBe(1);
    expect(r.canPublish).toBe(false);
    expect(r.items.find((i) => i.id === 'entradas')?.detail).toBe('No hay entradas cargadas');
    expect(r.items.find((i) => i.id === 'evento')?.detail).toMatch(/Dirección, horario/);
  });
  it('los asientos del bus no cuentan para el aforo', () => {
    const db = seed();
    const r = readiness({ ...db, event: { ...db.event, capacity: 10 }, ticketTypes: db.ticketTypes.map((t) => ({ ...t, sector: 'bus' as const })) }, all);
    expect(r.items.find((i) => i.id === 'entradas')?.state).toBe('ok');
  });
  it('avisa si los cupos superan el aforo', () => {
    const db = seed();
    const r = readiness({ ...db, event: { ...db.event, capacity: 10 } }, all);
    expect(r.items.find((i) => i.id === 'entradas')?.state).toBe('warn');
  });
  it('con todo configurado se puede publicar', () => {
    const db = seed();
    const r = readiness({ ...db, event: { ...db.event, address: 'Av. Corrientes 1234', doorsOpen: '00:30', status: 'borrador' } }, all);
    expect(r.canPublish).toBe(true);
    expect(r.items.at(-1)?.detail).toMatch(/ya se puede abrir desde Inicio/);
  });
  it('lo externo (pagos, mails, legal) no se puede marcar desde los datos', () => {
    const db = seed();
    const r = readiness(db, none);
    expect(r.items.filter((i) => i.state === 'external').map((i) => i.id)).toEqual(['pagos', 'mails', 'legal']);
    expect(r.canPublish).toBe(false);
  });
  it('un tipo con una sola tanda gratis no bloquea la publicación', () => {
    const db = seed();
    const free = db.ticketTypes.find((t) => !t.archivedAt)!;
    const batches = db.batches.map((b) => b.ticketTypeId === free.id ? { ...b, free: true, price: 0, quota: 10 } : b);
    const r = readiness({ ...db, batches, event: { ...db.event, address: 'Av. Corrientes 1234', doorsOpen: '00:30', status: 'borrador' } }, all);
    expect(r.items.find((i) => i.id === 'entradas')?.state).not.toBe('todo');
  });
});
