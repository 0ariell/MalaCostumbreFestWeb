import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useDB } from '@/lib/data';
import { activeBatch, available, batchesOf, typesSorted } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import { captureRefFromUrl, getCart, getRef, setCart, type Cart } from '@/lib/data/cart';
import { Button, LinkButton } from '@/components/ui/Button';
import { remoteStore } from '@/lib/data/supabase/store';
import { EVENT_CONTENT } from '@/config/event';
import { Badge } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';

/**
 * Selector de entradas (docs/09-diseno-v4.md §9.5):
 * una tarjeta por entrada con "Agregar" (que se vuelve − n +) y una barra de compra fija abajo.
 */
function TicketSelector() {
  const db = useDB();
  const load = useSyncExternalStore(remoteStore.subscribe, remoteStore.status, remoteStore.status);
  const [cart, setCartState] = useState<Cart>({});
  const [ref, setRefState] = useState<string | null>(null);

  useEffect(() => {
    // La barra de compra ocupa el borde inferior: los avisos flotantes se corre arriba.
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

  // Todavía cargando: un esqueleto con la forma final (evita el salto "vacío → tarjetas").
  if (!load.ready && !load.error) return <TicketSkeleton />;
  // Error de carga: decirlo y ofrecer reintentar (nunca mostrar "la venta abre pronto" por un error).
  if (!load.ready)
    return (
      <div role="alert" className="card p-6 text-center">
        <p className="font-semibold">No pudimos cargar las entradas.</p>
        <p className="mt-1 text-sm text-muted">{load.error}</p>
        <button type="button" onClick={() => void remoteStore.refresh(true)} className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-ctl)] border border-line-strong px-5 font-semibold hover:bg-surface-2">Reintentar</button>
      </div>
    );
  // Venta sin abrir (evento en borrador o sin entradas cargadas): estado vacío que explica y da un camino.
  if (lines.length === 0) return <PreSale fromPromoter={!!ref} />;

  return (
    <div>
      {db.event.status === 'borrador' && (
        <p className="mb-5 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-4 py-3 text-[15px]">
          <b>Vista previa del equipo.</b> La venta no está publicada: el público todavía ve “La venta abre pronto”.
        </p>
      )}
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
                  <div className="flex h-11 items-center rounded-[var(--radius-ctl)] bg-chrome text-on-chrome">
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

      {/* Barra de compra: en el celular, con entradas elegidas queda fija abajo en toda la página
          (aunque bajes al line-up o al FAQ); sin entradas, acompaña a la sección. */}
      {count > 0 && <div className="h-24 sm:hidden" aria-hidden />}
      <div className={`${count > 0 ? 'fixed inset-x-0 bottom-0 sm:sticky sm:inset-x-auto' : 'sticky bottom-0 -mx-4'} z-20 mt-6 border-t border-line-strong bg-bg/95 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:mx-0 sm:rounded-[var(--radius-box)] sm:border sm:bg-surface-2/95 sm:px-5`}>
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

function TicketSkeleton() {
  return (
    <ul className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Cargando entradas">
      {[0, 1].map((i) => (
        <li key={i} className="card flex h-[214px] animate-pulse flex-col gap-3 p-5">
          <span className="h-6 w-2/5 rounded bg-surface-3" />
          <span className="h-4 w-4/5 rounded bg-surface-2" />
          <span className="mt-auto h-8 w-1/3 rounded bg-surface-3" />
        </li>
      ))}
    </ul>
  );
}

/**
 * Estado vacío de la venta (NN/g, empty states): dice qué pasa, por qué, y da un paso concreto.
 * Crear la cuenta ahora deja los datos cargados: el día de apertura la compra es más corta.
 */
function PreSale({ fromPromoter }: { fromPromoter: boolean }) {
  return (
    <div className="card grid gap-6 p-6 sm:p-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
      <div>
        <Badge tone="vio">Próximamente</Badge>
        <h3 className="mt-3 text-[26px] leading-tight font-bold [font-stretch:112%] sm:text-[30px]">La venta abre pronto</h3>
        <p className="mt-2 max-w-[52ch] text-[16px] text-muted">
          Todavía no salieron las entradas. La primera tanda es la más barata y suele volar: dejá tu cuenta lista y el día que abra comprás en segundos.
        </p>
        {fromPromoter && <p className="mt-3 text-[15px] text-ink">Guardamos de parte de quién venís: tu compra le va a quedar a tu pública.</p>}
      </div>
      <div className="flex flex-col gap-3">
        <LinkButton href="/registro?next=/%23entradas" variant="primary" size="lg" className="w-full">Crear mi cuenta</LinkButton>
        <LinkButton href={`https://instagram.com/${EVENT_CONTENT.instagram}`} target="_blank" rel="noopener" className="w-full">Avisos en @{EVENT_CONTENT.instagram}</LinkButton>
        <p className="text-center text-[13px] text-muted">Crear la cuenta es gratis y no te compromete a comprar.</p>
      </div>
    </div>
  );
}

export default withBoundary(TicketSelector, 'web:entradas');
