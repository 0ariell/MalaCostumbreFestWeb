import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { useUrlParam } from '@/lib/hooks/navigation';
import { api, useSession } from '@/lib/data';
import type { RefundPending } from '@/lib/data/api';
import type { MailLog } from '@/lib/data/supabase/mail';
import { dateTime, money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, Empty } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { regret, type RegretRequest } from '@/lib/data/supabase/regret';
import { LoadError, PageHeader, SectionSkeleton, nameOf } from './shared';
import { ConfirmButton } from '../ConfirmButton';
import { useConfirm } from '@/components/ui/useConfirm';
import { ErrorState } from '@/components/ui/DataState';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';
import { useLiveRefresh } from '@/lib/realtime/changes';
import { invalidate, useQuery } from '@/lib/data/query';
import { select } from '@/lib/data/client';
import { activeEventId } from '@/config/supabase';
import { useRefs, type Refs } from '@/lib/data/refs';
import { buyersPage, type BuyerRow, type BuyersPage } from '@/lib/data/supabase/buyersPage';

/** DNI bloqueados de la fecha (solo los ve el dueño; para el resto la lista llega vacía). */
function useBlocked() {
  return useQuery('bloqueados', async (signal) => {
    const r = await select<{ dni: string }>('blacklist', `select=dni&event_id=eq.${activeEventId}`, { size: 1000 }, { signal, failMessage: 'No se pudo revisar quién está bloqueado.' });
    return r.ok ? { ok: true as const, value: new Set(r.value.rows.map((b) => b.dni)) } : r;
  }, { tables: ['blacklist'], fallbackMs: 60_000, staleMs: 30_000 });
}

export default function Compradores() {
  const refs = useRefs();
  if (!refs.data) return refs.error ? <LoadError message={refs.error} retry={() => void refs.refetch()} /> : <SectionSkeleton />;
  return <BuyersList db={refs.data} />;
}

