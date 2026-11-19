import type { Settings } from './types';

/**
 * Qué maneja Mala Costumbre en cada fecha. Hay lugares donde la barra (o la puerta) la maneja el boliche:
 * entonces todo lo de barra (o de puerta) desaparece del panel y de las apps de esa fecha.
 * Sin dato, las dos están prendidas (así funcionaban todas las fechas antes de este ajuste).
 */
export interface EventFeatures { bar: boolean; door: boolean }
export const featuresOf = (s?: Partial<Settings> | null): EventFeatures => ({ bar: s?.barEnabled !== false, door: s?.doorEnabled !== false });
