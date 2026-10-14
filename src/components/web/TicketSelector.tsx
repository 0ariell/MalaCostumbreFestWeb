import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useDB } from '@/lib/data';
import { activeBatch, available, batchesOf, sellableTypes, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import type { Batch, TicketType } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { captureRefFromUrl, getCart, getRef, setCart, type Cart } from '@/lib/data/cart';
import { Button, LinkButton } from '@/components/ui/Button';
import { remoteStore } from '@/lib/data/supabase/store';
import { EVENT_CONTENT } from '@/config/event';
import { Badge } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';

/**
 * Selector de entradas (docs/09-diseno-v4.md §9.5 · plan 14):
 * sala común (QR gratis → con consumición → entrada) y VIP (vouchers y mesas con nombre).
 * Cada tarjeta tiene "Agregar" (que se vuelve − n +) y hay una barra de compra fija abajo.
 */
type Line = { t: TicketType; b: Batch | undefined; all: Batch[]; q: number };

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

  const lines = useMemo<Line[]>(
    () => sellableTypes(db).map((t) => ({ t, b: activeBatch(db, t.id), all: batchesOf(db, t.id).filter((x) => x.quota > 0), q: cart[t.id] ?? 0 })),
    [db, cart],
  );
  const count = lines.reduce((a, l) => a + l.q, 0);
  const total = lines.reduce((a, l) => a + (l.b ? (unitPrice(l.b) + unitFee(l.b)) * l.q : 0), 0);
  // Venta cerrada (pausada) o programada: se ve todo, pero no se puede agregar.
  const closed = db.event.status === 'pausada' || db.event.status === 'finalizado';
  const opensAt = db.settings.saleOpensAt ? new Date(db.settings.saleOpensAt) : null;

  function change(typeId: string, delta: number) {
    const l = lines.find((x) => x.t.id === typeId)!;
    if (!l.b || closed) return;
    const max = Math.min(l.b.free ? l.b.maxPerDni ?? 1 : l.t.maxPerOrder, available(l.b));
    const next = { ...cart, [typeId]: Math.max(0, Math.min(max, (cart[typeId] ?? 0) + delta)) };
    setCartState(next);
    setCart(next);
  }

  // Todavía cargando: un esqueleto con la forma final (evita el salto "vacío → tarjetas").
  if (!load.ready && !load.error) return <TicketSkeleton />;
  // Error de carga: decirlo y ofrecer reintentar (nunca mostrar "la venta abre pronto" por un error).
  if (!load.ready) return <ErrorState title="No pudimos cargar las entradas." message={load.error ?? undefined} retry={() => void remoteStore.refresh(true)} />;
  // Venta sin abrir (evento en borrador o sin entradas cargadas): estado vacío que explica y da un camino.
  if (lines.length === 0) return <PreSale fromPromoter={!!ref} opensAt={opensAt} />;

  const common = lines.filter((l) => l.t.sector !== 'vip');
  const vip = lines.filter((l) => l.t.sector === 'vip' && l.t.kind !== 'mesa');
  const tables = lines.filter((l) => l.t.kind === 'mesa');

  return (
    <div>
      {db.event.status === 'borrador' && (
        <p className="mb-5 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-4 py-3 text-[15px]">
          <b>Vista previa del equipo.</b> La venta no está publicada: el público todavía ve “La venta abre pronto”.
        </p>
      )}
      {closed && (
        <p role="status" className="mb-5 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-4 py-3 text-[15px]">
          <b>La venta está cerrada por ahora.</b> {opensAt ? `Abre el ${opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Seguinos en Instagram para enterarte cuando vuelve.'}
        </p>
      )}
      {promoterName && (
        <p className="mb-5 rounded-[var(--radius-ctl)] bg-violet/14 px-4 py-3 text-[15px] text-ink">
          Te atiende <b>{promoterName}</b>.
        </p>
      )}
      <ul className="grid gap-4 md:grid-cols-2">
        {common.map((l) => <TypeCard key={l.t.id} line={l} closed={closed} onChange={change} />)}
      </ul>

      {(vip.length > 0 || tables.length > 0) && (
        <div className="mt-10">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="display text-[26px] sm:text-[32px]">VIP</h3>
            <span className="text-[13px] text-muted">Mesas y vouchers con acceso al VIP y consumo incluido</span>
          </div>
          {vip.length > 0 && <ul className="mt-4 grid gap-4 md:grid-cols-2">{vip.map((l) => <TypeCard key={l.t.id} line={l} closed={closed} onChange={change} />)}</ul>}
          {tables.length > 0 && (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tables.map((l) => <TableCard key={l.t.id} line={l} closed={closed} onChange={change} />)}
            </ul>
          )}
        </div>
      )}

      {/* Barra de compra: en el celular, con entradas elegidas queda fija abajo en toda la página
          (aunque bajes al line-up o al FAQ); sin entradas, acompaña a la sección. */}
      {count > 0 && <div className="h-24 sm:hidden" aria-hidden />}
      <div className={`${count > 0 ? 'fixed inset-x-0 bottom-0 sm:sticky sm:inset-x-auto' : 'sticky bottom-0 -mx-4'} z-20 mt-6 border-t border-line-strong bg-bg/95 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:mx-0 sm:rounded-[var(--radius-box)] sm:border sm:bg-surface-2/95 sm:px-5`}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="min-w-0">
            {count ? (
              <>
                <p className="num text-xl leading-tight font-bold">{total ? money(total) : 'Gratis'}</p>
                <p className="text-[13px] text-muted">{count} {count === 1 ? 'producto' : 'productos'}{promoterName ? ` · de parte de ${promoterName.split(' ')[0]}` : ''}</p>
              </>
            ) : (
              <p className="text-[15px] text-muted">{closed ? 'Venta cerrada' : 'Elegí tus entradas'}</p>
            )}
          </div>
          <Button variant="primary" size="lg" disabled={!count || closed} onClick={() => (location.href = '/checkout')}>
            Continuar <Icon name="chevron" size={18} />
          </Button>
        </div>
      </div>
      <Toaster />
    </div>
  );
}

function Stepper({ line, max, onChange }: { line: Line; max: number; onChange: (id: string, d: number) => void }) {
  const { t, q } = line;
  return q === 0 ? (
    <Button variant="secondary" onClick={() => onChange(t.id, 1)} aria-label={`Agregar ${t.name}`}>Agregar</Button>
  ) : (
    <div className="flex h-11 items-center rounded-[var(--radius-ctl)] bg-chrome text-on-chrome">
      <button className="grid size-11 cursor-pointer place-items-center text-xl font-semibold" onClick={() => onChange(t.id, -1)} aria-label={`Quitar ${t.name}`}>−</button>
      <span className="num w-6 text-center text-lg font-bold" aria-live="polite">{q}</span>
      <button className="grid size-11 cursor-pointer place-items-center text-xl font-semibold disabled:opacity-30" onClick={() => onChange(t.id, 1)} disabled={q >= max} aria-label={`Agregar otra ${t.name}`}>+</button>
    </div>
  );
}

/** Entrada o voucher: muestra la tanda actual (gratis, con consumición…) y qué viene después. */
function TypeCard({ line, closed, onChange }: { line: Line; closed: boolean; onChange: (id: string, d: number) => void }) {
  const { t, b, all, q } = line;
  const left = b ? available(b) : 0;
  const next = b ? all.find((x) => x.sortOrder > b.sortOrder) : undefined;
  const max = b ? Math.min(b.free ? b.maxPerDni ?? 1 : t.maxPerOrder, left) : 0;
  const credit = unitCredit(t, b);
  const nextCredit = next ? unitCredit(t, next) : 0;
  return (
    <li className={`card flex flex-col p-5 transition-colors ${q ? 'border-chrome/70 bg-surface-2' : ''} ${!b ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="display text-[22px] sm:text-[26px]">{b?.free ? 'QR gratis' : t.name}</h3>
        {!b ? <Badge tone="bad">Agotado</Badge> : left <= 15 ? <Badge tone="warn">Quedan {left}</Badge> : <Badge tone="vio">{b.name}</Badge>}
      </div>
      <p className="mt-2 text-[15px] text-muted">
        {b?.free
          ? `Entrada gratis${b.entryUntil ? `, válida para entrar hasta las ${b.entryUntil}` : ''}. Una por persona, a tu nombre.`
          : t.description}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {credit > 0 && <span className="inline-flex items-center rounded-full bg-chrome/10 px-3 py-1 text-sm font-medium text-chrome">Incluye {money(credit)} para la barra</span>}
        {t.peoplePerUnit > 1 && <span className="inline-flex items-center rounded-full bg-surface-3 px-3 py-1 text-sm text-muted">{t.peoplePerUnit} ingresos</span>}
        {t.vip && <span className="inline-flex items-center rounded-full bg-violet/18 px-3 py-1 text-sm font-medium text-violet-hi">Acceso VIP</span>}
      </div>
      <div className="mt-auto flex items-end justify-between gap-4 pt-5">
        <div>
          <p className="num text-[30px] leading-none font-bold [font-stretch:112%]">{b ? (b.free ? 'Gratis' : money(unitPrice(b))) : '—'}</p>
          <p className="mt-1.5 text-[13px] text-muted">
            {b ? (next ? <>Después: <span className="num">{next.free ? 'gratis' : money(unitPrice(next))}</span>{nextCredit > 0 ? ' con consumición' : credit > 0 ? ' sin consumición' : ''}</> : 'Última tanda') : 'Sin lugares'}
          </p>
        </div>
        {b && !closed && <Stepper line={line} max={max} onChange={onChange} />}
      </div>
    </li>
  );
}

/** Mesa con nombre propio: única, se reserva entera. */
function TableCard({ line, closed, onChange }: { line: Line; closed: boolean; onChange: (id: string, d: number) => void }) {
  const { t, b, q } = line;
  const credit = unitCredit(t, b);
  return (
    <li className={`card flex flex-col gap-2 p-4 ${q ? 'border-chrome/70 bg-surface-2' : ''} ${!b ? 'opacity-55' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-lg font-bold [font-stretch:110%]">{t.name}</h4>
        {!b ? <Badge tone="bad">Vendida</Badge> : <Badge tone="ok">Disponible</Badge>}
      </div>
      <p className="text-[14px] text-muted">{t.peoplePerUnit} ingresos VIP{credit > 0 ? ` · ${money(credit)} de consumo` : ''}{t.detail ? ` · ${t.detail}` : ''}</p>
      <div className="mt-auto flex items-center justify-between gap-3 pt-2">
        <p className="num text-[22px] font-bold">{b ? money(unitPrice(b)) : '—'}</p>
        {b && !closed && (q ? <Button variant="primary" size="sm" onClick={() => onChange(t.id, -1)} aria-label={`Quitar ${t.name}`}>✓ Elegida</Button>
          : <Button size="sm" onClick={() => onChange(t.id, 1)} aria-label={`Reservar ${t.name}`}>Reservar</Button>)}
      </div>
    </li>
  );
}

function TicketSkeleton() {
  return (
    <SkeletonGroup label="Cargando entradas" className="grid gap-4 md:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="card flex h-[214px] flex-col gap-3 p-5">
          <Skeleton className="h-6 w-2/5" strong />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="mt-auto h-8 w-1/3" strong />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/**
 * Estado vacío de la venta (NN/g, empty states): dice qué pasa, por qué, y da un paso concreto.
 * Crear la cuenta ahora deja los datos cargados: el día de apertura la compra es más corta.
 */
function PreSale({ fromPromoter, opensAt }: { fromPromoter: boolean; opensAt: Date | null }) {
  return (
    <div className="card card-lg grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
      <div>
        <Badge tone="vio">Próximamente</Badge>
        <h3 className="mt-3 text-[26px] leading-tight font-bold [font-stretch:112%] sm:text-[30px]">
          {opensAt ? `La venta abre el ${opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : 'La venta abre pronto'}
        </h3>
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
