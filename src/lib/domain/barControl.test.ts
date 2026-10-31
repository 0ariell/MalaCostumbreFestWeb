import { describe, expect, it } from 'vitest';
import { barFlags, nightTotals, parseControl, type Control, type ControlShift } from './barControl';

const NOW = new Date('2026-11-21T03:00:00-03:00').getTime();
const shift = (over: Partial<ControlShift> = {}): ControlShift => ({
  id: 's1', userId: 'u1', name: 'Ana', station: 'Barra 1', openedAt: '2026-11-20T23:00:00-03:00', closedAt: null, closed: false, float: 20000, byLead: false, closedBy: null,
  closeNote: null, reviewNote: null, sales: 40, total: 400000, cash: 200000, digital: 200000, wallet: 0, voids: 0, voidsTotal: 0, voidsWithRequest: 0, withdrawn: 0,
  expected: 60000, counted: null, difference: null, ...over,
});
const night = (shifts: ControlShift[], requests: Control['requests'] = [], stock: Control['stock'] = []): Control => ({ shifts, requests, voids: [], withdrawals: [], stock });

describe('alertas del control de barra', () => {
  it('una caja justa o con diferencia dentro del vuelto no genera aviso', () => {
    const c = night([shift({ closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 220000, difference: 0 }), shift({ id: 's2', closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 219700, difference: -300 })]);
    expect(barFlags(c, NOW)).toEqual([]);
  });

  it('una caja que cerró faltando plata avisa con el monto y es grave desde $3.000', () => {
    const flags = barFlags(night([shift({ closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 215000, difference: -5000, expected: 220000 })]), NOW);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ level: 'alta', who: 'Ana' });
    expect(flags[0].title).toContain('faltan');
    expect(flags[0].detail).toContain('debía haber');
  });

  it('una diferencia chica que falta es de nivel medio; si sobra también, y lo explica', () => {
    const falta = barFlags(night([shift({ closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 219000, difference: -1000 })]), NOW);
    expect(falta[0].level).toBe('media');
    const sobra = barFlags(night([shift({ closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 221500, difference: 1500 })]), NOW);
    expect(sobra[0].title).toContain('sobran');
    expect(sobra[0].detail).toContain('venta sin cargar');
  });

  it('deshacer muchas ventas se marca por porcentaje, no por cantidad suelta', () => {
    expect(barFlags(night([shift({ sales: 200, voids: 4 })]), NOW)).toEqual([]);   // 2 %: normal
    const flags = barFlags(night([shift({ sales: 12, voids: 4 })]), NOW);         // 25 %
    expect(flags[0]).toMatchObject({ level: 'alta' });
    expect(flags[0].title).toContain('deshizo 4 de 16');
  });

  it('las anulaciones fuera de tiempo aprobadas se juntan en un aviso', () => {
    expect(barFlags(night([shift({ voidsWithRequest: 1 })]), NOW)).toEqual([]);
    expect(barFlags(night([shift({ voidsWithRequest: 2 })]), NOW)[0].title).toContain('fuera de tiempo');
  });

  it('una caja abierta con mucha plata o olvidada avisa; una cerrada no', () => {
    const flags = barFlags(night([shift({ expected: 180000 }), shift({ id: 's2', name: 'Beto', openedAt: '2026-11-20T10:00:00-03:00', expected: 10000 })]), NOW);
    expect(flags.map((f) => f.id)).toEqual(expect.arrayContaining(['plata-s1', 'olvidada-s2']));
    expect(barFlags(night([shift({ expected: 180000, closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 180000, difference: 0 })]), NOW)).toEqual([]);
  });

  it('vender mucho menos que el resto solo se compara con al menos otras dos cajas', () => {
    const base = { openedAt: '2026-11-20T23:00:00-03:00' };
    const two = night([shift({ ...base, sales: 40 }), shift({ id: 's2', ...base, sales: 5 })]);
    expect(barFlags(two, NOW).some((f) => f.id.startsWith('ritmo'))).toBe(false);
    const three = night([shift({ ...base, sales: 40 }), shift({ id: 's2', ...base, sales: 44 }), shift({ id: 's3', name: 'Cora', ...base, sales: 8 })]);
    const flags = barFlags(three, NOW);
    expect(flags.find((f) => f.id === 'ritmo-s3')?.title).toContain('vende mucho menos');
  });

  it('un pedido sin resolver hace más de 10 minutos se marca', () => {
    const req = { id: 'r1', status: 'pendiente' as const, reason: 'cobré mal', requestedAt: '2026-11-21T02:40:00-03:00', decidedAt: null, note: null, who: 'Ana', decidedBy: null, station: 'Barra 1', total: 10000, saleAt: '2026-11-21T02:00:00-03:00', items: [] };
    expect(barFlags(night([shift()], [req]), NOW).some((f) => f.id === 'pedido-r1')).toBe(true);
    expect(barFlags(night([shift()], [{ ...req, requestedAt: '2026-11-21T02:55:00-03:00' }]), NOW).some((f) => f.id === 'pedido-r1')).toBe(false);
  });

  it('ordena lo grave primero', () => {
    const flags = barFlags(night([
      shift({ id: 'a', closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 219000, difference: -1000 }),
      shift({ id: 'b', name: 'Beto', closed: true, closedAt: '2026-11-21T02:00:00-03:00', counted: 200000, difference: -20000 }),
    ]), NOW);
    expect(flags.map((f) => f.level)).toEqual(['alta', 'media']);
  });
});

