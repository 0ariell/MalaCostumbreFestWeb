import { describe, expect, it } from 'vitest';
import { parseBarStats } from './barStats';

describe('parseBarStats', () => {
  it('lee crédito y unidades (los totales grandes pueden llegar como texto)', () => {
    expect(parseBarStats({ wallets: 2, sold: '9000', used: 1800, units: { p1: 3 }, at: 'x' })).toEqual({ wallets: 2, sold: 9000, used: 1800, units: { p1: 3 } });
    expect(parseBarStats({ wallets: 0, sold: 0, used: 0, units: {} })).toEqual({ wallets: 0, sold: 0, used: 0, units: {} });
  });
  it('rechaza lo que no tiene la forma', () => {
    expect(parseBarStats(null)).toBeNull();
    expect(parseBarStats([])).toBeNull();
    expect(parseBarStats({ wallets: 1, sold: 1, used: 1 })).toBeNull();
    expect(parseBarStats({ wallets: null, sold: 1, used: 1, units: {} })).toBeNull();
    expect(parseBarStats({ wallets: 1, sold: 1, used: 1, units: { p: 'x' } })).toBeNull();
  });
});
