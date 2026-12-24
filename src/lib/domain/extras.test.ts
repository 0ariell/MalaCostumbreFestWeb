import { describe, expect, it } from 'vitest';
import { choiceCost, choiceLimit, giftRoom, usedUp } from './extras';
import { choiceLines, choiceTotal, setPick, toOrderItems } from './choices';
import type { Batch, ChoiceRule, DB, TicketType } from './types';

const T = (id: string, x: Partial<TicketType> = {}) => ({ id, name: id, sector: 'extra', extraKind: 'retiro', peoplePerUnit: 1, maxPerOrder: 10, sortOrder: 1, active: true, sellable: true, ...x }) as TicketType;
const B = (ticketTypeId: string, price: number, quota: number, x: Partial<Batch> = {}) => ({ id: `b-${ticketTypeId}`, ticketTypeId, name: ticketTypeId, sortOrder: 1, price, serviceFee: 0, quota, sold: 0, reserved: 0, free: false, ...x }) as Batch;
const rule = (x: Partial<ChoiceRule> = {}): ChoiceRule => ({ id: 'prenda', title: 'Elegí tu prenda', pick: 1, per: 'entrada', included: true, options: ['remera', 'pantalon'], ...x });
const setup = (r: ChoiceRule[], entry: Partial<TicketType> = {}) => {
  const t = T('general', { sector: 'comun', extraKind: null, choices: r, ...entry });
  return { t, db: { ticketTypes: [t, T('remera'), T('pantalon')], batches: [B('general', 6000, 100), B('remera', 5000, 3), B('pantalon', 8000, 2, { serviceFee: 100 })] } as unknown as DB };
};

