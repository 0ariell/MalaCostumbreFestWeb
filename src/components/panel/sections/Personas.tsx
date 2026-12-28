import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { audience } from '@/lib/data/supabase/audience';
import { downloadCsv } from '@/lib/csv';
import { dateTime, money, pct } from '@/lib/domain/money';
import { filterPeople, PEOPLE_FILTERS, PEOPLE_SORTS, ROLE_LABEL, summarizePeople, VIBE_LABEL, type PeopleFilter, type PeopleSort, type Person } from '@/lib/domain/people';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Icon } from '@/components/ui/Icon';
import { Badge, EmptyState, Field, SectionLabel, Stat, StatGrid } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { Segmented } from '../Charts';
import { PageHeader, SectionSkeleton } from './shared';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { DELETED_ACCOUNT_ID } from '@/lib/domain/accounts';
import { DeleteAccount } from '../DeleteAccount';

const PAGE = 60;
const day = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
const when = (iso: string | null) => (iso ? dateTime(iso) : 'Nunca');
const count = (n: number, one: string, many: string) => `${n.toLocaleString('es-AR')} ${n === 1 ? one : many}`;

/**
 * Usuarios registrados (dueños): todas las cuentas creadas en la web y qué tiene cada una en esta fiesta.
 * Arriba, cuántas compraron y cuántas no; después la lista con filtros, búsqueda y el detalle de cada persona.
 */
