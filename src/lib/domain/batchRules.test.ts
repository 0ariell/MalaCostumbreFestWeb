import { describe, expect, it } from 'vitest';
import { batchRules, soldPrice, typeState, unitCredit } from './batches';
import type { Batch, DB, TicketType } from './types';

const t = { barCredit: 0 } as TicketType;
const b = (x: Partial<Batch>) => ({ free: false, price: 0, serviceFee: 0, quota: 10, sold: 0, reserved: 0, ...x }) as Batch;
const fmt = (n: number) => `$${n}`;

describe('reglas de la tanda en la web', () => {
  it('permite que una tanda anule el saldo por defecto con cero', () => {
    const type = { barCredit: 10000 } as TicketType;
    expect(unitCredit(type, b({}))).toBe(10000);
    expect(unitCredit(type, b({ barCredit: 0 }))).toBe(0);
    expect(unitCredit(type, b({ barCredit: 5000 }))).toBe(5000);
  });

  it('arma la línea solo con lo que está cargado', () => {
    expect(batchRules(t, b({ entryUntil: '02:30', maxPerDni: 1 }), fmt)).toBe('Entrás hasta las 02:30 · Una por persona');
    expect(batchRules(t, b({ barCredit: 10000, maxPerDni: 4 }), fmt)).toBe('Incluye $10000 para la barra · Hasta 4 por persona');
  });
  it('sin reglas, no muestra nada', () => {
    expect(batchRules(t, b({}), fmt)).toBe('');
  });
});

describe('estado que muestra el panel', () => {
  const type = (x: Partial<TicketType> = {}) => ({ id: 't', active: true, ...x }) as TicketType;
  const db = (tt: TicketType, batches: Partial<Batch>[]) => ({ ticketTypes: [tt], batches: batches.map((x, i) => b({ id: `b${i}`, ticketTypeId: 't', sortOrder: i, ...x })) }) as unknown as DB;
  const now = new Date('2026-11-20T12:00:00Z');
  it('con una tanda a la venta, en venta', () => {
    expect(typeState(db(type(), [{ sold: 10 }, {}]), type(), now)).toBe('en_venta');
  });
  it('sin tanda activa pero con una que abre más tarde: próxima, no agotada', () => {
    expect(typeState(db(type(), [{ sold: 10 }, { opensAt: '2026-11-21T00:00:00Z' }]), type(), now)).toBe('proxima');
  });
  it('cerrada por fecha con lugar: cerrada', () => {
    expect(typeState(db(type(), [{ closesAt: '2026-11-19T00:00:00Z' }]), type(), now)).toBe('cerrada');
  });
  it('todo vendido: agotada; con pagos pendientes: reservada', () => {
    expect(typeState(db(type(), [{ sold: 10 }]), type(), now)).toBe('agotada');
    expect(typeState(db(type(), [{ quota: 1, reserved: 1 }]), type(), now)).toBe('reservada');
  });
  it('oculta y vendida por fuera ganan', () => {
    const hidden = type({ active: false });
    expect(typeState(db(hidden, [{}]), hidden, now)).toBe('oculta');
    const outside = type({ soldOutside: true });
    expect(typeState(db(outside, [{ quota: 1 }]), outside, now)).toBe('por_fuera');
    expect(typeState(db(type(), []), type(), now)).toBe('sin_tandas');
  });
});

describe('precio de lo ya vendido', () => {
  it('usa la última tanda que vendió, con cargo', () => {
    expect(soldPrice([b({ sortOrder: 1, price: 100, serviceFee: 10, sold: 1 }), b({ sortOrder: 2, price: 200, serviceFee: 20, sold: 1 }), b({ sortOrder: 3, price: 300, sold: 0 })])).toBe(220);
  });
  it('vendida por fuera (sin ventas en la web): la primera tanda', () => {
    expect(soldPrice([b({ sortOrder: 2, price: 200 }), b({ sortOrder: 1, price: 150, serviceFee: 5 })])).toBe(155);
    expect(soldPrice([])).toBeUndefined();
  });
});
