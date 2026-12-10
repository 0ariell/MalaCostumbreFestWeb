import { describe, expect, it } from 'vitest';
import { ago } from './transacciones/Partes';
import { rowsFor } from './entradas/NewEntrySheet';

// F8.2: la lógica pura que salió de las pantallas grandes queda probada aparte.
describe('ago (Transacciones)', () => {
  const now = Date.parse('2026-11-28T04:00:00Z');
  const at = (min: number) => new Date(now - min * 60_000).toISOString();
  it('menos de un minuto, o en el futuro: "recién"', () => {
    expect(ago(at(0.5), now)).toBe('recién');
    expect(ago(at(-5), now)).toBe('recién');
  });
  it('minutos y horas', () => {
    expect(ago(at(12), now)).toBe('hace 12 min');
    expect(ago(at(60), now)).toBe('hace 1 h');
    expect(ago(at(135), now)).toBe('hace 2 h 15 min');
  });
});

describe('rowsFor (nueva entrada)', () => {
  it('general arranca con 3 tandas de precio creciente', () => {
    const r = rowsFor('general');
    expect(r.map((x) => x.name)).toEqual(['Tanda 1', 'Tanda 2', 'Tanda 3']);
    expect(r.every((x, i) => i === 0 || x.price > r[i - 1].price)).toBe(true);
  });
  it('voucher: una tanda de 5', () => expect(rowsFor('voucher')).toEqual([{ key: 1, name: 'Tanda 1', price: 100000, quota: 5 }]));
  it('gratis: una tanda sin precio', () => expect(rowsFor('gratis')[0].price).toBe(0));
});
