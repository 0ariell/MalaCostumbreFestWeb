/** Lo chico del mapa de mesas que la portada usa siempre (el dibujo, VenueMap.tsx, se baja solo al abrirlo). */
export type TableState = 'libre' | 'elegida' | 'vendida' | 'cerrada';
export interface MapTable { state: TableState; label: string }
export const tableKey = (name: string) => name.trim().toUpperCase();
