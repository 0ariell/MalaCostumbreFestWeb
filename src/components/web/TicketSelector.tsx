import { useEffect, useMemo, useState } from 'react';
import { useDB } from '@/lib/data';
import { activeBatch, available, batchesOf, typesSorted } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import { captureRefFromUrl, getCart, getRef, setCart, type Cart } from '@/lib/data/cart';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Toaster } from '@/components/ui/toast';

/**
 * Selector de entradas (docs/09-diseno-v4.md §9.5):
 * una tarjeta por entrada con "Agregar" (que se vuelve − n +) y una barra de compra fija abajo.
 */
export default function TicketSelector() {
  const db = useDB();
  const [cart, setCartState] = useState<Cart>({});
  const [ref, setRefState] = useState<string | null>(null);

  useEffect(() => {
    // La barra de compra ocupa el borde inferior: lo flotante (demo, avisos) se corre arriba.
    document.documentElement.classList.add('has-bottom-nav');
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
        <p className="mb-5 rounded-[var(--radius-ctl)] bg-violet/14 px-4 py-3 text-[15px] text-ink">
          Venís de parte de <b>{promoterName}</b>.
        </p>
      )}
      <ul className="grid gap-4 md:grid-cols-2">
        {lines.map(({ t, b, all, q }) => {
          const left = b ? available(b) : 0;
          const next = b ? all.find((x) => x.sortOrder > b.sortOrder) : undefined;
          const max = b ? Math.min(t.maxPerOrder, left) : 0;
          return (
            <li key={t.id} className={`card flex flex-col p-5 transition-colors ${q ? 'border-chrome/70 bg-surface-2' : ''} ${!b ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="display text-[22px] sm:text-[26px]">{t.name}</h3>
                {!b ? <Badge tone="bad">Agotado</Badge> : left <= 15 ? <Badge tone="warn">Últimas {left}</Badge> : <Badge tone="vio">{b.name}</Badge>}
              </div>
              <p className="mt-2 text-[15px] text-muted">{t.description}</p>
              {t.barCredit > 0 && (
                <p className="mt-3 inline-flex items-center gap-2 self-start rounded-full bg-chrome/10 px-3 py-1 text-sm font-medium text-chrome">
                  Incluye {money(t.barCredit)} para la barra
                </p>
              )}
              <div className="mt-auto flex items-end justify-between gap-4 pt-5">
                <div>
                  <p className="num text-[30px] leading-none font-bold [font-stretch:112%]">{b ? money(b.price) : '—'}</p>
                  <p className="mt-1.5 text-[13px] text-muted">
                    {b ? <>{b.name}{next ? <> · después <span className="num">{money(next.price)}</span></> : ' · última tanda'}</> : 'Sin lugares'}
                  </p>
                </div>
                {b && (q === 0 ? (
                  <Button variant="secondary" onClick={() => change(t.id, 1)} aria-label={`Agregar ${t.name}`}>Agregar</Button>
                ) : (
                  <div className="flex h-11 items-center rounded-[var(--radius-ctl)] bg-chrome text-[#120a1f]">
                    <button className="grid size-11 cursor-pointer place-items-center text-xl font-semibold" onClick={() => change(t.id, -1)} aria-label={`Quitar ${t.name}`}>−</button>
                    <span className="num w-6 text-center text-lg font-bold" aria-live="polite">{q}</span>
                    <button className="grid size-11 cursor-pointer place-items-center text-xl font-semibold disabled:opacity-30" onClick={() => change(t.id, 1)} disabled={q >= max} aria-label={`Agregar otra ${t.name}`}>+</button>
                  </div>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Barra de compra: fija abajo mientras se eligen entradas */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-line-strong bg-bg/95 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:mx-0 sm:rounded-[var(--radius-box)] sm:border sm:bg-surface-2/95 sm:px-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="min-w-0">
            {count ? (
              <>
                <p className="num text-xl leading-tight font-bold">{money(total)}</p>
                <p className="text-[13px] text-muted">{count} {count === 1 ? 'entrada' : 'entradas'}{promoterName ? ` · de parte de ${promoterName.split(' ')[0]}` : ''}</p>
              </>
            ) : (
              <p className="text-[15px] text-muted">Elegí tus entradas</p>
            )}
          </div>
          <Button variant="primary" size="lg" disabled={!count} onClick={() => (location.href = '/checkout')}>
            Continuar <Icon name="chevron" size={18} />
          </Button>
        </div>
      </div>
      <Toaster />
    </div>
  );
}
