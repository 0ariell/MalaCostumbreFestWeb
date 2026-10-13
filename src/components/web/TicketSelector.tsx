import { useEffect, useMemo, useState } from 'react';
import { useDB } from '@/lib/data';
import { activeBatch, available, batchesOf, batchState, typesSorted } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import { captureRefFromUrl, getCart, getRef, setCart, type Cart } from '@/lib/data/cart';
import { Badge } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/toast';

export default function TicketSelector() {
  const db = useDB();
  const [cart, setCartState] = useState<Cart>({});
  const [ref, setRefState] = useState<string | null>(null);

  useEffect(() => {
    captureRefFromUrl();
    setRefState(getRef());
    setCartState(getCart());
  }, []);

  const promoter = ref ? db.promoters.find((p) => p.slug === ref) : undefined;
  const promoterName = promoter && db.profiles.find((p) => p.id === promoter.userId)?.name;

  const lines = useMemo(
    () =>
      typesSorted(db).map((t) => {
        const b = activeBatch(db, t.id);
        return { t, b, all: batchesOf(db, t.id), q: cart[t.id] ?? 0 };
      }),
    [db, cart],
  );
  const count = lines.reduce((a, l) => a + l.q, 0);
  const total = lines.reduce((a, l) => a + (l.b ? (l.b.price + l.b.serviceFee) * l.q : 0), 0);

  function change(typeId: string, delta: number) {
    const l = lines.find((x) => x.t.id === typeId)!;
    if (!l.b) return;
    const max = Math.min(l.t.maxPerOrder, available(l.b));
    const next = { ...cart, [typeId]: Math.max(0, Math.min(max, (cart[typeId] ?? 0) + delta)) };
    setCartState(next);
    setCart(next);
  }

  return (
    <div>
      {promoterName && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Badge tone="vio" dot>Link de pública</Badge> Venís de parte de <b className="text-ink">{promoterName}</b>
        </p>
      )}
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))]">
        {lines.map(({ t, b, all, q }) => {
          const left = b ? available(b) : 0;
          return (
            <article key={t.id} className={`card flex flex-col gap-3 p-5 ${q ? 'border-violet shadow-[0_0_0_1px_var(--color-violet),var(--shadow-glow)]' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-semibold">{t.name}</h3>
                {!b ? <Badge tone="bad">Agotado</Badge> : left <= 15 ? <Badge tone="warn">Últimas {left}</Badge> : <Badge tone="vio">{b.name}</Badge>}
              </div>
              <p className="text-sm text-muted">{t.description}</p>
              <div className="flex flex-wrap gap-1.5">
                {all.filter((x) => x.quota > 0).map((x) => {
                  const st = batchState(db, x);
                  return (
                    <span key={x.id} className={`rounded-md border px-2 py-0.5 text-[11px] ${st === 'activa' ? 'border-violet bg-violet/15 text-ink' : 'border-line text-faint'} ${st === 'agotada' ? 'line-through' : ''}`}>
                      {x.name} · {money(x.price)}
                    </span>
                  );
                })}
              </div>
              <div className="mt-auto flex items-end justify-between gap-3">
                <div>
                  <div className="num text-[28px] leading-none font-semibold">{b ? money(b.price) : '—'}</div>
                  <div className="mt-1 text-xs text-faint">{t.barCredit ? `Incluye ${money(t.barCredit)} en barra` : ' '}</div>
                </div>
                {b && (
                  <div className="inline-flex items-center rounded-full border border-line-strong">
                    <button className="size-10 cursor-pointer text-lg disabled:opacity-40" onClick={() => change(t.id, -1)} disabled={!q} aria-label={`Quitar ${t.name}`}>−</button>
                    <b className="num min-w-7 text-center" aria-live="polite">{q}</b>
                    <button className="size-10 cursor-pointer text-lg disabled:opacity-40" onClick={() => change(t.id, 1)} disabled={q >= Math.min(t.maxPerOrder, left)} aria-label={`Agregar ${t.name}`}>+</button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {count > 0 && (
        <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom,0px))] z-20 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-surface-2/95 py-3 pr-3 pl-5 backdrop-blur-md">
          <div>
            <b className="num">{count} {count === 1 ? 'entrada' : 'entradas'}</b> <span className="text-muted">· {money(total)}</span>
            {promoterName && <div className="text-xs text-faint">Se atribuye a {promoterName}</div>}
          </div>
          <Button variant="primary" onClick={() => (location.href = '/checkout')}>Continuar</Button>
        </div>
      )}
      <Toaster />
    </div>
  );
}
