import { describe, expect, it } from 'vitest';
import { createSeed } from '@/lib/data/mock/seed';
import { activeBatch, available, peopleSold } from './batches';
import { organizerCommission, pickRule, promoterCommission, tierValue } from './commissions';
import { canSellCash, promoterCash } from './cash';
import { dynamicToken, parseToken, staticToken, verifyToken, windowAt } from './qr';
import { guestValidAt, validateScan } from './access';
import { splitCharge } from './wallet';
import { can, homeFor } from './permissions';
import { eventSummary, promoterRows } from './reports';
import type { CommissionRule } from './types';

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
});

describe('comisiones', () => {
  const rule = (p: Partial<CommissionRule>): CommissionRule => ({ id: 'x', eventId: 'e', name: 'x', beneficiary: 'rrpp', calc: 'porcentaje', tiers: [{ from: 0, value: 10 }], appliesTo: 'ambas', requiresCheckIn: false, active: true, ...p });
  it('elige la regla más específica', () => {
    const rules = [rule({ id: 'evento' }), rule({ id: 'tipo', ticketTypeId: 't1' }), rule({ id: 'publica', promoterId: 'p1' })];
    const order = { channel: 'online' } as never;
    expect(pickRule(rules, 'rrpp', order, { ticketTypeId: 't1', batchId: 'b' } as never, 'p1')?.id).toBe('publica');
    expect(pickRule(rules, 'rrpp', order, { ticketTypeId: 't1', batchId: 'b' } as never, 'p2')?.id).toBe('tipo');
    expect(pickRule(rules, 'rrpp', order, { ticketTypeId: 't2', batchId: 'b' } as never, 'p2')?.id).toBe('evento');
  });
  it('filtra por canal', () => {
    const rules = [rule({ appliesTo: 'online' })];
    expect(pickRule(rules, 'rrpp', { channel: 'efectivo' } as never, {} as never, 'p')).toBeUndefined();
  });
  it('aplica escalones', () => {
    const r = rule({ tiers: [{ from: 0, value: 8 }, { from: 30, value: 10 }, { from: 60, value: 12 }] });
    expect([tierValue(r, 0), tierValue(r, 29), tierValue(r, 30), tierValue(r, 75)]).toEqual([8, 8, 10, 12]);
  });
  it('calcula comisiones de pública y organizador', () => {
    const db = createSeed();
    const juani = promoterCommission(db, 'u-juani');
    expect(juani.commission).toBeGreaterThan(0);
    expect(juani.lines.every((l) => l.amount > 0)).toBe(true);
    expect(organizerCommission(db, 'u-tomi').commission).toBeGreaterThan(0);
  });
  it('solo comisiona lo que ingresó si la regla lo exige', () => {
    const db = createSeed();
    db.rules = [rule({ requiresCheckIn: true })];
    expect(promoterCommission(db, 'u-juani').commission).toBe(0);
    db.tickets.filter((t) => t.promoterId === 'u-juani').slice(0, 3).forEach((t) => (t.status = 'usada'));
    expect(promoterCommission(db, 'u-juani').commission).toBeGreaterThan(0);
  });
});

describe('caja', () => {
  it('deuda = vendido − rendido y respeta el tope', () => {
    const db = createSeed();
    const c = promoterCash(db, 'u-juani');
    expect(c.owed).toBe(c.sold - c.rendered);
    const limit = db.promoters.find((p) => p.userId === 'u-juani')!.cashLimit;
    expect(canSellCash(db, 'u-juani', limit - c.owed)).toBe(true);
    expect(canSellCash(db, 'u-juani', limit - c.owed + 1)).toBe(false);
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

describe('puerta', () => {
  it('deja pasar una vez y rechaza el segundo escaneo', async () => {
    const db = createSeed();
    const t = db.tickets.find((x) => x.ownerId === 'u-martina')!;
    const first = await validateScan(db, await dynamicToken(t.id, t.qrSecret));
    expect(first.ok).toBe(true);
    t.status = 'usada';
    const second = await validateScan(db, await dynamicToken(t.id, t.qrSecret));
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.reason).toBe('usada');
  });
  it('bloquea DNIs en blacklist', async () => {
    const db = createSeed();
    const t = db.tickets.find((x) => x.holderDni === db.blacklist[0]!.dni)!;
    const r = await validateScan(db, await dynamicToken(t.id, t.qrSecret));
    expect(r.ok ? 'ok' : r.reason).toBe('blacklist');
  });
  it('vence los free según la hora (cruzando medianoche)', () => {
    const g = { validUntil: '01:30' } as never;
    expect(guestValidAt(g, '23:50')).toBe(true);
    expect(guestValidAt(g, '01:30')).toBe(true);
    expect(guestValidAt(g, '01:45')).toBe(false);
  });
});

describe('barra', () => {
  it('descuenta del saldo y cobra la diferencia', () => {
    expect(splitCharge(12000, 10000)).toEqual({ total: 12000, fromWallet: 10000, extra: 2000, balanceAfter: 0 });
    expect(splitCharge(5000, 10000)).toEqual({ total: 5000, fromWallet: 5000, extra: 0, balanceAfter: 5000 });
    expect(splitCharge(5000, null).extra).toBe(5000);
  });
});

describe('permisos', () => {
  it('cada rol ve lo suyo', () => {
    expect(can(['rrpp'], 'sales.cash')).toBe(true);
    expect(can(['rrpp'], 'sales.view_all')).toBe(false);
    expect(can(['puerta'], 'buyers.view')).toBe(false);
    expect(can(['owner'], 'cash.reconcile')).toBe(true);
    expect(homeFor(['barra'])).toBe('/staff/barra');
    expect(homeFor(['cliente'])).toBe('/mi-cuenta');
  });
});

describe('reportes', () => {
  it('el neto es bruto menos MP y comisiones', () => {
    const s = eventSummary(createSeed());
    expect(s.net).toBe(s.gross - s.mpFees - s.rrppCommissions - s.organizerCommissions);
    expect(s.people).toBeLessThanOrEqual(s.capacity);
  });
  it('el ranking está ordenado', () => {
    const rows = promoterRows(createSeed());
    expect(rows.every((r, i) => i === 0 || rows[i - 1]!.people >= r.people)).toBe(true);
  });
});