function BuyersList({ db }: { db: Refs }) {
  const { can } = useSession();
  const [q, setQ] = useUrlParam('q');
  const [mailBusy, setMailBusy] = useState<string | null>(null);
  const [mailsOf, setMailsOf] = useState<string | null>(null);
  // La búsqueda no traba el teclado: filtra con el valor diferido.
  const term = useDeferredValue(q).trim().toLowerCase();
  // La búsqueda la hace la base (`buyers_page`, F5.3).
  const server = useQuery(`compradores|${term}`, (signal) => buyersPage(term, 80, signal),
    { tables: ['tickets', 'wallets'], fallbackMs: 30_000 });
  // Mientras llega una búsqueda nueva se sigue mostrando la última respuesta de la base (sin reordenar de golpe).
  const last = useRef<BuyersPage | undefined>(undefined);
  useEffect(() => { if (server.data) last.current = server.data; else if (server.error) last.current = undefined; }, [server.data, server.error]);
  const srv = server.data ?? (server.loading ? last.current : undefined);
  const blockedDnis = useBlocked();
  const tickets: BuyerRow[] = srv?.rows ?? [];
  const totalTickets = srv?.total ?? 0;
  // Se eligen los QR que se pueden reenviar: entradas válidas que encabezan su grupo.
  const resendable = can('buyers.manage') ? tickets.filter((t) => t.status === 'valida' && (t.passId ?? t.id) === t.id) : [];
  const sel = useSelection(resendable.map((t) => t.id));
  const { confirm: ask, dialog: askDialog } = useConfirm();
  async function undoEntry(t: BuyerRow) {
    if (!await ask({ title: '¿Deshacer el ingreso?', text: `La entrada de ${t.holderName} vuelve a valer y su QR puede pasar de nuevo. Hacelo solo si no entró. Los celulares sin señal lo ven cuando actualizan la lista.`, ok: 'Deshacer ingreso', danger: true })) return;
    setMailBusy(t.id); const r = await api.undoCheckin(t.id); setMailBusy(null);
    if (report(r, 'Ingreso deshecho: la entrada vuelve a valer.')) void server.refetch();
  }
  async function resendMany() {
    const picked = resendable.filter((t) => sel.has(t.id));
    if (!await ask({ title: `¿Reenviar el QR a ${picked.length}?`, text: picked.map((t) => t.holderName).join(', '), ok: 'Reenviar' })) return;
    setMailBusy('varios');
    const n = await runBulk(picked, (t) => api.resendTicketMail(t.id), (t) => t.holderName, 'Envíos solicitados');
    setMailBusy(null);
    if (n) sel.clear();
  }

  return (
    <>
      <PageHeader title="Compradores" />
      {can('buyers.manage') && <PendingRefunds />}
      {can('buyers.manage') && <RegretRequests />}
      <Card>
        <input id="cb-q" className="input mb-3" placeholder="Nombre, DNI, mail o código…" value={q} onChange={(e) => setQ(e.target.value)} />
        <p className="mb-3 text-xs text-faint">Las devoluciones de pagos de Mercado Pago, abajo o desde Ventas; las anulaciones, desde Ventas. Un bloqueo no afecta a quien ya está adentro.</p>
        {!srv && server.error ? <LoadError message={server.error} retry={() => void server.refetch()} />
        : !srv ? <p className="py-6 text-sm text-muted" aria-live="polite">Buscando…</p>
        : tickets.length ? (
          <ul className="border-t border-line">
            {resendable.length > 1 && <li className="pt-2"><SelectAll sel={sel} noun="QR para reenviar" /></li>}
            {tickets.map((t) => {
              const balance = t.walletBalance ?? undefined;
              const blocked = !!blockedDnis.data?.has(t.holderDni);
              return (
                <li key={t.id} className={`grid gap-x-4 gap-y-1 border-b border-line py-3 md:items-center ${resendable.length > 1 ? 'md:grid-cols-[2.75rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_auto]' : 'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_auto]'} ${sel.has(t.id) ? 'bg-chrome/5' : ''}`}>
                  {resendable.length > 1 && <div className="hidden md:block">{resendable.some((x) => x.id === t.id) && <SelectBox checked={sel.has(t.id)} onChange={() => sel.toggle(t.id)} label={`Seleccionar a ${t.holderName}`} />}</div>}
                  <div className="flex min-w-0 items-start gap-2">
                    {resendable.length > 1 && resendable.some((x) => x.id === t.id) && <span className="md:hidden"><SelectBox checked={sel.has(t.id)} onChange={() => sel.toggle(t.id)} label={`Seleccionar a ${t.holderName}`} /></span>}
                    <div className="min-w-0">
                    <p className="truncate font-medium">{t.holderName}{t.transfers > 0 && <span className="text-xs font-normal text-faint"> · transferida</span>}</p>
                    <p className="num text-sm text-muted">DNI {t.holderDni}</p>
                    </div>
                  </div>
                  <p className="min-w-0 text-sm">{db.ticketTypes.find((x) => x.id === t.ticketTypeId)?.name}{db.batches.find((b) => b.id === t.batchId)?.name && <span className="text-faint"> · {db.batches.find((b) => b.id === t.batchId)?.name}</span>}
                    <span className="block text-muted">{t.promoterId ? nameOf(db, t.promoterId) : 'Directo'}{balance !== undefined ? <> · saldo <span className="num">{money(balance)}</span></> : null}</span>
                  </p>
                  <div>{blocked ? <Badge tone="bad">Bloqueado</Badge> : t.status === 'usada' ? <Badge tone="ok">Ingresó {t.usedAt && dateTime(t.usedAt)}</Badge> : t.status === 'anulada' ? <Badge tone="bad">Anulada</Badge> : <Badge>Válida</Badge>}</div>
                  <div className="flex flex-wrap justify-start gap-1 md:justify-end">
                    {can('buyers.manage') && t.status === 'valida' && (t.passId ?? t.id) === t.id && <Button size="sm" variant="ghost" loading={mailBusy === t.id} disabled={!!mailBusy} onClick={async () => {
                      setMailBusy(t.id); const r = await api.resendTicketMail(t.id); setMailBusy(null);
                      report(r, r.ok ? `Envío solicitado a ${r.value}.` : '');
                    }}>Reenviar QR</Button>}
                    {can('buyers.manage') && (t.passId ?? t.id) === t.id && <Button size="sm" variant="ghost" aria-expanded={mailsOf === t.id} onClick={() => setMailsOf(mailsOf === t.id ? null : t.id)}>Mails</Button>}
                    {can('buyers.manage') && t.status === 'usada' && <Button size="sm" variant="ghost" loading={mailBusy === t.id} disabled={!!mailBusy} onClick={() => void undoEntry(t)}>Deshacer ingreso</Button>}
                    {blockedDnis.data && !blocked && t.holderDni !== '—' && <ConfirmButton label="Bloquear" confirm="¿Seguro? Tocá de nuevo" onConfirm={async () => { if (report(await api.blockDni({ dni: t.holderDni, name: t.holderName, reason: 'Bloqueado desde Compradores' }), `${t.holderName} no va a poder entrar. Si ya está adentro, no se lo saca.`)) void invalidate('bloqueados'); }} />}
                  </div>
                  {mailsOf === t.id && <MailHistory orderId={t.orderId} />}
                </li>
              );
            })}
          </ul>
        ) : <Empty>{q ? <>No encontramos a nadie con “{q}”.</> : 'Todavía no hay entradas emitidas.'}</Empty>}
        {srv && <p className="mt-2 text-xs text-faint">Mostrando hasta 80 resultados de {totalTickets} entradas emitidas.</p>}
      </Card>
      <BulkBar sel={sel} noun="entradas"><Button size="sm" variant="primary" loading={mailBusy === 'varios'} onClick={resendMany}>Reenviar QR</Button></BulkBar>
      {askDialog}

    </>
  );
}

