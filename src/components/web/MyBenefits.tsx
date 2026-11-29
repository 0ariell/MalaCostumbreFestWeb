import { useCallback, useEffect, useRef, useState } from 'react';
import { benefits, describeBenefit, type MyBenefit } from '@/lib/data/supabase/benefits';
import { Pill, PillLink } from './ui';
import { report } from '@/components/ui/toast';
import { Icon, type IconName } from '@/components/ui/Icon';
import { MemberEmptyState } from './MemberUI';
import { LoadingState } from '@/components/ui/LoadingState';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';


const ICONS: Record<MyBenefit['kind'], IconName> = { entrada: 'ticket', saldo: 'wallet', producto: 'glass', descuento: 'percent' };

/** Vista compacta para entradas y tarjetas completas para la pantalla de premios. */
export function MyBenefits({ cards = false, summary = false }: { cards?: boolean; summary?: boolean }) {
  const [items, setItems] = useState<MyBenefit[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const mounted = useRef(false);
  const redeemLock = useRef(false);
  const load = useCallback(async () => {
    setError('');
    const pending = benefits.getPending();
    if (pending) {
      const claim = await benefits.claim(pending);
      if (!claim.ok && mounted.current) setError(claim.error);
    }
    const r = await benefits.mine();
    if (!mounted.current) return;
    if (r.ok) setItems(r.value); else setError(r.error);
  }, []);
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);

  async function redeem(b: MyBenefit) {
    if (redeemLock.current) return;
    redeemLock.current = true;
    setBusy(b.linkId);
    try {
      const r = await benefits.redeem(b.linkId);
      if (!mounted.current) return;
      if (report(r, b.kind === 'entrada' ? '¡Listo! Tu entrada está en Mis entradas.' : b.kind === 'saldo' ? 'Saldo cargado en tu QR.' : 'Activado: mostrá tu QR en la barra.')) {
        setItems((current) => current?.map((item) => item.linkId === b.linkId ? { ...item, redeemedAt: new Date().toISOString() } : item) ?? null);
        void load();
      }
    } finally {
      redeemLock.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  if (!cards && !items?.length) return null;

  const ready = items?.filter((b) => !b.revoked && !b.redeemedAt) ?? [];
  const previous = items?.filter((b) => b.revoked || b.redeemedAt) ?? [];
  const available = ready.length;
  const listClass = cards ? 'member-prize-grid' : 'mt-3 divide-y divide-line border-y border-line';
  if (summary) {
    if (!available) return null;
    return <aside id="beneficios" aria-label="Tus premios" className="member-reward-summary"><div><p className="font-semibold">Tenés {available} {available === 1 ? 'premio' : 'premios'} para canjear</p><p className="mt-1 text-sm text-muted">Un regalo para disfrutar esta noche.</p></div><PillLink href="/premios" size="head" tone="outline">Ver premios</PillLink></aside>;
  }
  function renderBenefit(b: MyBenefit) {
    const redeemed = !!b.redeemedAt;
    const status = b.revoked ? 'Anulada' : redeemed ? 'Canjeado' : 'Para canjear';
    return cards ? (
      <li key={b.linkId} className="member-prize" data-state={b.revoked ? 'revoked' : redeemed ? 'redeemed' : 'available'}>
        <div className="member-prize-content">
          <div className="member-prize-state"><span className="member-prize-state-label">{status}</span><Icon name={ICONS[b.kind]} size={28} /></div>
          <div><h3 className="flyer member-prize-title">{describeBenefit(b)}</h3><p className="member-prize-note">{b.kind === 'entrada' ? 'Tu acceso a la fiesta.' : 'Para disfrutar en la barra durante la fiesta.'}</p></div>
        </div>
        <div className="member-prize-action">
          {b.revoked ? <p>Este premio ya no está disponible.</p>
            : redeemed ? <PillLink href="/mi-cuenta" size="md" tone="outline">Ver mi QR<Icon name="chevron" size={16} /></PillLink>
            : <Pill size="md" tone="dark" loading={busy === b.linkId} disabled={!!busy} onClick={() => { void redeem(b); }}>Canjear premio<Icon name="chevron" size={16} /></Pill>}
        </div>
      </li>
    ) : (
      <li key={b.linkId} className="flex flex-wrap items-center justify-between gap-4 py-4">
        <span className="min-w-0"><b className="block text-[17px]">{describeBenefit(b)}</b><span className="block text-[14px] text-muted">{b.kind === 'entrada' ? 'Tu entrada para la fiesta.' : 'Se usa en la barra con tu QR.'}</span></span>
        {b.revoked ? <span className="text-sm font-semibold text-bad-ink">Anulada</span>
          : redeemed ? <span className="text-sm font-semibold text-ok-ink">Canjeado</span>
          : <Pill size="sm" loading={busy === b.linkId} disabled={!!busy} onClick={() => { void redeem(b); }}>Canjear</Pill>}
      </li>
    );
  }

  return (
    <section aria-labelledby="beneficios">
      {cards ? <h2 id="beneficios" className="sr-only">Tus premios</h2> : <h2 id="beneficios" className="flyer scroll-mt-20 text-[30px]">Te regalaron</h2>}
      {error && <div role="alert" className="mb-5 web-card p-5"><p className="text-[15px] text-muted">{error}</p><Pill size="sm" tone="outline" className="mt-3" onClick={() => { void load(); }}>Reintentar</Pill></div>}
      {items === null && !error && <><LoadingState label="Buscando tus premios…" /><SkeletonGroup label="Cargando tus premios…" className="grid gap-5 sm:grid-cols-2"><Skeleton className="h-80 rounded-[24px]" /><Skeleton className="h-80 rounded-[24px]" /></SkeletonGroup></>}
      {items?.length === 0 && <MemberEmptyState level={3} title="Todavía no tenés premios" icon="star" action={<PillLink href="/" size="head" tone="outline">Volver al inicio</PillLink>}>¿Recibiste un link? Abrilo para reclamar tu premio y verlo acá.</MemberEmptyState>}
      {!!items?.length && <>
        {cards && <p className="mb-4 text-[14px] text-muted">{available ? `${available} ${available === 1 ? 'premio listo' : 'premios listos'} para canjear` : 'No tenés premios para canjear.'}</p>}
        {!!available && <ul className={listClass}>
          {ready.map(renderBenefit)}
        </ul>}
        {!!previous.length && <details className="mt-4">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">Historial de premios ({previous.length})</summary>
          <ul className={listClass}>{previous.map(renderBenefit)}</ul>
        </details>}
      </>}
    </section>
  );
}
