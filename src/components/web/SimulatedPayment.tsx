import { useEffect, useState } from 'react';
import { sandboxEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { sandbox } from '@/lib/data/supabase/sandbox';
import { money } from '@/lib/domain/money';
import { Flyer, Pill, PillLink, WebPage } from './ui';
import { LoadingState } from '@/components/ui/LoadingState';

interface OrderView { total: number; code: string; status: string; items: { name: string; qty: number }[] }
const back = (id: string, estado: 'aprobado' | 'rechazado' | 'pendiente') => `/checkout?orden=${encodeURIComponent(id)}&estado=${estado}`;

/** Reemplaza a Mercado Pago en la fiesta de prueba: aprobar o rechazar con un toque, por el mismo camino que el aviso real. */
export default function SimulatedPayment() {
  const [orderId] = useState(() => (typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('orden') ?? ''));
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'ok' | 'no' | null>(null);

  useEffect(() => {
    if (!sandboxEventId) { setError('Esta página solo funciona en la fiesta de prueba.'); return; }
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) { setError('Falta la compra a pagar.'); return; }
    (async () => {
      const token = await auth.accessToken();
      if (!token) { setError('Tu sesión venció. Volvé a ingresar.'); return; }
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${orderId}&select=total,short_code,status,order_items(quantity,ticket_types(name))`, { headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` } });
        const row = res.ok ? (await res.json())[0] : null;
        if (!row) { setError('No encontramos esa compra.'); return; }
        setOrder({ total: Number(row.total) || 0, code: row.short_code, status: row.status, items: (row.order_items ?? []).map((i: any) => ({ name: i.ticket_types?.name ?? 'Entrada', qty: i.quantity })) });
      } catch { setError('No hay conexión. Probá de nuevo.'); }
    })();
  }, [orderId]);

  async function pay(approved: boolean) {
    setBusy(approved ? 'ok' : 'no'); setError('');
    const r = await sandbox.simulatePayment(orderId, approved);
    if (!r.ok) { setBusy(null); setError(r.error); return; }
    location.assign(back(orderId, approved ? 'aprobado' : 'rechazado'));
  }

  return (
    <WebPage className="pb-16">
      <p className="text-sm font-bold tracking-[.12em] text-warn-ink uppercase">Mercado Pago simulado</p>
      <Flyer size="md" className="mt-2">Pagá de mentira</Flyer>
      <p className="mt-3 text-muted">Estás en la fiesta de prueba: acá nadie paga de verdad. Elegí qué querés que conteste Mercado Pago.</p>
      {!order && !error && <LoadingState label="Buscando la compra de prueba…" />}
      {order && (
        <div className="mt-6 web-card p-5">
          <p className="text-sm text-muted">Compra <span className="num">#{order.code}</span></p>
          <ul className="mt-2 grid gap-1">
            {order.items.map((i, n) => <li key={n} className="flex justify-between gap-3"><span>{i.name}</span><span className="num text-muted">× {i.qty}</span></li>)}
          </ul>
          <p className="mt-3 flex justify-between border-t border-line pt-3 text-lg font-bold"><span>Total</span><span className="num">{money(order.total)}</span></p>
        </div>
      )}
      {order && order.status !== 'pendiente' ? (
        <div className="mt-6 flex flex-col gap-3">
          <p>Esta compra ya no está esperando pago.</p>
          <PillLink href={back(orderId, 'aprobado')} tone="outline">Ver cómo quedó</PillLink>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          <Pill disabled={!order} loading={busy === 'ok'} onClick={() => pay(true)}>Aprobar pago</Pill>
          <Pill tone="outline" disabled={!order || !!busy} loading={busy === 'no'} onClick={() => pay(false)}>Rechazar pago</Pill>
          <a href={orderId ? back(orderId, 'pendiente') : '/'} className="self-center py-3 text-sm text-muted underline underline-offset-4 hover:text-ink">Volver sin pagar</a>
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-bad-ink">{error}</p>}
    </WebPage>
  );
}
