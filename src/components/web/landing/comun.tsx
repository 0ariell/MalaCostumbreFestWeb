import { lazy } from 'react';
import { available } from '@/lib/domain/batches';
import { useTickets, type Line } from '../useTickets';
import { BASE_TEXTS, type WebLook } from '../webLook';
import { longDate } from '@/lib/data/supabase/events';

// F4.4 parte 2: el mapa de mesas y la pantalla de espera se bajan solo cuando se usan (no en cada visita a la portada).
export const loadPlan = () => import('../PlanMap');
export const PlanMap = lazy(() => loadPlan().then((m) => ({ default: m.PlanMap })));
export const PlanLegend = lazy(() => loadPlan().then((m) => ({ default: m.PlanLegend })));
// Solo con contenido de "Editar la web": se bajan cuando se usan (la portada de siempre no las paga).
export const extras = () => import('../WebExtras');
export const RichLineup = lazy(() => extras().then((m) => ({ default: m.RichLineup })));
export const HeroMedia = lazy(() => extras().then((m) => ({ default: m.HeroMedia })));
export type Tk = ReturnType<typeof useTickets>;
/** La portada de la fecha (Panel → Datos del evento), para el video de portada mientras carga (HeroMedia la sanea). */
export const coverOf = (tk: Tk) => tk.db.settings.cover;
/** Vendida: se agotó en la web o el dueño la marcó como vendida por fuera. */
// Una mesa cuya tanda ya cerró (regalada y todavía sin canjear) también figura vendida: nadie más la puede comprar.
export const isSoldOut = (l: Line) => !!l.t.soldOutside || (!l.b && l.all.length > 0 && l.all.every((b) => available(b) <= 0 || (l.t.kind === 'mesa' && !!b.closesAt && new Date(b.closesAt) <= new Date())));
/** "Viernes 27 de noviembre" (sin la hora: la apertura va aparte). */
export const dateLong = (iso: string) => longDate(iso);
/** La dirección sale de Datos del evento (panel); si todavía no está, se muestra solo el lugar. */
export const placeOf = (address: string | undefined, sep: string) => !address?.trim() || /confirmar/i.test(address) ? '' : `${sep}${address.trim().replace(/\.$/, '')}`;
/** Horario de puertas cargado en "Editar la web" (vacío si quedó el de siempre, "Horario a confirmar"). */
export const customDoors = (w: WebLook) => {
  const d = w.ev.texts.doors.trim();
  return d && d !== BASE_TEXTS.doors && !/confirmar/i.test(d) ? d : '';
};
export const doorsPhrase = (doors: string) => (/^\d/.test(doors) ? `desde las ${doors}` : doors);
