import { useCallback, useEffect, useState } from 'react';
import { guests, type GuestErrorKind } from '@/lib/data/supabase/guests';
import { longDate } from '@/lib/data/supabase/events';
import type { GuestView } from '@/lib/domain/guest';
import { time } from '@/lib/domain/money';
import { EmptyState } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { PageHeader, SectionSkeleton } from './shared';
import { Sales, Door, Bar, Buyers } from './invitado/Paneles';

/**
 * "Lo que podés ver": el inicio del invitado (el dueño del lugar, un socio, un sponsor: gente que no hizo el sistema).
 * Solo mirar, de una sola fecha, y solo los bloques que un dueño le prendió.
 * Todo sale de guest_view / guest_buyers: la base vuelve a verificar el acceso en cada pedido (la pantalla no es la barrera).
 * Reglas (DESIGN.md · "Personas de afuera"): cada número con rótulo y unidad, nada vacío sin explicar por qué,
 * y si la base dice que ya no tiene acceso, se borra lo que estaba a la vista (nunca se muestran datos viejos de algo que ya no puede ver).
 */
const REFRESH_MS = 60_000;
const TITLE = 'Lo que podés ver';

export default function Invitado() {
  const [view, setView] = useState<GuestView | null>(null);
  const [failure, setFailure] = useState<{ kind: GuestErrorKind; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const load = useCallback(async () => {
    setBusy(true);
    const r = await guests.view();
    setBusy(false);
    if (r.ok) { setView(r.value); setFailure(null); setAt(Date.now()); return; }
    setFailure({ kind: r.kind, error: r.error });
    // Sin acceso o sin sesión, lo que estaba a la vista se saca: no se siguen mostrando datos que ya no puede ver.
    if (r.kind === 'acceso' || r.kind === 'sesion') setView(null);
  }, []);
  useEffect(() => {
    void load();
    // Se actualiza solo cada minuto mientras la pantalla está a la vista (también si le sacaron el acceso: si se lo
    // devuelven, aparece solo), y apenas vuelve internet.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    const online = () => void load();
    window.addEventListener('online', online);
    return () => { window.clearInterval(timer); window.removeEventListener('online', online); };
  }, [load]);

  if (!view) return (
    <>
      <PageHeader title={TITLE} description="" />
      {!failure ? <SectionSkeleton /> : <Failure kind={failure.kind} error={failure.error} busy={busy} retry={() => void load()} />}
    </>
  );

  const e = view.event;
  const none = view.scopes.length === 0;
  const when = longDate(e.startsAt);
  return (
    <>
      <PageHeader title={TITLE} description={<>
        <span className="font-medium text-ink">{e.name}</span>{when ? ` · ${when}` : ''}{e.venue ? ` · ${e.venue}` : ''}.{' '}
        Es solo para mirar: ves lo que te habilitó quien te invitó{none ? '' : ', y se actualiza solo cada minuto'}.
      </>}>
        <span className="flex items-center gap-3 text-[13px] text-muted">
          {at && <span aria-live="polite">Actualizado a las {time(new Date(at).toISOString())}</span>}
          <Button size="sm" variant="ghost" loading={busy} onClick={() => void load()}>{none ? 'Volver a mirar' : 'Actualizar'}</Button>
        </span>
      </PageHeader>
      {failure && (
        <p role="alert" className="mb-5 rounded-[var(--radius-ctl)] bg-warn/12 px-4 py-2.5 text-[15px] text-warn-ink">
          {failure.kind === 'red'
            ? <>Sin conexión. Estos son los datos de las {at ? time(new Date(at).toISOString()) : 'última vez'}: se actualizan solos cuando vuelva internet.</>
            : <>No pudimos actualizar ({failure.error.replace(/\.$/, '')}). Estos son los datos de las {at ? time(new Date(at).toISOString()) : 'última vez'}.</>}
        </p>
      )}
      {none ? (
        <EmptyState title="Todavía no te habilitaron ningún dato de esta fecha">
          Pedíselo a quien te invitó. Apenas te lo habilite, aparece acá solo (no hace falta que recargues).
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          {view.sales && <Sales s={view.sales} />}
          {view.door && <Door d={view.door} />}
          {view.bar && <Bar b={view.bar} />}
          {/* Si cambian los datos personales que puede ver, la lista arranca de nuevo con las columnas nuevas. */}
          {view.scopes.includes('compradores') && <Buyers key={view.details.filter((d) => d.startsWith('comp_')).join()} refresh={at} />}
        </div>
      )}
    </>
  );
}

/** Lo que pasó y qué hacer, según el tipo de error (sin datos a la vista). */
function Failure({ kind, error, busy, retry }: { kind: GuestErrorKind; error: string; busy: boolean; retry: () => void }) {
  if (kind === 'acceso') return (
    <EmptyState title="No tenés acceso a esta fecha" action={
      <div className="flex flex-wrap justify-center gap-2">
        <LinkButton href="/panel/fechas" variant="secondary">Ver mis fechas</LinkButton>
        <Button variant="ghost" loading={busy} onClick={retry}>Volver a mirar</Button>
      </div>
    }>
      Puede que te hayan sacado el acceso, o que la invitación sea para otra fecha. Si te parece un error, pedíselo a quien te invitó: si te lo devuelven, esta pantalla se actualiza sola.
    </EmptyState>
  );
  if (kind === 'sesion') return (
    <EmptyState title="Tu sesión venció" action={<LinkButton href="/login?next=%2Fpanel" variant="primary">Volver a ingresar</LinkButton>}>
      Por seguridad, cada tanto hay que volver a ingresar con tu mail y tu contraseña.
    </EmptyState>
  );
  if (kind === 'red') return <ErrorState title="Sin conexión" message="No pudimos traer los datos. Revisá tu internet: apenas vuelva, lo intentamos de nuevo solos." retry={retry} />;
  return <ErrorState title="No pudimos cargar los datos." message={error} retry={retry} />;
}
