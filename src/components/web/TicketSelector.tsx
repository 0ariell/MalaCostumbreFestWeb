import { useEffect, useMemo, useState } from 'react';
import { useDB } from '@/lib/data';
import { activeBatch, available, batchesOf, batchState, typesSorted } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import { captureRefFromUrl, getCart, getRef, setCart, type Cart } from '@/lib/data/cart';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/toast';

/**
 * Lista de precios, no grilla de tarjetas: cada tipo de entrada es una fila con
 * su escalera de tandas (la vendida tachada, la actual marcada, la próxima con su precio).
 */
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
    () => typesSorted(db).map((t) => ({ t, b: activeBatch(db, t.id), all: batchesOf(db, t.id).filter((x) => x.quota > 0), q: cart[t.id] ?? 0 })),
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
        <p className="mb-5 border-l-0 text-sm text-muted">
          Venís de parte de <b className="font-semibold text-ink">{promoterName}</b>. Tu compra le suma a su cuenta.
        </p>
      )}
      <ul className="border-t border-line-strong">
        {lines.map(({ t, b, all, q }) => {
          const left = b ? available(b) : 0;
          return (
            <li key={t.id} className={`grid gap-x-8 gap-y-3 border-b border-line py-5 sm:py-6 transition-colors md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_auto] md:items-center ${q ? 'bg-surface/70' : ''}`}>
              <div className="min-w-0 md:pl-1">
                <h3 className="display text-[clamp(20px,3vw,28px)]">{t.name}</h3>
                <p className="mt-1.5 max-w-[46ch] text-sm text-muted">{t.description}</p>
                {b && (() => {
                  const next = all.find((x) => x.sortOrder > b.sortOrder);
                  return <p className="mt-2 text-xs text-muted md:hidden"><span className="rounded-[3px] bg-chrome px-1.5 py-0.5 font-semibold text-[#120a1f]">{b.name}</span>{next && <> · después <span className="num">{money(next.price)}</span></>}</p>;
                })()}
              </div>

              <ol className="hidden flex-wrap items-center gap-x-1 gap-y-2 text-sm md:flex" aria-label={`Tandas de ${t.name}`}>
                {all.map((x, i) => {
                  const st = batchState(db, x);
                  return (
                    <li key={x.id} className="flex items-center gap-1">
                      {i > 0 && <span className="px-1 text-faint" aria-hidden>→</span>}
                      <span className={st === 'activa' ? 'rounded-[3px] bg-chrome px-1.5 py-0.5 font-semibold text-[#120a1f]' : st === 'agotada' ? 'text-faint line-through decoration-faint' : 'text-muted'}>
                        <span className="sr-only">{st === 'agotada' ? 'Agotada: ' : st === 'activa' ? 'Tanda actual: ' : 'Próxima: '}</span>
                        {x.name} <span className="num">{money(x.price)}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className="flex items-center justify-between gap-6 md:justify-end">
                <div className="text-right">
                  <div className="num text-[28px] leading-none font-bold [font-stretch:115%]">{b ? money(b.price) : 'Agotado'}</div>
                  <div className="mt-1.5 text-xs text-muted">
                    {!b ? 'Sin lugares' : left <= 15 ? <span className="text-[#fcd38a]">Quedan {left} en esta tanda</span> : t.barCredit ? `Incluye ${money(t.barCredit)} en barra` : <span className="hidden md:inline">{b.name}</span>}
                  </div>
                </div>
                {b && (
                  <div className="flex items-center rounded-[var(--radius-ctl)] border border-line-strong">
                    <button className="size-11 cursor-pointer text-xl text-muted hover:text-ink disabled:cursor-default disabled:opacity-30" onClick={() => change(t.id, -1)} disabled={!q} aria-label={`Quitar ${t.name}`}>−</button>
                    <span className="num w-7 text-center text-lg font-semibold" aria-live="polite">{q}</span>
                    <button className="size-11 cursor-pointer text-xl text-muted hover:text-ink disabled:cursor-default disabled:opacity-30" onClick={() => change(t.id, 1)} disabled={q >= Math.min(t.maxPerOrder, left)} aria-label={`Agregar ${t.name}`}>+</button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className={`sticky bottom-[calc(12px+env(safe-area-inset-bottom,0px))] z-20 mt-6 transition-opacity ${count ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!count}>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-box)] border border-line-strong bg-surface-2 py-3 pr-3 pl-5 shadow-[var(--shadow-float)]">
          <p>
            <b className="num">{count} {count === 1 ? 'entrada' : 'entradas'}</b>
            <span className="num ml-2 text-muted">{money(total)}</span>
          </p>
          <Button variant="primary" onClick={() => (location.href = '/checkout')} tabIndex={count ? 0 : -1}>Continuar con la compra</Button>
        </div>
      </div>
      <Toaster />
    </div>
  );
}
