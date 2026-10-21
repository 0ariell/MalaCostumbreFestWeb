import { describe, expect, it } from 'vitest';
import { marginPct, parseBarMargin, profit } from './barMargin';

describe('ganancia de la barra', () => {
  it('lee el resumen del servidor y calcula la diferencia', () => {
    const m = parseBarMargin({ cobrado: 250000, costo: 120000, unidades: 3, productos: [{ id: 'p', nombre: 'Botella', vendidas: 3, cobrado: 250000, costo: 120000, costo_unidad: 40000 }], por_caja: [{ caja: 's', barra: 'Barra 1', barman: 'Ana', cobrado: 200000, costo: 80000 }], sin_costo: ['Cerveza'] });
    expect(profit(m)).toBe(130000);
    expect(marginPct(m)).toBe(52);
    expect(m.products[0]).toMatchObject({ name: 'Botella', sold: 3, unitCost: 40000 });
    expect(profit(m.shifts[0])).toBe(120000);
    expect(m.missingCost).toEqual(['Cerveza']);
  });
  it('sin ventas no divide por cero', () => {
    expect(marginPct(parseBarMargin({}))).toBe(0);
  });
});
