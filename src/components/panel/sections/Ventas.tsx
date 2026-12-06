import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { sales } from '@/lib/data/supabase/sales';
import type { Order } from '@/lib/domain/types';
import { useUrlParam } from '@/lib/hooks/navigation';
import { dateTime, money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Empty, Field, Modal, Stat, StatGrid } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { Icon } from '@/components/ui/Icon';

import { Button } from '@/components/ui/Button';
import { PageHeader, useScope, nameOf } from './shared';
import { ConciliacionCard } from './Conciliacion';
import { PendingTransfers } from './Transferencias';
import { STATUS } from '@/lib/domain/status';
import { invalidate, useQuery } from '@/lib/data/query';
import { allSales, salesPage, type SalesFilters, type SalesPage, type SalesStatus } from '@/lib/data/supabase/salesPage';

const PAGE = 30;
/** Lo más que se lista en pantalla (el tope de la base); el resto, buscando o en el CSV. */
const MAX_ROWS = 500;

export default function Ventas({ scopeMode = 'default' }: { scopeMode?: 'default' | 'own' | 'team' }) {
  const db = useDB();
  const scope = useScope(scopeMode);
  const { can } = useSession();
  // Búsqueda y filtros en la dirección: sobreviven a volver, recargar y se pueden compartir.
  const [q, setQ] = useUrlParam('q');
  const [type, setType] = useUrlParam('entrada');
  const [status, setStatus] = useUrlParam('estado');
  const [open, setOpen] = useState<Order | null>(null);
  const owner = scopeMode === 'default' && can('config.edit');
  const [promoter, setPromoter] = useUrlParam('publica');
  const term = useDeferredValue(q);
  const [showFilters, setShowFilters] = useState(() => !!(type || promoter));
  const [limit, setLimit] = useState(PAGE);
  const activeFilters = [type, promoter].filter(Boolean).length;

  // La página la arma la base (`sales_page`, F5.3); mientras llega, o si falla, se calcula como antes con lo cargado.
  const filters: SalesFilters = useMemo(() => ({
    promoters: scope.all ? null : [...scope.promoterIds].sort(),
    status: (['confirmadas', 'pendientes', 'anuladas'].includes(status) ? status : '') as SalesStatus,
    owner, type, promoter, q: term,
  }), [scope, status, owner, type, promoter, term]);
  const fkey = JSON.stringify(filters);
  // Una sola consulta que se mantiene al día sola (cambios en vivo) y cubre todo lo que se ve: "Ver más" la agranda de a
  // 30, hasta 500 (más que eso, en el CSV). Al cambiar un filtro vuelve a 30.
  const [size, setSize] = useState({ key: fkey, n: PAGE });
  const want = size.key === fkey ? size.n : PAGE;
  const server = useQuery(`ventas|${fkey}`, (signal) => salesPage(filters, want, null, signal),
    { tables: ['orders'], fallbackMs: 30_000 });
  const { refetch } = server;
  useEffect(() => { if (want > PAGE) void refetch(); }, [want, refetch]);
  // Mientras llega la respuesta de un filtro nuevo se sigue mostrando la última de la base (sin saltar al cálculo local).
  const last = useRef<SalesPage | undefined>(undefined);
  useEffect(() => { if (server.data) last.current = server.data; else if (server.error) last.current = undefined; }, [server.data, server.error]);
  const srv = server.data ?? (server.loading ? last.current : undefined);
  const moreBusy = !!server.data && server.loading && server.data.rows.length < want;
  function loadMore() {
    if (!server.data) { setLimit((l) => l + PAGE); return; }
    setSize({ key: fkey, n: Math.min(MAX_ROWS, want + PAGE) });
  }

  const visible = useMemo(
    () => db.orders.filter((o) => scope.all || (o.promoterId && scope.promoterIds.has(o.promoterId))),
    [db, scope],
  );
  const local = useMemo(() => {
    const counts = { confirmadas: 0, pendientes: 0, anuladas: 0 };
    for (const o of visible) counts[STATUS_GROUP[o.status]]++;
    const rows = visible
      .filter((o) => (status ? STATUS_GROUP[o.status] === status : o.status !== 'pendiente' || owner))
      .filter((o) => !type || o.items.some((i) => i.ticketTypeId === type))
      .filter((o) => !promoter || (promoter === '-' ? !o.promoterId : o.promoterId === promoter))
      .filter((o) => !term.trim() || `${o.buyerName} ${o.buyerDni} ${o.buyerEmail} ${o.id}`.toLowerCase().includes(term.trim().toLowerCase()))
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Los números de arriba son del total que ves según tus permisos: no cambian al buscar ni al filtrar.
    const paidRows = visible.filter((o) => o.status === 'pagada');
    const paid = {
      count: paidRows.length,
      gross: paidRows.reduce((a, o) => a + o.total + (o.balancePaid ?? 0), 0),
      mp: paidRows.filter((o) => (o.payMethod ?? 'mp') === 'mp').reduce((a, o) => a + o.total, 0),
      transfer: paidRows.reduce((a, o) => a + (o.payMethod === 'transferencia' ? o.total : 0) + (o.balancePayMethod === 'transferencia' ? o.balancePaid ?? 0 : 0), 0),
      cash: paidRows.filter((o) => o.balancePayMethod === 'efectivo').reduce((a, o) => a + (o.balancePaid ?? 0), 0),
    };
    return { counts, rows, paid };
  }, [visible, status, owner, type, promoter, term]);
  const counts = srv?.counts ?? local.counts;
  const paid = srv?.paid ?? local.paid;
  const matching = srv ? srv.matching : local.rows.length;
  const shown = srv ? srv.rows : local.rows.slice(0, limit);
  const capped = !!srv && shown.length >= MAX_ROWS && matching > shown.length;
  const hasMore = srv ? !!server.data && !capped && matching > shown.length : local.rows.length > limit;
  const [exporting, setExporting] = useState(false);
  const typeName = (id: string) => db.ticketTypes.find((t) => t.id === id)?.name ?? '';

  async function exportCsv() {
    setExporting(true);
    const all = server.data ? await allSales(filters) : null;
    setExporting(false);
    if (all && !all.ok) { toast(all.error, 'bad'); return; }
    const rows = all?.ok ? all.value : local.rows;
    downloadCsv('ventas-mala-costumbre.csv', [
      ['Fecha', 'Orden', 'Comprador', 'DNI', 'Mail', 'Entradas', 'Pública', 'Medio de pago', 'Primer cobro', 'Valor completo', 'Saldo cobrado', 'Saldo pendiente', 'Estado'],
      ...rows.map((o) => [dateTime(o.createdAt), o.id, o.buyerName, o.buyerDni, o.buyerEmail, o.items.map((i) => `${i.quantity}x ${typeName(i.ticketTypeId)}`).join(' + '), nameOf(db, o.promoterId), o.payMethod ?? 'mp', o.total, o.contractTotal??o.total, o.balancePaid??0, Math.max(0,(o.contractTotal??o.total)-o.total-(o.balancePaid??0)), o.status]),
    ]);
  }

  return (
    <>
      <PageHeader title={scopeMode === 'own' ? 'Mis ventas' : scopeMode === 'team' ? 'Ventas de mi equipo' : scope.all ? 'Todas las ventas' : scope.promoterIds.size > 1 ? 'Ventas de tu equipo' : 'Tus ventas'}>
        <Button size="sm" loading={exporting} onClick={() => void exportCsv()}>Exportar CSV</Button>
      </PageHeader>
      {owner && <PendingTransfers />}
      <StatGrid>
        <Stat label="Compras" value={paid.count} />
        <Stat label="Recaudado" value={money(paid.gross)} />
        <Stat label="Mercado Pago" value={money(paid.mp)} />
        <Stat label="Transferencia" value={money(paid.transfer)} />
        <Stat label="Saldos en efectivo" value={money(paid.cash)} />
      </StatGrid>

      <div role="group" aria-label="Estado" className="mt-6 flex flex-wrap gap-2">
        {([['', 'Todas'], ['confirmadas', 'Confirmadas'], ['pendientes', 'Pendientes'], ['anuladas', 'Anuladas y devueltas']] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={() => { setStatus(k); setLimit(PAGE); }}
            className={`min-h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold transition-colors ${status === k ? 'bg-chrome text-black' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>
            {label}{k && <span className="num ml-1.5 opacity-70">{counts[k]}</span>}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar</span>
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input id="vt-q" className="input pl-10" placeholder="Nombre, DNI o mail…" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
        </label>
        <Button onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          <Icon name="filter" size={18} />Filtros{activeFilters ? ` (${activeFilters})` : ''}
        </Button>
      </div>
      {showFilters && (
        <div className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))]">
          <select id="vt-type" className="input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de entrada">
            <option value="">Todas las entradas</option>
            {db.ticketTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {scope.promoterIds.size > 1 && (
            <select id="vt-pr" className="input" value={promoter} onChange={(e) => setPromoter(e.target.value)} aria-label="Pública">
              <option value="">Todas las públicas</option>
              {scope.all && <option value="-">Directo (sin pública)</option>}
              {[...scope.promoterIds].map((id) => <option key={id} value={id}>{nameOf(db, id)}</option>)}
            </select>
          )}
        </div>
      )}

      <p className="mt-4 mb-1 text-sm text-muted">{matching} {matching === 1 ? 'compra' : 'compras'}</p>
      {shown.length ? (
        <ul className="border-t border-line">
          <li aria-hidden className="hidden gap-x-4 border-b border-line py-2 text-[12px] font-semibold tracking-wide text-faint uppercase md:grid md:grid-cols-[9rem_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_10rem]">
            <span>Fecha</span><span>Comprador</span><span>Entradas</span><span>Pública</span><span className="text-right">Monto</span>
          </li>
          {shown.map((o) => (
            <li key={o.id} className="border-b border-line">
              <button type="button" onClick={() => setOpen(o)} aria-label={`Ver compra de ${o.buyerName}`}
                className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-3 text-left hover:bg-surface-2/60 md:grid-cols-[9rem_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_10rem] md:items-center">
              <span className="num order-3 text-xs text-faint md:order-none md:text-sm md:text-muted">{dateTime(o.createdAt)}</span>
              <span className="min-w-0 truncate font-medium md:font-normal">{o.buyerName}</span>
              <span className="order-4 min-w-0 truncate text-right text-xs text-muted md:order-none md:text-left md:text-sm">{o.items.map((i) => `${i.quantity}× ${typeName(i.ticketTypeId)}`).join(', ')}</span>
              <span className="hidden min-w-0 truncate text-sm text-muted md:block">{o.promoterId ? nameOf(db, o.promoterId) : 'Directo'}</span>
              <span className="num order-2 text-right md:order-none">
                {money(o.total+(o.balancePaid??0))}
                <span className="ml-2 inline-flex"><StatusBadge o={o} /></span>
              </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty>No hay ventas con esos filtros.</Empty>}
      {hasMore && (
        <div className="mt-4 text-center"><Button loading={moreBusy} onClick={loadMore}>Ver {Math.min(PAGE, matching - shown.length)} más</Button></div>
      )}
      {capped && <p className="mt-4 text-center text-sm text-muted">Se ven las {MAX_ROWS} más nuevas. Para ver todas, buscá o exportá el CSV.</p>}
      {owner && <ConciliacionCard />}
      <OrderModal key={open?.id ?? 'closed'} order={open ? db.orders.find((o) => o.id === open.id) ?? open : null} owner={owner} typeName={typeName} onClose={() => setOpen(null)} />
    </>
  );
}


/** Los cinco estados de la base en tres grupos que se entienden de un vistazo. */
const STATUS_GROUP: Record<Order['status'], 'confirmadas' | 'pendientes' | 'anuladas'> = {
  pagada: 'confirmadas', pendiente: 'pendientes', anulada: 'anuladas', reembolsada: 'anuladas', expirada: 'anuladas',
};
const STATUS_LABEL: Record<Order['status'], [string, 'ok' | 'warn' | 'bad' | 'neutral']> = {
  pagada: [STATUS.pagada.label, 'ok'], pendiente: [STATUS.pendiente.label, 'warn'], anulada: [STATUS.anulada.label, 'bad'], reembolsada: [STATUS.devuelta.label, 'neutral'], expirada: [STATUS.anulada.label, 'neutral'],
};
const PAY: Record<string, string> = { mp: 'Mercado Pago', transferencia: 'Transferencia', gratis: 'Gratis', beneficio: 'Beneficio', efectivo: 'Efectivo' };

function StatusBadge({ o }: { o: Order }) {
  if (o.status==='pagada' && o.contractTotal && o.contractTotal>o.total+(o.balancePaid??0)) return <Badge tone="warn">Señada · saldo pendiente</Badge>;
  const [label, tone] = STATUS_LABEL[o.status];
  return <Badge tone={tone}>{label}</Badge>;
}

/**
 * Detalle de una compra con lo que se puede hacer según su estado (solo dueños):
 * pendiente → confirmar o rechazar la transferencia, o cancelar; confirmada → devolver por MP,
 * anular avisando que ya se devolvió a mano, o anular sin devolver. Todo pide confirmación.
 */
function OrderModal({ order: o, owner, typeName, onClose }: { order: Order | null; owner: boolean; typeName: (id: string) => string; onClose: () => void }) {
  const db = useDB();
  const [busy, setBusy] = useState('');
  const [armed, setArmed] = useState('');
  const [note, setNote] = useState('');          // motivo de anulación o cancelación
  const [receipt, setReceipt] = useState('');    // comprobante del saldo cobrado
  const [balanceMethod, setBalanceMethod] = useState<'efectivo'|'transferencia'>('transferencia');
  if (!o) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const used = db.tickets.some((t) => t.orderId === o.id && t.status === 'usada');
  const method = o.payMethod ?? (o.total ? 'mp' : 'gratis');
  const paid = o.total > 0;

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string } | { ok: true; value: unknown }>, msg: string) {
    if (armed !== key) { setArmed(key); return; }
    setBusy(key);
    const r = await fn();
    setBusy(''); setArmed('');
    if (report(r as never, msg)) { setNote(''); onClose(); void invalidate('ventas|'); }
  }
  const act = (key: string, label: string, confirmLabel: string, fn: () => Promise<never>, msg: string, tone: 'primary' | 'danger' | 'secondary' = 'secondary') => (
    <Button key={key} variant={armed === key ? (tone === 'primary' ? 'primary' : 'danger') : tone === 'primary' ? 'primary' : 'secondary'} loading={busy === key} disabled={!!busy && busy !== key}
      onClick={() => run(key, fn, msg)}>{armed === key ? confirmLabel : label}</Button>
  );

  return (
    <Modal open onClose={() => { setArmed(''); onClose(); }} title={`Compra de ${o.buyerName}`}>
      <div className="flex flex-wrap items-center gap-2"><StatusBadge o={o} /><span className="text-sm text-muted">{PAY[method] ?? method}{o.shortCode ? ` · ${o.shortCode}` : ''}</span></div>
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-2 text-[15px]">
        <dt className="text-muted">Entradas</dt><dd>{o.items.map((i) => `${i.quantity}× ${typeName(i.ticketTypeId)}`).join(', ')}</dd>
        <dt className="text-muted">Total</dt><dd className="num font-bold">{paid ? money(o.total) : 'Gratis'}</dd>
        {o.contractTotal && o.contractTotal>o.total && <><dt className="text-muted">Valor completo</dt><dd className="num">{money(o.contractTotal)}</dd><dt className="text-muted">Saldo cobrado</dt><dd className="num">{money(o.balancePaid??0)}</dd><dt className="text-muted">Falta cobrar</dt><dd className="num font-bold">{money(o.contractTotal-o.total-(o.balancePaid??0))}</dd></>}
        <dt className="text-muted">DNI · mail</dt><dd className="[overflow-wrap:anywhere]">{o.buyerDni} · {o.buyerEmail}</dd>
        <dt className="text-muted">Fecha</dt><dd className="num">{dateTime(o.createdAt)}</dd>
        <dt className="text-muted">Pública</dt><dd>{o.promoterId ? nameOf(db, o.promoterId) : 'Directo'}</dd>
      </dl>
      {owner && o.status==='pagada' && !!o.contractTotal && o.contractTotal>o.total+(o.balancePaid??0) && <div className="content-appear flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line-strong p-4">
        <h3 className="font-semibold">Completar saldo de la reserva</h3>
        <p className="text-sm text-muted">Registrá este cobro cuando lo recibas. Habilita el consumo de barra del grupo (el QR ya sirve desde la seña).</p>
        <Field label="Saldo recibido"><input className="input num" value={money(o.contractTotal-o.total-(o.balancePaid??0))} readOnly /></Field>
        <Field label="Medio de cobro"><select className="input" value={balanceMethod} onChange={(e) => setBalanceMethod(e.target.value as typeof balanceMethod)}><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option></select></Field>
        <Field label="Comprobante o referencia"><input className="input" value={receipt} onChange={(e) => setReceipt(e.target.value)} /></Field>
        {act('balance','Registrar saldo cobrado',`Confirmar cobro de ${money(o.contractTotal-o.total-(o.balancePaid??0))}`,() => sales.settleBalance(o.id,o.contractTotal!-o.total-(o.balancePaid??0),balanceMethod,receipt) as never,'Saldo registrado. El consumo del grupo quedó habilitado.','primary')}
      </div>}

      {owner && (o.status === 'pendiente' || o.status === 'pagada') && (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          {o.status === 'pagada' && used ? (
            <p className="text-sm text-warn-ink">Alguien ya entró con esta compra: no se puede anular.</p>
          ) : (
            <>
              <Field label="Motivo (opcional)" hint="Queda en el historial. Ej. compra de prueba." clear={() => setNote('')}><input id="void-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                {o.status === 'pendiente' && method === 'transferencia' && <>
                  {act('confirm', 'Confirmar: llegó la plata', '¿Seguro? Se emiten las entradas', () => sales.confirmTransfer(o.id) as never, `Confirmada: ${o.buyerName} ya tiene sus entradas.`, 'primary')}
                  {act('reject', 'Rechazar', '¿Rechazar? Se libera el lugar', () => sales.rejectTransfer(o.id) as never, 'Rechazada: el lugar se liberó.')}
                </>}
                {o.status === 'pendiente' && method !== 'transferencia' && act('cancel', 'Cancelar compra', '¿Cancelar? Se libera el lugar', () => sales.voidOrder(o.id, false, note) as never, 'Compra cancelada.', 'danger')}
                {o.status === 'pagada' && <>
                  {paid && !o.balancePaid && method === 'mp' && act('mp', 'Devolver por Mercado Pago', `¿Devolver ${money(o.total)}?`, () => api.refundOrder(o.id) as never, 'Listo: se devolvió la plata y las entradas quedaron anuladas.', 'danger')}
                  {!!o.balancePaid && <p className="text-sm text-warn-ink">Esta reserva tiene dos cobros. Devolvé ambos importes por sus medios originales y después registrá la anulación manual.</p>}
                  {paid && act('manual', method === 'mp' ? 'Anular: ya devolví a mano' : 'Anular: ya devolví la plata', '¿Anular y marcar devuelta?', () => sales.voidOrder(o.id, true, note) as never, 'Anulada y marcada como devuelta.')}
                  {act('void', paid ? 'Anular sin devolver' : 'Anular', '¿Anular? Las entradas dejan de valer', () => sales.voidOrder(o.id, false, note) as never, 'Compra anulada: las entradas ya no sirven.', 'danger')}
                </>}
              </div>
              <p className="text-[13px] text-muted">Anular deja las entradas sin efecto y libera el cupo. La compra queda en el historial; no se borra.</p>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
