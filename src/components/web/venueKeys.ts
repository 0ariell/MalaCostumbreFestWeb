/** Estado de cada mesa en el plano (PlanMap.tsx, que se baja solo cuando hay plano). */
export type TableState = 'libre' | 'elegida' | 'vendida' | 'cerrada';
export interface MapTable { state: TableState; label: string }
