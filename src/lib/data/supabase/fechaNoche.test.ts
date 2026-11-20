import { describe, expect, it } from 'vitest';
import { argentinaToIso, dayOf, hourOf, shortDate, longDate } from './events';
import { slugOf } from '@/config/supabase';

describe('fecha de la noche', () => {
  it('una fiesta de madrugada es de la noche anterior', () => {
    const iso = argentinaToIso('2026-11-27', '01:15');
    expect(iso).toBe('2026-11-28T04:15:00.000Z'); // sábado 28 a la 01:15
    expect(shortDate(iso)).toBe('Vie 27/11');
    expect(longDate(iso)).toBe('Viernes 27 de noviembre');
    expect(dayOf(iso)).toBe('2026-11-27');
    expect(hourOf(iso)).toBe('01:15');
    expect(slugOf(iso)).toBe('27-11');
  });
  it('una fiesta de noche no cambia', () => {
    const iso = argentinaToIso('2026-11-20', '23:00');
    expect(iso).toBe('2026-11-21T02:00:00.000Z');
    expect(shortDate(iso)).toBe('Vie 20/11');
    expect(dayOf(iso)).toBe('2026-11-20');
    expect(slugOf(iso)).toBe('20-11');
  });
  it('ida y vuelta en el formulario', () => {
    for (const iso of ['2026-11-28T04:15:00.000Z', '2026-11-21T02:00:00.000Z', '2026-11-21T05:00:00.000Z']) {
      expect(argentinaToIso(dayOf(iso), hourOf(iso))).toBe(iso);
    }
  });
});
