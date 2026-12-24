import { useEffect, useState } from 'react';
import { sandboxEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { isExtra, type CartItem } from '@/lib/domain/extras';
import type { TicketType } from '@/lib/domain/types';

export interface SaleOffer {
  typeId: string;
  batchId: string | null;
  maxUnits: number;
  price: number;
  fee: number;
  reason: string | null;
  /** Personas que todavía entran en la fiesta y en el sector de esta entrada (null: más de 60, o es un adicional). */
  people?: number | null;
  sector?: number | null;
}

/** Cuántas unidades entran por lugar, contando a la gente de lo demás que ya está en la compra. */
export function roomFor(offer: Map<string, SaleOffer> | undefined, t: TicketType, others: CartItem[]): number {
  const o = offer?.get(t.id);
  if (!o || isExtra(t)) return Infinity;
  const size = (x: TicketType) => Math.max(1, x.peoplePerUnit), rest = others.filter((i) => !isExtra(i.t));
  const people = (list: CartItem[]) => list.reduce((a, i) => a + i.q * size(i.t), 0);
  const same = rest.filter((i) => (i.t.sector ?? 'comun') === (t.sector ?? 'comun'));
  return Math.max(0, Math.floor(Math.min((o.people ?? Infinity) - people(rest), (o.sector ?? Infinity) - people(same)) / size(t)));
}

/** Revalida la oferta aunque el navegador conserve el catálogo abierto. */
export function useEventOffer(id: string | undefined, skip: boolean, revision: unknown) {
  const [offer, setOffer] = useState<{ event: string; byType: Map<string, SaleOffer> }>();
  useEffect(() => {
    if (!id || skip || sandboxEventId) return;
    const controller = new AbortController();
    let loading = false;
    const update = async () => {
      if (loading || document.visibilityState === 'hidden') return;
      loading = true;
      try {
        const query = new URLSearchParams({ p_event: id });
        const r = await fetch(`${supabaseUrl}/rest/v1/rpc/event_sale_offer?${query}`, {
          headers: { apikey: supabaseKey }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!r.ok || controller.signal.aborted) return;
        const rows: SaleOffer[] | null = await r.json();
        if (Array.isArray(rows)) setOffer({ event: id, byType: new Map(rows.map((row) => [row.typeId, row])) });
        else setOffer(undefined);
      } catch { /* La reserva vuelve a calcular y validar el pedido. */ }
      finally { loading = false; }
    };
    void update();
    const interval = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [id, skip, revision]);
  return !skip && offer && offer.event === id ? offer.byType : undefined;
}
