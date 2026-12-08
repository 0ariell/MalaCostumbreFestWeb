/** Web con varias fechas: la lista de fechas a la venta y el selector de noche (portada y Mis entradas). */
import { useEffect, useState } from 'react';
import { activeEventId, eventEnded, pendingWebSlug } from '@/config/supabase';
import { eventLink, publicEvents, type PublicEvent } from '@/lib/data/supabase/publicEvents';
import { FECHA_PATH } from '@/lib/domain/boot';
import { shortDate } from '@/lib/data/supabase/events';

/** Fecha de la fiesta que se está mirando, como en el flyer: "Vie 27.11". */
export const flyerDate = (iso: string) => shortDate(iso).replace('/', '.');

/**
 * Las fechas a la venta. Si llegaron por un link corto que todavía no se conocía (/fecha/27-11), o la fecha que
 * se estaba mirando ya terminó, se pasa a la que corresponde (una sola recarga).
 */
export function usePublicEvents(current: { id: string; date: string }, ready: boolean): PublicEvent[] {
  const [list, setList] = useState<PublicEvent[]>([]);
  useEffect(() => {
    let live = true;
    void publicEvents().then((l) => {
      if (!live || !l) return;
      setList(l);
      // La portada (también en un link de fecha) se acomoda sola con public_home.
      if (location.pathname === '/' || location.pathname === '/index.html' || FECHA_PATH.test(location.pathname)) return;
      const go = (id: string) => location.replace(`${location.pathname}?fecha=${id}${location.hash}`);
      if (pendingWebSlug) { const hit = l.find((e) => e.slug === pendingWebSlug); if (hit && hit.id !== activeEventId) return go(hit.id); }
      if (ready && current.date && eventEnded(current.date) && l[0] && l[0].id !== current.id) return go(l[0].id);
      // Fecha oculta en la web (sin un link que la pida a propósito): se pasa a la primera visible.
      const asked = new URLSearchParams(location.search).has('fecha');
      if (ready && current.id && !asked && l[0] && !l.some((e) => e.id === current.id)) go(l[0].id);
    });
    return () => { live = false; };
  }, [ready, current.id, current.date]);
  return list;
}

/**
 * Selector de noche: una píldora por fecha a la venta. Es un link (se puede abrir en otra pestaña o compartir):
 * toda la web pasa a esa fecha, con sus entradas, su lugar y su cuenta regresiva.
 */
export function NightPicker({ list, className = '', path = '/' }: { list: PublicEvent[]; className?: string; path?: string }) {
  if (list.length < 2) return null;
  return (
    <nav aria-label="Elegí la noche" className={`night-picker ${className}`}>
      {list.map((e) => {
        const on = e.id === activeEventId;
        return (
          <a key={e.id} href={path === '/' && list.filter((x) => x.slug === e.slug).length === 1 ? eventLink(e) : `${path}?fecha=${e.id}`} aria-current={on ? 'true' : undefined} className="night-pill">
            <span className="night-pill-date">{flyerDate(e.startsAt)}</span>
            <span className="night-pill-venue">{e.venue}</span>
          </a>
        );
      })}
    </nav>
  );
}

