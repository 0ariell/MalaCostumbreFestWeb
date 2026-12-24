import { describe, expect, it } from 'vitest';
import { createSeed } from '@/lib/data/mock/seed';
import { sandboxEventId } from '@/config/supabase';
import { activeBatch, available, batchState, entryDeadline, peopleSold, purchaseLimit } from './batches';
import { dynamicToken, parseToken, staticToken, verifyToken, windowAt } from './qr';
import { can, homeFor, PERMISSIONS } from './permissions';
import { eventSummary, promoterRows, teamRows } from './reports';

describe('seed', () => {
  it('es determinístico', () => {
    const a = createSeed(), b = createSeed();
    expect(a.tickets.map((t) => t.id + t.qrSecret)).toEqual(b.tickets.map((t) => t.id + t.qrSecret));
  });
  it('cuadra vendidas con entradas emitidas', () => {
    const db = createSeed();
    const people = db.batches.reduce((a, b) => a + b.sold * (db.ticketTypes.find((t) => t.id === b.ticketTypeId)!.peoplePerUnit), 0);
    expect(peopleSold(db)).toBe(people);
    expect(db.batches.every((b) => b.sold <= b.quota)).toBe(true);
    // Los adicionales (bus, vaso…) no son personas en la fiesta (decisión 023).
    const bus = db.ticketTypes.find((t) => db.tickets.some((k) => k.ticketTypeId === t.id && k.status !== 'anulada'))!;
    const rides = db.tickets.filter((k) => k.ticketTypeId === bus.id && k.status !== 'anulada').length;
    bus.sector = 'extra';
    expect(peopleSold(db)).toBe(people - rides);
  });
});

describe('tandas', () => {
  it('pasa a la siguiente tanda cuando se agota', () => {
    const db = createSeed();
    expect(activeBatch(db, 'tt-general')?.name).toBe('Preventa 2');
    const b2 = db.batches.find((b) => b.id === 'b-gen-2')!;
    b2.sold = b2.quota;
    expect(activeBatch(db, 'tt-general')?.name).toBe('General');
  });
  it('respeta fechas de apertura', () => {
    const db = createSeed();
    db.batches.find((b) => b.id === 'b-gen-2')!.opensAt = '2099-01-01T00:00:00Z';
    expect(activeBatch(db, 'tt-general')?.name).toBe('General');
  });
  it('descuenta reservas del disponible', () => {
    expect(available({ quota: 10, sold: 4, reserved: 3 } as never)).toBe(3);
  });
  it('no llama agotada a una tanda futura o cerrada con cupo', () => {
    const db = createSeed();
    const now = new Date('2026-10-19T12:00:00Z');
    const batch = db.batches.find((b) => b.id === 'b-gen-2')!;
    batch.opensAt = '2026-10-20T12:00:00Z';
    expect(batchState(db, batch, now)).toBe('proxima');
    batch.opensAt = undefined;
    batch.closesAt = '2026-10-18T12:00:00Z';
    expect(batchState(db, batch, now)).toBe('cerrada');
    batch.sold = batch.quota;
    expect(batchState(db, batch, now)).toBe('agotada');
  });
  it('pasada la hora límite de ingreso, la tanda no se vende más y sigue la próxima', () => {
    const db = createSeed();
    db.event.date = '2027-01-17T01:00:00Z';   // sábado 16, 22:00 en Argentina
    db.batches.find((b) => b.id === 'b-gen-2')!.entryUntil = '00:30';
    expect(new Date(entryDeadline(db.event.date, '00:30')).toISOString()).toBe('2027-01-17T03:30:00.000Z');
    expect(new Date(entryDeadline(db.event.date, '23:00')).toISOString()).toBe('2027-01-17T02:00:00.000Z');
    // Empieza de madrugada (01:15): "hasta las 02:30" es esa misma madrugada.
    expect(new Date(entryDeadline('2026-11-28T04:15:00Z', '02:30')).toISOString()).toBe('2026-11-28T05:30:00.000Z');
    expect(activeBatch(db, 'tt-general', new Date('2027-01-17T03:29:00Z'))?.id).toBe('b-gen-2');
    expect(activeBatch(db, 'tt-general', new Date('2027-01-17T03:30:00Z'))?.name).toBe('General');
    // En la fiesta de prueba no se mira la hora: se puede ensayar cualquier día.
    db.event.id = sandboxEventId!;
    expect(activeBatch(db, 'tt-general', new Date('2027-01-17T03:30:00Z'))?.id).toBe('b-gen-2');
  });
});

