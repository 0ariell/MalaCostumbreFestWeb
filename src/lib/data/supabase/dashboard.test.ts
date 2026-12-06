import { describe, expect, it } from 'vitest';
import { parseDashboard } from './dashboard';

const base = { people: 2, inside: 1, capacity: 100, gross: 11500, mp: 5000, transfer: 4000, cash: 2000, other: 500, outsideGross: 1500, mpFees: 300, barCreditSold: 4000, barCreditUsed: 2500 };

describe('resumen de Inicio desde la base (F5.3)', () => {
  it('lee los números y las listas', () => {
    const d = parseDashboard({ ...base, gross: '11500', byPromoter: [{ userId: 'u', name: 'Tomi', people: '2', checkedIn: 1, revenue: 5000 }], hourly: [{ t: '2026-12-05T20:00:00Z', people: 2 }] });
    expect(d).toMatchObject({ gross: 11500, byPromoter: [{ name: 'Tomi', people: 2 }], hourly: [{ people: 2 }] });
  });
  it('si falta un número o no es un objeto, no muestra nada a medias', () => {
    expect(parseDashboard({ ...base, gross: null })).toBeNull();
    expect(parseDashboard([])).toBeNull();
    expect(parseDashboard(null)).toBeNull();
  });
});