const MAIL_KIND: Record<string, string> = { compra: 'Entradas', reenvio: 'Reenvío de QR', transferencia: 'Transferencia', recibida: 'Pedido recibido', vencida: 'Reserva vencida', expirada: 'Reserva vencida', reembolsada: 'Devolución', devolucion: 'Devolución', arrepentimiento: 'Arrepentimiento', arrepentimiento_resuelto: 'Arrepentimiento resuelto', equipo: 'Equipo', vispera: 'Recordatorio del día anterior' };
const MAIL_STATE: Record<string, { label: string; tone: 'ok' | 'bad' | 'neutral' }> = { enviado: { label: 'Enviado', tone: 'ok' }, error: { label: 'No salió', tone: 'bad' }, pendiente: { label: 'En cola', tone: 'neutral' }, enviando: { label: 'Enviando', tone: 'neutral' }, omitido: { label: 'No hizo falta', tone: 'neutral' } };

/** Qué mails se mandaron para esta compra, cuándo y por qué falló alguno. */
function MailHistory({ orderId }: { orderId: string }) {
  const [state, setState] = useState<{ items?: MailLog[]; error?: string }>({});
  const load = useCallback(async () => { setState({}); const r = await api.orderMailHistory(orderId); setState(r.ok ? { items: r.value } : { error: r.error }); }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="md:col-span-4 mt-2 rounded-[var(--radius-box)] border border-line bg-surface-2 px-3 py-2 text-sm" aria-live="polite">
      {state.error ? <p className="text-bad">{state.error} <Button size="sm" variant="ghost" onClick={load}>Reintentar</Button></p>
        : !state.items ? <p className="text-muted">Buscando mails…</p>
        : !state.items.length ? <p className="text-muted">Todavía no se mandó ningún mail de esta compra.</p>
        : <ul className="divide-y divide-line">{state.items.map((m, i) => {
            const st = MAIL_STATE[m.status] ?? { label: m.status, tone: 'neutral' as const };
            return <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="min-w-0"><b className="font-medium">{MAIL_KIND[m.kind] ?? m.kind}</b> · <span className="break-all">{m.to_email}</span>
                <span className="block text-xs text-muted">{dateTime(m.sent_at ?? m.created_at)}{m.attempts > 1 ? ` · ${m.attempts} intentos` : ''}{m.status === 'error' && m.last_error ? ` · ${m.last_error}` : ''}</span></span>
              <Badge tone={st.tone}>{st.label}</Badge>
            </li>;
          })}</ul>}
    </div>
  );
}

