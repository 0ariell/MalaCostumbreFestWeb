/**
 * Ganancia de las bebidas cerradas (botellas, combos de botella, cervezas): lo cobrado, lo que nos salió y la diferencia.
 * Solo cuentan los productos con costo cargado en la carta. Los tragos no llevan costo.
 */
export interface MarginLine { cobrado: number; costo: number }
export interface MarginProduct extends MarginLine { id: string; name: string; sold: number; unitCost: number }
export interface MarginShift extends MarginLine { shiftId: string | null; bar: string; staff: string }
export interface BarMargin extends MarginLine { units: number; products: MarginProduct[]; shifts: MarginShift[]; missingCost: string[] }

const n = (v: unknown) => Number(v) || 0;
export const profit = (x: MarginLine) => x.cobrado - x.costo;
/** Margen sobre lo cobrado, en %. */
export const marginPct = (x: MarginLine) => (x.cobrado > 0 ? Math.round((profit(x) * 100) / x.cobrado) : 0);

export function parseBarMargin(r: Record<string, any> | null | undefined): BarMargin {
  return {
    cobrado: n(r?.cobrado), costo: n(r?.costo), units: n(r?.unidades),
    products: (r?.productos ?? []).map((p: any) => ({ id: String(p.id), name: String(p.nombre ?? ''), sold: n(p.vendidas), cobrado: n(p.cobrado), costo: n(p.costo), unitCost: n(p.costo_unidad) })),
    shifts: (r?.por_caja ?? []).map((s: any) => ({ shiftId: s.caja ?? null, bar: String(s.barra ?? 'Barra'), staff: String(s.barman ?? ''), cobrado: n(s.cobrado), costo: n(s.costo) })),
    missingCost: (r?.sin_costo ?? []).map(String),
  };
}