describe('alertas del inventario', () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: 'p1', name: 'Fernet', category: 'botellas', price: 30000, units: 1, opening: 10, openingAt: 'x', closing: 4, closingAt: 'y', restocks: 0, shrink: 0, sold: 3, should: 7, missing: 3, ...over }) as Control['stock'][number];
  it('faltan botellas: avisa con el valor y es grave desde $30.000', () => {
    const f = barFlags(night([], [], [row()]), NOW);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ level: 'alta', title: 'Faltan 3 de Fernet' });
    expect(f[0].detail).toContain('$90.000');
    expect(barFlags(night([], [], [row({ price: 5000, missing: 2 })]), NOW)[0].level).toBe('media');
  });
  it('sobran botellas es un aviso medio; sin conteo de cierre o justo no avisa', () => {
    expect(barFlags(night([], [], [row({ missing: -1 })]), NOW)[0]).toMatchObject({ level: 'media', title: 'Sobran 1 de Fernet' });
    expect(barFlags(night([], [], [row({ missing: null, closing: null })]), NOW)).toEqual([]);
    expect(barFlags(night([], [], [row({ missing: 0 })]), NOW)).toEqual([]);
  });
});

describe('totales de la noche', () => {
  it('separa cajas abiertas de cerradas y suma lo que faltó', () => {
    const t = nightTotals(night([
      shift({ id: 'a', expected: 50000 }),
      shift({ id: 'b', closed: true, closedAt: 'x', difference: -2000 }),
      shift({ id: 'c', closed: true, closedAt: 'x', difference: 700 }),
    ]));
    expect(t).toMatchObject({ open: 1, closed: 2, cashInOpen: 50000, difference: -1300, missing: -2000 });
  });
});

describe('lectura de lo que manda el servidor', () => {
  it('convierte los nombres del servidor y no se rompe con listas vacías', () => {
    expect(parseControl({})).toEqual({ shifts: [], requests: [], voids: [], withdrawals: [], stock: [] });
    const c = parseControl({ cajas: [{ id: 's', user_id: 'u', nombre: 'Ana', barra: 'Barra 1', abierta_a: 'x', fondo: 1, cerrada: false, ventas: 2, total: 3, efectivo: 4, transferencia: 5, saldo: 6, anuladas: 7, anuladas_total: 8, anuladas_con_pedido: 9, retiros: 10, esperado: 11 }] });
    expect(c.shifts[0]).toMatchObject({ name: 'Ana', station: 'Barra 1', float: 1, voids: 7, voidsWithRequest: 9, withdrawn: 10, expected: 11, counted: null, difference: null });
  });
});

describe('stock en vivo', () => {
  it('lee cuántas quedan y avisa cuando se acaba', async () => {
    const { parseStockLeft, stockLevel, stockText, lowThreshold } = await import('./barControl');
    const m = parseStockLeft([{ id: 'a', quedan: 11, base: 16 }, { id: 'b', quedan: 0, base: 12 }, { id: 'c', quedan: 2, base: 40 }, { id: 'x' }]);
    expect(Object.keys(m)).toEqual(['a', 'b', 'c']);
    expect(lowThreshold(40)).toBe(6);
    expect(lowThreshold(4)).toBe(2);
    expect(stockLevel(m.a)).toBe('ok');
    expect(stockLevel(m.b)).toBe('agotado');
    expect(stockLevel(m.c)).toBe('bajo');
    expect(stockLevel({ left: -3, base: 10 })).toBe('agotado');
    expect(stockLevel(undefined)).toBeNull();
    expect(stockText(m.b)).toBe('Agotado');
    expect(stockText(m.c)).toBe('Quedan 2');
  });
});

describe('carga de stock', () => {
  const row = (x: Partial<import('./barControl').StockRow> = {}) => ({ id: 'a', name: 'Fernet', category: 'botellas', price: 50000, units: 1, opening: 10, openingAt: null, closing: null, closingAt: null, restocks: 6, shrink: 1, sold: 4, should: 11, missing: null, ...x });
  it('el cierre es a ciegas: nunca dice cuántas deberían quedar', async () => {
    const { stockHint } = await import('./barControl');
    expect(stockHint(row(), 'cierre')).not.toMatch(/11|deber/i);
    expect(stockHint(row(), 'reposicion')).toBe('Ya entraron 6 · quedan 11');
    expect(stockHint(row(), 'merma')).toBe('Ya cargaste 1 · quedan 11');
    expect(stockHint(row({ opening: null, should: null }), 'apertura')).toBe('Sin contar todavía');
    expect(stockHint(row({ units: 2 }), 'apertura')).toBe('Contaste 10 al abrir · cada venta gasta 2');
  });
  it('arranca con lo ya contado y muestra las diferencias del cierre', async () => {
    const { startValue, stockDifferences } = await import('./barControl');
    expect(startValue(row(), 'apertura')).toBe(10);
    expect(startValue(row(), 'reposicion')).toBeNull();
    const diffs = stockDifferences([row({ closing: 8, missing: 3 }), row({ id: 'b', name: 'Gin', closing: 5, missing: 0 }), row({ id: 'c', name: 'Vodka', price: 10000, closing: 7, missing: -1 })]);
    expect(diffs).toEqual([{ id: 'a', name: 'Fernet', missing: 3, value: 150000 }, { id: 'c', name: 'Vodka', missing: -1, value: -10000 }]);
  });
});