const REFUND_REASON: Record<RefundPending['reason'], string> = {
  sin_cupo: 'Pagó con la reserva vencida y ya no quedaba lugar',
  monto_distinto: 'Pagó un monto distinto al de la compra',
  duplicado: 'Es un segundo cobro de una compra que ya estaba paga',
  sin_entrada: 'Se cobró pero la compra quedó sin entradas',
};

/** Pagos que entraron sin entrada: pagó cuando la reserva ya había vencido y no quedaba cupo, o el monto no coincidía. */
function PendingRefunds() {
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = useState<RefundPending[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { const r = await api.refundsPending(); if (r.ok) { setItems(r.value); setError(''); } else setError(r.error); }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['orders', 'mp_payments', 'recon_items'], () => { void load(); }, 30_000);
  if (error) return <ErrorState className="mb-6" title="No pudimos revisar si hay pagos para devolver." message={error} retry={load} />;
  if (!items.length) return null;
  return (
    <div role="alert" className="mb-6 rounded-[var(--radius-box)] border border-bad/40 bg-bad/8 px-4 py-3">
      <p className="font-semibold">{items.length === 1 ? 'Hay 1 pago para devolver' : `Hay ${items.length} pagos para devolver`}</p>
      <p className="mt-1 text-sm text-muted">Entró la plata pero no se emitió la entrada. Devolvelo cuanto antes: el comprador ya pagó.</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {items.map((p) => (
          <li key={p.paymentId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <b className="font-medium">{p.buyerName}</b> · <span className="num">{money(p.amount)}</span>
              <span className="block text-xs text-muted">
                {REFUND_REASON[p.reason]} · {dateTime(p.at)} · pago {p.paymentId}
              </span>
            </span>
            <Button size="sm" variant="danger" loading={busy === p.paymentId} disabled={!!busy}
              onClick={async () => { if (!(await confirm({ title: '¿Devolver el pago?', text: `Se le devuelven ${money(p.amount)} a ${p.buyerName} por Mercado Pago. No se puede deshacer.`, ok: `Devolver ${money(p.amount)}`, danger: true }))) return; setBusy(p.paymentId); const r = await api.refundOrder(p.orderId, p.paymentId); setBusy(null); if (report(r, `Listo. Se le devolvieron ${money(p.amount)} a ${p.buyerName}.`)) void load(); }}>
              Devolver
            </Button>
          </li>
        ))}
      </ul>
      {dialog}
    </div>
  );
}

/**
 * Pedidos del botón de arrepentimiento (plan 13 · A.1.7). Llegan sin cuenta desde /arrepentimiento.
 * Si la base encontró la compra (mismo mail y DNI) se puede devolver desde acá; si no, revisar a mano.
 */
function RegretRequests() {
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = useState<RegretRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => { const r = await regret.list(); if (r.ok) { setItems(r.value); setError(''); } else setError(r.error); }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(['regret_requests'], () => { void load(); }, 30_000);
  // Monto y estado de las compras encontradas: se piden solo esas (no "toda la base").
  const orderIds = [...new Set(items.map((x) => x.orderId).filter((id): id is string => !!id))].sort();
  const orders = useQuery(orderIds.length ? `arrepentimiento-compras|${orderIds.join(',')}` : null, async (signal) => {
    const r = await select<{ id: string; total: number; status: string; short_code: string | null }>('orders', `select=id,total,status,short_code&id=in.(${orderIds.join(',')})`, { size: 1000 }, { signal, failMessage: 'No se pudieron revisar las compras.' });
    return r.ok ? { ok: true as const, value: r.value.rows } : r;
  }, { tables: ['orders'], fallbackMs: 60_000 });
  if (error) return <ErrorState className="mb-6" title="No pudimos cargar los pedidos de arrepentimiento." message={error} retry={load} />;
  const pending = items.filter((x) => x.status === 'pendiente');
  if (!items.length) return null;
  const shown = showDone ? items : pending;
  async function act(x: RegretRequest, status: RegretRequest['status'], refund: boolean) {
    const order = x.orderId ? orders.data?.find((o) => o.id === x.orderId) : undefined;
    if (refund && (!order || !(await confirm({ title: `¿Devolver ${money(order.total)}?`, text: `Se le devuelve la compra ${order.short_code ?? ''} a ${x.name} por Mercado Pago y sus entradas dejan de valer.${x.orderRef ? ` En el pedido escribió: ${x.orderRef}.` : ''} No se puede deshacer.`, ok: `Devolver ${money(order.total)}`, danger: true })))) return;
    // Este botón solo avisa: el mail promete la devolución, así que tiene que estar hecha.
    if (status === 'resuelto' && !refund && !(await confirm(order?.status === 'reembolsada'
      ? { title: '¿Marcar como resuelto?', text: `La compra ${order.short_code ?? ''} ya figura devuelta. Se le avisa por mail a ${x.name} que el pedido fue aceptado.`, ok: 'Marcar resuelto' }
      : { title: '¿Ya devolviste la plata?', text: `Esto no devuelve nada ni anula entradas. A ${x.name} le llega un mail que dice que aceptamos el pedido, que sus entradas quedan anuladas y que la devolución se procesa. Hacé antes la devolución o la anulación desde Ventas.`, ok: 'Ya está, avisarle', danger: true }))) return;
    if (status === 'rechazado' && !(await confirm({ title: '¿Rechazar el pedido?', text: `Se le avisa a ${x.name} que el pedido no se acepta y sus entradas siguen válidas.`, ok: 'Rechazar', danger: true }))) return;
    setBusy(x.id);
    if (refund && x.orderId) {
      const r = await api.refundOrder(x.orderId);
      if (!report(r, 'Devuelto. La entrada quedó anulada.')) { setBusy(null); return; }
    }
    const r = await regret.resolve(x.id, status, refund ? 'Devuelto desde el panel' : status === 'rechazado' ? 'Fuera de plazo o sin compra' : undefined);
    setBusy(null);
    if (report(r, status === 'rechazado' ? 'Marcado como rechazado.' : 'Marcado como resuelto.')) void load();
  }
  return (
    <div className={`mb-6 rounded-[var(--radius-box)] border px-4 py-3 ${pending.length ? 'border-warn/50 bg-warn/8' : 'border-line'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{pending.length ? `${pending.length === 1 ? 'Hay 1 pedido' : `Hay ${pending.length} pedidos`} de arrepentimiento` : 'Arrepentimientos: nada pendiente'}</p>
        <Button size="sm" variant="ghost" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Ver solo pendientes' : `Ver todos (${items.length})`}</Button>
      </div>
      {pending.length > 0 && <p className="mt-1 text-sm text-muted">La ley pide responder rápido. Si está en plazo y encontramos la compra, devolvé desde acá.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {shown.map((x) => {
          const order = x.orderId ? orders.data?.find((o) => o.id === x.orderId) : undefined;
          return (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <b className="font-medium">{x.name}</b> · <span className="code">{x.code}</span>{' '}
                <Badge tone={x.status === 'pendiente' ? 'warn' : x.status === 'resuelto' ? 'ok' : 'neutral'}>{x.status}</Badge>{' '}
                {!x.inTerm && <Badge tone="bad">fuera de plazo</Badge>}
                <span className="block text-xs text-muted">
                  DNI {x.dni} · {x.email} · {dateTime(x.createdAt)} · {x.orderId ? `compra ${order ? `${order.short_code ?? ''} (${money(order.total)}, ${order.status})` : 'encontrada'}` : 'sin una compra segura: buscala por DNI o mail'}{x.orderRef ? ` · escribió: ${x.orderRef}` : ''}
                </span>
              </span>
              {x.status === 'pendiente' && (
                <span className="flex flex-wrap gap-2">
                  {x.orderId && order?.status === 'pagada' && <Button size="sm" variant="danger" loading={busy === x.id} disabled={!!busy} onClick={() => act(x, 'resuelto', true)}>Devolver</Button>}
                  <Button size="sm" disabled={!!busy} onClick={() => act(x, 'resuelto', false)}>Resuelto</Button>
                  <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => act(x, 'rechazado', false)}>Rechazar</Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {dialog}
    </div>
  );
}
