import { usePromoterPublic } from './usePromoterPublic';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { activeBatch, batchesOf, purchaseLimit, sellableTypes, unitFee, unitPrice } from '@/lib/domain/batches';
import { choiceCost, choiceLimit, usedUp } from '@/lib/domain/extras';
import type { Batch, TicketType } from '@/lib/domain/types';
import { captureRefFromUrl, clearCart, emptyCart, forgetPendingOrder, getCart, getRef, pendingOrderId, setCart, subscribeCart } from '@/lib/data/cart';
import { roomFor, useEventOffer } from '@/lib/data/supabase/eventOffer';
import { remoteStore } from '@/lib/data/supabase/store';

export type Line = { t: TicketType; b: Batch | undefined; all: Batch[]; q: number };

/**
 * Lo que necesita cualquier vidriera de entradas (la historia de la portada y la lista completa):
 * qué se vende, qué tanda está activa, el carrito compartido y cómo cambiarlo.
 */
export function useTickets(preview = false) {
  const db = useDB();
  const owner = useSession().roles.includes('owner') && !preview;
  const load = useSyncExternalStore(remoteStore.subscribe, remoteStore.status, remoteStore.status);
  const realCart = useSyncExternalStore(subscribeCart, getCart, emptyCart);
  const [previewCart, setPreviewCart] = useState(emptyCart);
  const cart = preview ? previewCart : realCart;
  const saveCart = preview ? setPreviewCart : setCart;
  const [ref, setRefState] = useState<string | null>(null);
  useEffect(() => { if (!preview) { captureRefFromUrl(); setRefState(getRef()); } }, [preview]);
  // Pagó en Mercado Pago y no volvió al sitio: si esa compra ya está pagada, el carrito se vacía solo.
  useEffect(() => {
    if (preview) return;
    const id = pendingOrderId();
    if (!id) return;
    let live = true;
    void api.orderStatus(id).then((r) => {
      if (!live || !r.ok || r.value.status === 'pendiente') return;
      if (r.value.status === 'pagada') clearCart(); else forgetPendingOrder();
    });
    return () => { live = false; };
  }, [preview]);

  const { name: promoterName } = usePromoterPublic(ref);
  const offer = useEventOffer(db.event.id, owner || preview || !load.ready, db.batches);
  const lines = useMemo<Line[]>(
    () => sellableTypes(db).map((t) => {
      const all = batchesOf(db, t.id).filter((x) => x.quota > 0);
      const current = offer?.get(t.id);
      const local = current ? all.find((b) => b.id === current.batchId) : activeBatch(db, t.id);
      const b = local && current ? { ...local, price: current.price, serviceFee: current.fee } : local;
      return { t, b, all, q: cart[t.id] ?? 0 };
    }),
    [db, cart, offer],
  );
  // Una entrada que se agotó mientras estaba en el carrito ya no cuenta (ni figura como "gratis"): se puede sacar y no suma.
  const count = lines.reduce((a, l) => a + (l.b ? l.q : 0), 0);
  // El total ya cuenta lo mínimo de los adicionales obligatorios que se pagan aparte: nadie se entera recién al final.
  const costs = lines.map((l) => (l.b && l.q > 0 ? choiceCost(db, l.t) : { min: 0, varies: false }));
  const total = lines.reduce((a, l, i) => a + (l.b ? (unitPrice(l.b) + unitFee(l.b) + costs[i]!.min) * l.q : 0), 0);
  const from = costs.some((c) => c.varies);
  // Venta cerrada (pausada) o terminada: se ve todo, pero no se puede agregar.
  const closed = !owner && (db.event.status === 'pausada' || db.event.status === 'finalizado');
  const opensAt = db.settings.saleOpensAt ? new Date(db.settings.saleOpensAt) : null;

  // El tope cuenta lo demás que ya eligió: el stock de un vaso y los lugares de la fiesta son uno solo para toda la compra.
  const taken = lines.filter((l) => l.b && l.q > 0);
  const maxFor = (l: Line) => {
    if (!l.b) return 0;
    const others = taken.filter((x) => x.t.id !== l.t.id);
    return Math.min(offer?.get(l.t.id)?.maxUnits ?? purchaseLimit(l.t, l.b, owner), choiceLimit(db, l.t, others), roomFor(offer, l.t, others));
  };
  const full = usedUp(db, taken);
  function change(typeId: string, delta: number) {
    const l = lines.find((x) => x.t.id === typeId);
    if (!l || closed) return;
    if (!l.b) { if ((cart[typeId] ?? 0) > 0) saveCart({ ...cart, [typeId]: 0 }); return; }   // se agotó: tocar la saca del carrito
    saveCart({ ...cart, [typeId]: Math.max(0, Math.min(maxFor(l), (cart[typeId] ?? 0) + delta)) });
  }

  return { db, load, lines, count, total, from, full, closed, opensAt, ref, promoterName, change, maxFor, owner };
}
