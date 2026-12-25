import { activeEventId } from '@/config/supabase';
import { publicEvents } from './publicEvents';

/** La fiesta para la que se registra alguien: la que venía mirando o la próxima a la venta. Sin ninguna, hoy. */
export async function partyDate(): Promise<Date> {
  const list = await publicEvents();
  const party = list?.find((e) => e.id === activeEventId) ?? list?.[0];
  return party ? new Date(party.startsAt) : new Date();
}
