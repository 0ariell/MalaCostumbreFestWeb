import type { ExtraKind, TicketType } from './types';

/** Cómo se nombra y se usa cada clase de adicional. Aparte de `extras.ts` para que la portada no lo baje. */
interface ExtraText {
  label: string; detail: string;
  /** Web: cómo se usa, en la voz del comprador. */
  ready: string; used: string; usedNote: string; show: string; use: string; note: string;
  /** Escaneos: "12 subieron de 40". */
  done: string;
}
export const EXTRA_TEXT: Record<ExtraKind, ExtraText> = {
  retiro: { label: 'Para retirar', detail: 'Vaso, remera, merchandising, comida: se entrega con su QR.', ready: 'Listo para retirar', used: 'Ya lo retiraste', usedNote: 'Entregado', show: 'Mostralo al retirarlo', use: 'al retirarlo', note: 'No sirve para entrar a la fiesta.', done: 'entregados' },
  bus: { label: 'Bus', detail: 'Lugares en un micro: se controla al subir.', ready: 'Listo para subir', used: 'Ya subiste', usedNote: 'Pasaje utilizado', show: 'Mostralo al subir al bus', use: 'al subir al bus', note: 'No sirve para entrar a la fiesta.', done: 'subieron' },
  estacionamiento: { label: 'Estacionamiento', detail: 'Lugar para el auto: se controla en la entrada de autos.', ready: 'Listo para estacionar', used: 'Ya estacionaste', usedNote: 'Lugar utilizado', show: 'Mostralo al entrar con el auto', use: 'al entrar con el auto', note: 'No sirve para entrar a la fiesta.', done: 'entraron' },
};
export const EXTRA_KINDS = Object.keys(EXTRA_TEXT) as ExtraKind[];
export const extraText = (t: Pick<TicketType, 'extraKind'>) => EXTRA_TEXT[t.extraKind ?? 'retiro'] ?? EXTRA_TEXT.retiro;
