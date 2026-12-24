import { describe, expect, it } from 'vitest';
import { roomFor, type SaleOffer } from './eventOffer';
import type { TicketType } from '@/lib/domain/types';

const T = (id: string, sector: string, peoplePerUnit = 1) => ({ id, sector, peoplePerUnit }) as TicketType;
const offer = (rows: [string, number | null, number | null][]) => new Map(rows.map(([typeId, people, sector]) => [typeId, { typeId, people, sector } as SaleOffer]));

describe('lugares que quedan, contando toda la compra', () => {
  const vip = T('vip', 'vip'), combo = T('combo', 'vip'), general = T('general', 'comun'), promo = T('promo', 'comun', 5), bus = T('bus', 'extra');
  it('dos entradas del mismo sector comparten sus lugares; los adicionales no ocupan', () => {
    const o = offer([['combo', null, 3], ['general', 8, 20], ['promo', 8, 20], ['bus', null, null]]);
    expect(roomFor(o, combo, [{ t: vip, q: 2 }, { t: bus, q: 9 }])).toBe(1);
    expect(roomFor(o, combo, [{ t: general, q: 2 }])).toBe(3);
    expect(roomFor(o, promo, [{ t: vip, q: 2 }])).toBe(1);
    expect(roomFor(o, general, [{ t: promo, q: 1 }])).toBe(3);
    expect(roomFor(o, bus, [{ t: vip, q: 9 }])).toBe(Infinity);
  });
  it('sin datos del servidor no frena: decide la base', () => {
    expect(roomFor(undefined, vip, [])).toBe(Infinity);
    expect(roomFor(offer([['vip', null, null]]), vip, [{ t: combo, q: 50 }])).toBe(Infinity);
  });
});