describe('QR', () => {
  it('firma y verifica el QR dinámico, y rechaza capturas viejas', async () => {
    const now = Date.UTC(2026, 10, 21, 3, 0);
    const tok = await dynamicToken('tk-1', 'secreto', now);
    const p = parseToken(tok)!;
    expect(await verifyToken(p, 'secreto', now)).toBe('valido');
    expect(await verifyToken(p, 'secreto', now + 30_000)).toBe('valido');
    expect(await verifyToken(p, 'secreto', now + 90_000)).toBe('vencido');
    expect(await verifyToken(p, 'otro', now)).toBe('firma_invalida');
    expect(windowAt(now)).toBe(p.window);
  });
  it('acepta el QR fijo del mail', async () => {
    const p = parseToken(await staticToken('tk-1', 's'))!;
    expect(await verifyToken(p, 's')).toBe('valido_fijo');
  });
  it('rechaza formatos ajenos', () => {
    expect(parseToken('https://otra-cosa.com')).toBeNull();
  });
});

describe('permisos', () => {
  it('el owner supera los topes comerciales y conserva el stock real', () => {
    const db = createSeed();
    const t = { ...db.ticketTypes[0]!, maxPerOrder: 2 };
    const b = { ...db.batches[0]!, quota: 10, sold: 1, reserved: 2, free: false };
    expect(purchaseLimit(t, b)).toBe(2);
    expect(purchaseLimit(t, b, true)).toBe(7);
    expect(purchaseLimit(t, { ...b, free: true, maxPerDni: 1 })).toBe(1);
    expect(purchaseLimit(t, { ...b, free: true, maxPerDni: 1 }, true)).toBe(7);
    expect(purchaseLimit(t, { ...b, sold: 10, reserved: 0 }, true)).toBe(0);
  });
  it('cada rol ve lo suyo', () => {
    expect(can(['rrpp'], 'sales.view_own')).toBe(true);
    expect(can(['rrpp'], 'sales.view_all')).toBe(false);
    expect(can(['puerta'], 'buyers.view')).toBe(false);
    expect(can(['owner'], 'config.edit')).toBe(true);
    // El dueño tiene todo, salvo la vista acotada del invitado (él ya ve todo).
    expect(Object.keys(PERMISSIONS).filter((p) => p !== 'guest.view').every((p) => can(['owner'], p as keyof typeof PERMISSIONS))).toBe(true);
    expect(can(['owner'], 'guest.view')).toBe(false);
    expect(homeFor(['barra'])).toBe('/staff/barra');
    expect(homeFor(['cliente'])).toBe('/mi-cuenta');
  });
});

describe('reportes', () => {
  it('lo recaudado se reparte entre Mercado Pago y transferencias, y MP cobra solo lo suyo', () => {
    const db = createSeed();
    db.orders[0]!.payMethod = 'transferencia';
    const s = eventSummary(db);
    expect(s.mp + s.transfer).toBe(s.gross);
    expect(s.mpFees).toBe(Math.round((s.mp * db.settings.mpFeePct) / 100));
    expect(s.people).toBeLessThanOrEqual(s.capacity);
  });
  it('el equipo de un organizador son sus públicas', () => {
    expect(teamRows(createSeed(), 'u-tomi').map((r) => r.userId).sort()).toEqual(['u-cami', 'u-juani', 'u-lauti']);
  });
  it('suma el cobro externo en Otro sin inventar entradas ni comisión de Mercado Pago', () => {
    const db = createSeed();
    const before = eventSummary(db);
    const after = eventSummary(db, [{ id: 'external-1', ticketTypeId: 'mesa', amount: 250000, method: 'otro', at: '2026-11-16T21:00:00Z' }]);
    expect(after.gross).toBe(before.gross + 250000);
    expect(after.other).toBe(250000);
    expect(after.mpFees).toBe(before.mpFees);
    expect(after.people).toBe(before.people);
  });
  it('el ranking está ordenado', () => {
    const rows = promoterRows(createSeed());
    expect(rows.every((r, i) => i === 0 || rows[i - 1]!.people >= r.people)).toBe(true);
  });
});
