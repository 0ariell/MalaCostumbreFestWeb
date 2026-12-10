import { describe, expect, it } from 'vitest';
import { doorsPhrase, isSoldOut, placeOf } from './comun';
import { paymentDeadlineText } from '../CheckoutResult';
import type { Line } from '../useTickets';

// F8.2: la lógica pura que salió de las pantallas grandes queda probada aparte.
const batch = (over: Record<string, unknown> = {}) => ({ quota: 10, sold: 0, reserved: 0, closesAt: null, ...over }) as unknown as Line['all'][number];
const line = (kind: string, all: Line['all'], b?: Line['b'], soldOutside = false) =>
  ({ t: { kind, soldOutside } as unknown as Line['t'], b, all, q: 0 }) as Line;

describe('isSoldOut', () => {
  it('vendida por fuera, aunque quede cupo', () => expect(isSoldOut(line('general', [batch()], batch(), true))).toBe(true));
  it('con una tanda activa no está vendida', () => expect(isSoldOut(line('general', [batch()], batch()))).toBe(false));
  it('sin tanda activa y todas sin cupo: vendida', () =>
    expect(isSoldOut(line('general', [batch({ sold: 10 }), batch({ sold: 6, reserved: 4 })]))).toBe(true));
  it('sin tandas cargadas no se muestra como vendida', () => expect(isSoldOut(line('general', []))).toBe(false));
  it('una mesa con la tanda ya cerrada figura vendida', () =>
    expect(isSoldOut(line('mesa', [batch({ closesAt: '2000-01-01T00:00:00Z' })]))).toBe(true));
  it('una entrada común con la tanda cerrada y cupo no', () =>
    expect(isSoldOut(line('general', [batch({ closesAt: '2000-01-01T00:00:00Z' })]))).toBe(false));
});

describe('placeOf y doorsPhrase', () => {
  it('sin dirección o "a confirmar" no muestra nada', () => {
    expect(placeOf(undefined, ' · ')).toBe('');
    expect(placeOf('   ', ' · ')).toBe('');
    expect(placeOf('Dirección a confirmar', ' · ')).toBe('');
  });
  it('limpia espacios y el punto final', () => expect(placeOf('  Av. Rivadavia 123. ', ' · ')).toBe(' · Av. Rivadavia 123'));
  it('una hora lleva "desde las"; un texto queda como está', () => {
    expect(doorsPhrase('23:30')).toBe('desde las 23:30');
    expect(doorsPhrase('Después del show')).toBe('Después del show');
  });
});

describe('paymentDeadlineText', () => {
  it('usa la hora de Argentina', () =>
    expect(paymentDeadlineText('2026-11-28T07:00:00Z')).toBe('el sábado 28/11 a las 04:00'));
});