export default function Personas() {
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<PeopleFilter>('todos');
  const [sort, setSort] = useState<PeopleSort>('recientes');
  const [q, setQ] = useState('');
  const term = useDeferredValue(q);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await audience.people();
    // La cuenta que guarda lo borrado ("Cuenta eliminada") no es una persona.
    if (r.ok) { setList(r.value.filter((p) => p.id !== DELETED_ACCOUNT_ID)); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['orders', 'tickets', 'wallets', 'benefit_links', 'event_roles', 'blacklist'], () => { void load(); }, 30_000);
  useEffect(() => { setLimit(PAGE); setOpen(null); }, [filter, sort, term]);

  const summary = useMemo(() => (list ? summarizePeople(list) : null), [list]);
  const shown = useMemo(() => (list ? filterPeople(list, filter, term, sort) : []), [list, filter, term, sort]);
  const counts = useMemo(() => Object.fromEntries(PEOPLE_FILTERS.map((f) => [f.id, list ? filterPeople(list, f.id).length : 0])), [list]);

  function exportCsv() {
    downloadCsv('usuarios-registrados.csv', [
      ['Nombre', 'Mail', 'DNI', 'Teléfono', 'Se registró', 'Último ingreso', 'Última visita', 'Entradas', 'Compras pagadas', 'Gastó', 'Pendientes', 'Regalos', 'Saldo barra', 'Equipo', 'Cornudo o infiel', 'Acepta novedades'],
      ...shown.map((p) => [p.name, p.email, p.dni ?? '', p.phone ?? '', p.createdAt ? dateTime(p.createdAt) : '', p.lastSignIn ? dateTime(p.lastSignIn) : '', p.lastVisit ? dateTime(p.lastVisit) : '',
        p.tickets, p.purchases, p.spent, p.pending, p.gifts, p.balance ?? '', p.roles.map((r) => ROLE_LABEL[r] ?? r).join(', '), p.vibe ? VIBE_LABEL[p.vibe] : '', p.news ? 'Sí' : 'No']),
    ]);
  }
  async function copyMails() {
    const mails = shown.filter((p) => p.news && p.verified && p.email).map((p) => p.email);
    if (!mails.length) { toast('Nadie de esta lista aceptó recibir novedades.', 'bad'); return; }
    try { await navigator.clipboard.writeText(mails.join(', ')); toast(`${count(mails.length, 'mail copiado', 'mails copiados')}`); }
    catch { toast('No se pudo copiar. Probá con Descargar.', 'bad'); }
  }

  return (
    <>
      <PageHeader title="Usuarios registrados">
        <Button variant="secondary" disabled={!shown.length} onClick={exportCsv}><Icon name="download" size={18} /> Descargar</Button>
      </PageHeader>

      {error && !list && <ErrorState title="No pudimos cargar los usuarios." message={error} retry={() => void load()} />}
      {!list && !error && <SectionSkeleton />}

      {list && summary && (
        <div className="flex flex-col gap-6">
          <StatGrid>
            <Stat label="Registrados" value={summary.total.toLocaleString('es-AR')} sub={summary.newThisWeek ? `+${summary.newThisWeek} en los últimos 7 días` : 'Nadie nuevo esta semana'} />
            <Stat label="Con entrada" value={summary.withTicket.toLocaleString('es-AR')} tone="ok" sub={`${Math.round(summary.conversion * 100)}% de los clientes registrados`} />
            <Stat label="Sin entrada" value={summary.withoutTicket.toLocaleString('es-AR')} tone={summary.withoutTicket ? 'warn' : undefined} sub="Se registraron y todavía no compraron" />
            <Stat label="Pago pendiente" value={summary.pending.toLocaleString('es-AR')} sub={summary.pending ? 'Empezaron a comprar y no terminaron' : 'Nadie trabado en el pago'} />
          </StatGrid>

          <section aria-labelledby="people-list">
            <SectionLabel id="people-list" right={<span className="num">{count(shown.length, 'persona', 'personas')}</span>}>Cada persona</SectionLabel>
            <div className="mb-3 flex flex-col gap-3">
              <Segmented label="Mostrar" value={filter} onChange={setFilter}
                options={PEOPLE_FILTERS.map((f) => ({ id: f.id, label: <>{f.label}<span className="num ml-1.5 opacity-70">{counts[f.id]}</span></> }))} />
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
                <form role="search" onSubmit={(e) => e.preventDefault()}>
                  <Field label="Buscar"><input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, mail, DNI o teléfono" /></Field>
                </form>
                <Field label="Ordenar por">
                  <select className="input" value={sort} onChange={(e) => setSort(e.target.value as PeopleSort)}>
                    {PEOPLE_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </Field>
              </div>
              {filter === 'sin-entrada' && shown.length > 0 && (
                <p className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-chrome/10 px-4 py-2.5 text-[15px]">
                  <span>{count(shown.filter((p) => p.news).length, 'persona aceptó', 'personas aceptaron')} recibir novedades: les podés escribir para invitarlas.</span>
                  <Button size="sm" variant="ghost" onClick={() => void copyMails()}><Icon name="copy" size={16} /> Copiar sus mails</Button>
                </p>
              )}
            </div>

            {shown.length === 0 ? (
              <EmptyState title={list.length ? 'Nadie con esos filtros' : 'Todavía no se registró nadie'}>
                {list.length ? 'Probá sacar algún filtro o buscar otra cosa.' : 'Cada persona que cree su cuenta en la web aparece acá.'}
              </EmptyState>
            ) : (
              <>
                <ul className="overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
                  {shown.slice(0, limit).map((p) => <PersonRow key={p.id} p={p} open={open === p.id} toggle={() => setOpen(open === p.id ? null : p.id)} onDeleted={() => { setOpen(null); void load(); }} />)}
                </ul>
                {shown.length > limit && (
                  <div className="mt-3 flex justify-center"><Button variant="secondary" onClick={() => setLimit(limit + PAGE)}>Ver {Math.min(PAGE, shown.length - limit)} más</Button></div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function PersonRow({ p, open, toggle, onDeleted }: { p: Person; open: boolean; toggle: () => void; onDeleted: () => void }) {
  const detail = `persona-${p.id}`;
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} aria-controls={detail} onClick={toggle}
        className="relative grid w-full cursor-pointer gap-x-4 gap-y-1 py-3 pr-12 pl-4 text-left md:pr-4 hover:bg-surface-2/60 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_12rem] md:items-center">
        <span className="min-w-0">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-medium">{p.name}</span>
            {p.roles.map((r) => <Badge key={r} tone="vio">{ROLE_LABEL[r] ?? r}</Badge>)}
            {p.vibe && <Badge>{VIBE_LABEL[p.vibe]}</Badge>}
            {p.blocked && <Badge tone="bad">Bloqueado</Badge>}
          </span>
          <span className="block truncate text-sm text-muted">{p.email}</span>
        </span>
        <span className="text-sm">
          {p.tickets > 0
            ? <><b className="num">{count(p.tickets, 'entrada', 'entradas')}</b>{p.inside > 0 && <span className="text-muted"> · {p.inside} adentro</span>}</>
            : p.pending > 0 ? <span className="text-warn-ink">Pago pendiente</span> : <span className="text-muted">Sin entrada</span>}
          <span className="block text-muted">{p.spent > 0 ? <>Gastó <span className="num">{money(p.spent)}</span></> : p.gifts > 0 ? count(p.gifts, 'regalo', 'regalos') : `Se registró el ${day.format(new Date(p.createdAt))}`}</span>
        </span>
        <span className="absolute top-3.5 right-4 flex items-center gap-2 text-sm text-muted md:static md:justify-end">
          <span className="hidden md:inline">{p.lastVisit ? `Visitó ${dateTime(p.lastVisit)}` : ''}</span>
          <span className={`transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden><Icon name="chevron" size={18} /></span>
        </span>
      </button>
      <div id={detail} hidden={!open} className="grid gap-x-6 gap-y-4 px-4 pb-4 text-[15px] md:grid-cols-3">
        <dl className="grid content-start gap-y-1.5">
          <Item label="DNI" value={p.dni ?? 'Sin cargar'} num />
          <Item label="Teléfono" value={p.phone ?? 'Sin cargar'} num />
          <Item label="Mail" value={p.verified ? 'Confirmado' : 'Sin confirmar'} />
          <Item label="Novedades" value={p.news ? 'Acepta recibir' : 'No acepta'} />
          <Item label="Cornudo o infiel" value={p.vibe ? VIBE_LABEL[p.vibe] : 'No eligió'} />
        </dl>
        <dl className="grid content-start gap-y-1.5">
          <Item label="Se registró" value={when(p.createdAt || null)} />
          <Item label="Último ingreso" value={when(p.lastSignIn)} />
          <Item label="Última visita" value={p.lastVisit ? `${dateTime(p.lastVisit)} · ${count(p.views, 'página', 'páginas')}` : 'Sin datos'} />
          <Item label="Compras" value={p.purchases ? `${count(p.purchases, 'pagada', 'pagadas')} · ${money(p.spent)}` : 'Ninguna'} />
          {p.refunded > 0 && <Item label="Devueltas o anuladas" value={String(p.refunded)} />}
        </dl>
        <div className="grid content-start gap-y-3">
          <div>
            <p className="text-[13px] font-semibold text-muted">Entradas</p>
            {p.ticketList.length ? (
              <ul className="mt-1 grid gap-0.5">
                {p.ticketList.map((t, i) => <li key={i}>{t.type}<span className="text-muted"> · {t.holder}{t.status === 'usada' ? ' · ya entró' : ''}</span></li>)}
              </ul>
            ) : <p className="mt-1 text-muted">Ninguna todavía</p>}
          </div>
          {p.balance != null && <p><span className="text-[13px] font-semibold text-muted">Saldo para la barra </span><b className="num">{money(p.balance)}</b></p>}
          {p.giftList.length > 0 && (
            <div>
              <p className="text-[13px] font-semibold text-muted">Regalos que reclamó</p>
              <ul className="mt-1 grid gap-0.5">{p.giftList.map((g, i) => <li key={i}>{g}</li>)}</ul>
            </div>
          )}
          {p.tickets > 0 && p.tickets !== p.inside && p.inside > 0 && <p className="text-[13px] text-muted">{pct(p.inside, p.tickets)}% de sus entradas ya entró.</p>}
        </div>
        {/* Lo que no se deshace, al final y en rojo. Se monta al abrir: recién ahí se pregunta a la base si se puede. */}
        {open && (
          <div className="border-t border-line pt-4 md:col-span-3">
            <DeleteAccount userId={p.id} name={p.name} email={p.email} onDeleted={onDeleted} />
          </div>
        )}
      </div>
    </li>
  );
}

function Item({ label, value, num }: { label: string; value: string; num?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted">{label}</dt>
      <dd className={num ? 'num' : undefined}>{value}</dd>
    </div>
  );
}
