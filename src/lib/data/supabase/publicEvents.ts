/**
 * Web pública con varias fechas: las fiestas a la venta (o agotadas o con la venta pausada) que todavía no terminaron.
 * Sin cifras de venta: solo lo que ya es público (nombre, día, lugar, portada). Se guarda en el celular para
 * decidir al instante qué fecha mostrar en la próxima visita (ver config/supabase.ts).
 */
import { PUBLIC_EVENTS_KEY, activeEventId, eventEnded, slugOf, supabaseKey, supabaseUrl, type PublicEventLite } from '@/config/supabase';

import type { HomeEvent } from '@/lib/domain/publicHome';

export interface PublicEvent extends PublicEventLite { name: string; venue: string; status: string; cover: string | null }

let homeEvents: PublicEvent[] | undefined;
export function setHomeEvents(events: HomeEvent[]) {
  homeEvents = events.map(({ id, name, venue, status, slug, name_slug, starts_at, cover }) => ({
    id, name, venue, status, slug, nameSlug: name_slug, startsAt: starts_at, cover: cover ?? null,
  }));
  try { localStorage.setItem(PUBLIC_EVENTS_KEY, JSON.stringify(homeEvents.map(({ id, slug, startsAt, nameSlug }) => ({ id, slug, startsAt, nameSlug })))); } catch { /* sin almacenamiento */ }
}

let inflight: Promise<PublicEvent[] | null> | null = null;

export function publicEvents(): Promise<PublicEvent[] | null> {
  if (homeEvents) return Promise.resolve(homeEvents);
  inflight ??= (async () => {
    try {
      const since = new Date(Date.now() - 18 * 3600e3).toISOString();
      const q = new URLSearchParams({
        select: 'id,name,starts_at,venue,status,cover:settings->>cover',
        is_sandbox: 'eq.false', status: 'in.(en_venta,agotado,pausada)', starts_at: `gt.${since}`, order: 'starts_at.asc',
        // Las que los dueños ocultaron de la web (¿Qué fecha? → En la web) no se listan.
        or: '(settings->>web_hidden.is.null,settings->>web_hidden.eq.false)',
        apikey: supabaseKey,
      });
      const res = await fetch(`${supabaseUrl}/rest/v1/events?${q}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const rows = (await res.json()) as { id: string; name: string; starts_at: string; venue: string; status: string; cover: string | null }[];
      const list: PublicEvent[] = rows.filter((r) => !eventEnded(r.starts_at)).map((r) => ({
        id: r.id, name: r.name, startsAt: r.starts_at, venue: r.venue ?? '', status: r.status, cover: r.cover ?? null, slug: slugOf(r.starts_at),
      }));
      try { localStorage.setItem(PUBLIC_EVENTS_KEY, JSON.stringify(list.map(({ id, slug, startsAt }) => ({ id, slug, startsAt })))); } catch { /* sin almacenamiento */ }
      return list;
    } catch { return null; }
  })().then((l) => { if (!l) inflight = null; return l; });
  return inflight;
}

/** La fiesta para la que se registra alguien: la que venía mirando o la próxima a la venta. Sin ninguna, hoy. */
export async function partyDate(): Promise<Date> {
  const list = await publicEvents();
  const party = list?.find((e) => e.id === activeEventId) ?? list?.[0];
  return party ? new Date(party.startsAt) : new Date();
}

/** Link corto para publicitar una fecha: /fecha/27-11 (el Worker lo sirve sin redirigir, F6.1). */
export const eventLink = (e: Pick<PublicEventLite, 'slug'>) => `/fecha/${e.slug}`;
/** Link por nombre: /e/mala-costumbre-en-sucht (sirve si no hay otra fecha a la venta con el mismo nombre). */
export const nameLink = (e: Pick<PublicEventLite, 'nameSlug'>) => (e.nameSlug ? `/e/${e.nameSlug}` : null);
