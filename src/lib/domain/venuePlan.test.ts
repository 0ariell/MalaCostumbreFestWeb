import { describe, expect, it } from 'vitest';
import { moveSpot, newSpot, planWarnings, sanitizePlan, validPlanImage } from './venuePlan';

const IMG = 'https://x.supabase.co/storage/v1/object/public/portadas/plano.webp';

describe('plano del lugar (F6.3)', () => {
  it('sin plano o con un plano roto: null', () => {
    expect(sanitizePlan(null)).toBeNull();
    expect(sanitizePlan({ layout: 'legacy_vinicius' })).toBeNull();
    expect(sanitizePlan({ layout: 'image', image: 'javascript:alert(1)' })).toBeNull();
    expect(sanitizePlan({ layout: 'image', image: 'http://inseguro.com/a.jpg' })).toBeNull();
  });
  it('acepta imágenes HTTPS y las de /brand/', () => {
    expect(validPlanImage(IMG)).toBe(true);
    expect(validPlanImage('/brand/mapa-vinicius.jpg')).toBe(true);
    expect(validPlanImage('/brand/../secreto')).toBe(false);
  });
  it('el formato viejo (solo entrada y posición) sigue andando, con el nombre de la entrada como número', () => {
    const p = sanitizePlan({ layout: 'image', image: IMG, tables: [{ ticketTypeId: 't1', x: 10, y: 20 }] }, { t1: 'MESA 4' })!;
    expect(p.tables).toEqual([{ id: 't1', n: '4', x: 10, y: 20, w: 9, h: 6, shape: 'rect', ticketTypeId: 't1' }]);
  });
  it('recorta lo que se sale y descarta lo inválido o repetido', () => {
    const p = sanitizePlan({ layout: 'image', image: IMG, ratio: 0.47, tables: [
      { id: 'a', n: ' 1 ', x: 150, y: -3, w: 100, h: 0.5, shape: 'round' },
      { id: 'a', n: '2', x: 5, y: 5 },
      { id: 'b', x: 'mal', y: 5 },
      'basura',
    ] })!;
    expect(p.ratio).toBe(0.47);
    expect(p.tables).toEqual([{ id: 'a', n: '1', x: 100, y: 0, w: 40, h: 2, shape: 'round' }]);
  });
  it('mesa nueva: próximo número libre y sin taparse con otra', () => {
    const p = sanitizePlan({ layout: 'image', image: IMG, tables: [{ id: 'a', n: '1', x: 50, y: 50 }] })!;
    const s = newSpot(p, 't9');
    expect(s.n).toBe('2');
    expect(s.ticketTypeId).toBe('t9');
    expect([s.x, s.y]).not.toEqual([50, 50]);
    expect(moveSpot(s, 200, -200)).toMatchObject({ x: 100, y: 0 });
  });
  it('avisa mesas a la venta sin ubicar, entradas repetidas y números repetidos', () => {
    const p = sanitizePlan({ layout: 'image', image: IMG, tables: [
      { id: 'a', n: '1', x: 1, y: 1, ticketTypeId: 't1' }, { id: 'b', n: '1', x: 2, y: 2, ticketTypeId: 't1' },
    ] })!;
    expect(planWarnings(p, ['t1', 't2', 't3'])).toEqual([
      '2 mesas a la venta no están en el plano: no se van a poder elegir desde el mapa.',
      'Hay dos mesas del plano con la misma entrada: al elegir una, se marcan las dos.',
      'Hay dos mesas con el mismo número.',
    ]);
  });

  it('una mesa nueva copia el tamaño y la forma de la última; sin mesas, sale cuadrada según la imagen', () => {
    const base = sanitizePlan({ layout: 'image', image: IMG, ratio: 0.5, tables: [{ id: 'a', n: '1', x: 10, y: 10, w: 10.6, h: 4.8, shape: 'round' }] })!;
    expect(newSpot(base)).toMatchObject({ w: 10.6, h: 4.8, shape: 'round' });
    const empty = { ...base, tables: [] };
    expect(newSpot(empty)).toMatchObject({ w: 9, h: 4.5, shape: 'rect' });
  });
});