describe('adicionales que se eligen con una entrada', () => {
  it('pide lo que falta, lo emprolija y arma el pedido', () => {
    const { t, db } = setup([rule()]);
    const items = [{ t, q: 2 }];
    let [l] = choiceLines(db, items, {});
    expect([l!.need, l!.missing, l!.auto]).toEqual([2, 2, false]);
    let picks = setPick({}, l!, 'remera', 1);
    [l] = choiceLines(db, items, picks);
    picks = setPick(picks, l!, 'pantalon', 5);
    const lines = choiceLines(db, items, picks);
    expect(lines[0]!.picked).toEqual({ remera: 1, pantalon: 1 });
    expect(toOrderItems(items, lines)).toEqual([{ ticketTypeId: 'general', quantity: 2, choices: [{ rule: 'prenda', ticketTypeId: 'remera', quantity: 1 }, { rule: 'prenda', ticketTypeId: 'pantalon', quantity: 1 }] }]);
    // Bajó a una entrada: sobra una elección y se olvida.
    expect(choiceLines(db, [{ t, q: 1 }], picks)[0]!.got).toBe(1);
  });
  it('el stock es uno: lo suelto y lo elegido en otra regla se descuentan; lo oculto no se ofrece', () => {
    const { t, db } = setup([rule(), rule({ id: 'otra' })]);
    const remera = db.ticketTypes.find((x) => x.id === 'remera')!;
    const [a, b] = choiceLines(db, [{ t, q: 1 }, { t: remera, q: 1 }], { general: { prenda: { remera: 1 } } });
    expect([a!.options[0]!.left, b!.options[0]!.left]).toEqual([2, 1]);
    remera.active = false;
    expect(choiceLines(db, [{ t, q: 1 }], {})[0]!.options.map((o) => o.t.id)).toEqual(['pantalon']);
  });
  it('con una sola unidad, tocar otra opción la reemplaza', () => {
    const { t, db } = setup([rule()]);
    const l = choiceLines(db, [{ t, q: 1 }], { general: { prenda: { remera: 1 } } })[0]!;
    expect(setPick({}, l, 'pantalon', 1)).toEqual({ general: { prenda: { pantalon: 1 } } });
  });
  it('incluido no suma; aparte suma precio y cargo, y avisa el mínimo', () => {
    const inc = setup([rule()]), paid = setup([rule({ included: false })]);
    const picks = { general: { prenda: { pantalon: 1 } } };
    expect(choiceTotal(choiceLines(inc.db, [{ t: inc.t, q: 1 }], picks))).toEqual({ price: 0, fees: 0 });
    expect(choiceTotal(choiceLines(paid.db, [{ t: paid.t, q: 1 }], picks))).toEqual({ price: 8000, fees: 100 });
    expect(choiceCost(inc.db, inc.t)).toEqual({ min: 0, varies: false });
    expect(choiceCost(paid.db, paid.t)).toEqual({ min: 5000, varies: true });
  });
  it('una sola opción se completa sola y viaja sin elección', () => {
    const { t, db } = setup([rule({ options: ['remera'], per: 'persona' })], { peoplePerUnit: 3 });
    const lines = choiceLines(db, [{ t, q: 1 }], {});
    expect([lines[0]!.auto, lines[0]!.picked, lines[0]!.missing]).toEqual([true, { remera: 3 }, 0]);
    expect(toOrderItems([{ t, q: 1 }], lines)).toEqual([{ ticketTypeId: 'general', quantity: 1 }]);
  });
  it('una sola opción sin stock suficiente: falta, no se inventa', () => {
    const { t, db } = setup([rule({ options: ['remera'], per: 'persona' })], { peoplePerUnit: 5 });
    const [l] = choiceLines(db, [{ t, q: 1 }], {});
    expect([l!.picked, l!.missing]).toEqual([{ remera: 3 }, 2]);
  });
  it('regalos: entran los que la base puede guardar, aunque la tanda no esté a la venta', () => {
    const { t, db } = setup([rule({ options: ['remera'] })]);
    expect(giftRoom(db, t, 1)).toBe(3);
    // El adicional todavía no abrió su venta: igual se puede regalar.
    db.batches[1]!.opensAt = '2999-01-01T00:00:00Z';
    expect(giftRoom(db, t, 1)).toBe(3);
    // Cada link sale entero de una tanda: 2 + 1 lugares no alcanzan para dos links de 2.
    const sola = T('sola', { sector: 'comun', extraKind: null });
    db.batches.push(B('sola', 1, 3, { id: 's1' }), B('sola', 1, 3, { id: 's2', sortOrder: 2 }));
    expect([giftRoom(db, sola, 2), giftRoom(db, sola, 3), giftRoom(db, sola, 1, 's1')]).toEqual([2, 2, 3]);
    // Ya no se entra con esa tanda.
    db.event = { id: 'x', date: '2027-01-17T01:00:00Z' } as DB['event'];
    db.batches.at(-1)!.entryUntil = '00:00';
    expect(giftRoom(db, sola, 1, '', new Date('2027-01-17T03:00:00Z'))).toBe(3);
  });
  it('el stock de los adicionales frena la venta de la entrada', () => {
    expect(choiceLimit(setup([rule()]).db, setup([rule()]).t)).toBe(5);
    // Con otra tanda abierta: incluido suma las dos; aparte, solo la que se vende ahora (la otra vale distinto).
    const more = (r: ChoiceRule) => { const x = setup([r]); x.db.batches.push(B('remera', 9000, 10, { id: 'b2', sortOrder: 2 })); return choiceLimit(x.db, x.t); };
    expect([more(rule()), more(rule({ included: false }))]).toEqual([15, 5]);
    const two = setup([rule({ pick: 2 })]);
    expect(choiceLimit(two.db, two.t)).toBe(2);
    expect(choiceLimit(two.db, T('sola'))).toBe(Infinity);
  });
  it('el tope cuenta lo que ya se llevan las otras cosas de la compra', () => {
    const vaso = T('remera'), vip = T('vip', { sector: 'vip', extraKind: null, choices: [rule({ options: ['remera'] })] }), combo = { ...vip, id: 'combo' };
    const db = { ticketTypes: [vaso, vip, combo], batches: [B('vip', 1, 50), B('combo', 1, 50), B('remera', 1, 10)] } as unknown as DB;
    // 8 VIP con vaso sobre 10: quedan 2 para los combos y 2 sueltos.
    expect([choiceLimit(db, combo, [{ t: vip, q: 8 }]), choiceLimit(db, vaso, [{ t: vip, q: 8 }])]).toEqual([2, 2]);
    expect(choiceLimit(db, vip, [{ t: vaso, q: 10 }])).toBe(0);
    expect(usedUp(db, [{ t: vip, q: 8 }])).toBeNull();
    expect(usedUp(db, [{ t: vip, q: 8 }, { t: combo, q: 5 }])).toEqual({ name: 'remera', stock: 10, taken: 13 });
    // Dos reglas de la misma entrada que piden el mismo adicional se cuentan juntas.
    expect(choiceLimit(db, { ...vip, choices: [rule({ options: ['remera'] }), rule({ id: 'b', options: ['remera'] })] })).toBe(5);
  });
});
