import { NewsPreference } from './NewsPreference';
import { usePublicIdentity } from './publicIdentity';
import { useEffect, useRef, useState } from 'react';
import { extraText } from '@/lib/domain/extraText';
import type { DB, Profile, Ticket, TicketType } from '@/lib/domain/types';
import { dateTime, money } from '@/lib/domain/money';
import { TicketQR } from '@/components/ui/QR';
import { LoadingState } from '@/components/ui/LoadingState';
import { Pill, PillLink, Plate, WebPage } from './ui';
import { MyBenefits } from './MyBenefits';
import { DeleteMyAccount } from './DeleteMyAccount';
import { api } from '@/lib/data';
import { Icon } from '@/components/ui/Icon';
import { MemberHeader, MemberEmptyState } from './MemberUI';
import { isResumable, PendingPurchase } from './PendingPurchase';
import { purchaseEvents, type PurchaseEvent } from '@/lib/data/supabase/purchaseEvents';
import { eventEnded, sandboxEventId } from '@/config/supabase';
import { CountUp } from '@/components/ui/CountUp';
import type { CSSProperties } from 'react';
import { STATUS as ALL_STATUS, ORDER_STATUS_KEY } from '@/lib/domain/status';

type Tab = 'entradas' | 'compras' | 'datos';
const TABS: { id: Tab; label: string }[] = [{ id: 'entradas', label: 'Entradas' }, { id: 'compras', label: 'Compras' }, { id: 'datos', label: 'Datos' }];
const STATUS: Record<string, string> = Object.fromEntries(Object.entries(ORDER_STATUS_KEY).map(([k, v]) => [k, ALL_STATUS[v].label]));
const eventDate = (value: string) => new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(new Date(value).getTime() - 8 * 3600e3)); // el día de la noche

interface Props {
  user: Profile; db: DB; secrets: Record<string, string>; qrError: boolean; onRetryQR: () => void;
  onTransfer: (ticket: Ticket, size: number) => void;
  onSplit: (lead: Ticket, left: number) => void;
  onResend: (id: string) => Promise<void>; mailBusy: string | null;
  deadlineText: (value: string) => string; untilText: (value: Date) => string;
}

export function AccountDashboard({ user, db, secrets, qrError, onRetryQR, onTransfer, onSplit, onResend, mailBusy, deadlineText, untilText }: Props) {
  const { name: brandName } = usePublicIdentity();
  const [tab, setTab] = useState<Tab>('entradas');
  const [presentation, setPresentation] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setTab(location.hash === '#compras' ? 'compras' : location.hash === '#datos' ? 'datos' : 'entradas');
    sync(); window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function selectTab(next: Tab) {
    setTab(next);
    history.replaceState(null, '', `${location.pathname}${location.search}#${next}`);
  }
  const owned = db.tickets.filter((t) => t.ownerId === user.id && t.status !== 'anulada');
  const groupOf = (lead: Ticket) => owned.filter((t) => (t.passId ?? t.id) === lead.id || t.id === lead.id);
  const mine = owned.filter((t) => (t.passId ?? t.id) === t.id || !owned.some((x) => x.id === t.passId));
  const ended = db.event.status === 'finalizado' || (!sandboxEventId && eventEnded(db.event.date, Date.now(), db.event.endsAt));
  const isActive = (t: Ticket) => !ended && groupOf(t).some((x) => x.status === 'valida');
  const active = mine.filter(isActive);
  const previous = mine.filter((t) => !isActive(t));
  const orders = db.orders.filter((o) => o.buyerId === user.id).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const reservations = orders.filter((o) => o.status === 'pagada' && (o.contractTotal ?? 0) > o.total + (o.balancePaid ?? 0));
  const pending = orders.filter((o) => o.status === 'pendiente');
  const deadline = new Date(Date.parse(db.event.date) - db.settings.transferDeadlineHours * 3600e3);
  const canMove = !ended && Date.now() < deadline.getTime();
  const selected = active.find((t) => t.id === presentation);
  const selectedSecret = selected ? secrets[selected.id] || selected.qrSecret : '';

  function renderTicket(lead: Ticket, index = 0) {
    const group = groupOf(lead);
    const remaining = ended ? 0 : group.filter((t) => t.status === 'valida').length;
    const size = group.length;
    const splittable = group.filter((t) => t.id !== lead.id && t.status === 'valida').length;
    const type = db.ticketTypes.find((t) => t.id === lead.ticketTypeId);
    const extra = type?.sector === 'extra' ? extraText(type) : null; // adicional: no sirve para entrar
    const batch = db.batches.find((b) => b.id === lead.batchId);
    const order = db.orders.find((o) => o.id === lead.orderId);
    const paid = (order?.total ?? 0) + (order?.balancePaid ?? 0);
    const total = order?.contractTotal ?? 0;
    const balance = Math.max(0, total - paid);
    const isDeposit = order?.status === 'pagada' && balance > 0;
    const wallet = db.wallets.find((w) => w.id === lead.walletId);
    const secret = secrets[lead.id] || lead.qrSecret;
    const usedAt = lead.usedAt ?? group.find((t) => t.usedAt)?.usedAt;
    return (
      <article key={lead.id} aria-label={`Pase de ${lead.holderName}`} style={{ '--i': index } as CSSProperties} className="member-ticket grid min-w-0 items-start gap-5 md:grid-cols-[360px_minmax(0,1fr)] md:gap-8">
        <Plate className="member-pass w-full overflow-hidden">
          <div className="flex flex-col gap-4 px-5 pt-5">
            <div className="member-pass-band -mx-5 -mt-5 flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              {brandName && <span className="display text-[11px]">{brandName}</span>}
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${remaining ? 'member-pass-status' : 'bg-black/5 text-black/60'}`}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{remaining ? extra?.ready ?? 'Lista para entrar' : usedAt ? (extra ? 'Usado' : 'Usada') : 'Finalizada'}</span>
            </div>
            <div><h3 className="flyer break-words text-[36px] leading-tight">{type?.name ?? 'Entrada'}</h3>{(batch?.name || type?.vip) && <p className="muted mt-1 text-xs">{[batch?.name !== type?.name ? batch?.name : '', type?.vip ? 'VIP' : ''].filter(Boolean).join(' · ')}</p>}<p className="muted mt-2 text-sm capitalize">{eventDate(db.event.date)} · {db.event.venue}</p></div>
          </div>
          <div className="flex flex-col items-center gap-3 px-4 py-5">
            {!remaining ? <div className="grid min-h-40 w-full place-items-center rounded-[14px] bg-black/[.04] text-center"><div><p className="flyer text-[30px]">{usedAt ? extra?.used ?? 'Ya entraste' : 'La fecha terminó'}</p><p className="muted mt-2 text-sm">{usedAt && dateTime(usedAt)}</p></div></div>
              : secret ? <><TicketQR ticketId={lead.id} secret={secret} size={240} /><Pill size="head" tone="dark" onClick={() => setPresentation(lead.id)}><Icon name="scan" size={18} />Mostrar QR</Pill><p className="muted text-center text-sm">{extra ? `${extra.show}. ${extra.note}` : 'Subí el brillo y mostralo en la puerta.'}</p></>
              : qrError ? <div role="alert" className="flex min-h-60 flex-col items-center justify-center gap-4 text-center"><p className="muted text-sm">No pudimos cargar este QR.</p><Pill size="sm" tone="dark" onClick={onRetryQR}>Reintentar QR</Pill></div>
              : <LoadingState label="Preparando tu QR…" className="loading-on-paper min-h-60 items-center text-center" />}
          </div>
          <div aria-hidden="true" className="relative border-t-2 border-dashed border-black/15"><span className="absolute -top-2.5 -left-2.5 size-5 rounded-full bg-black" /><span className="absolute -top-2.5 -right-2.5 size-5 rounded-full bg-black" /></div>
          <div className="flex flex-col gap-3 p-5">
            <div><p className="muted text-[11px] font-semibold uppercase tracking-wider">Titular</p><p className="mt-1 break-words text-base font-bold">{lead.holderName}</p>{lead.holderDni && lead.holderDni !== '—' && <p className="muted text-xs">DNI {lead.holderDni}</p>}</div>
            <p className="border-t border-black/10 pt-3 text-sm font-semibold">{size > 1 ? `Quedan ${remaining} de ${size}${extra ? '' : ' lugares'}` : remaining ? (extra ? 'Sin usar' : '1 lugar disponible') : extra?.usedNote ?? 'Ingreso utilizado'}</p>
          </div>
        </Plate>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="member-detail">
            <h3 className="flyer mt-3 text-[30px]">{!remaining ? 'Un recuerdo de la noche' : extra ? (size > 1 ? `Este QR vale por ${size}` : 'Es tuyo') : size > 1 ? `Este QR hace entrar a ${size}` : 'Todo listo para la fiesta'}</h3>
            <p className="mt-3 text-sm leading-relaxed text-muted">{remaining ? extra ? `${size > 1 ? 'Se puede usar todo junto o de a partes. ' : ''}Presentá este QR y tu DNI físico ${extra.use}. Para entrar a la fiesta necesitás tu entrada aparte.` : size > 1 ? 'Pueden llegar juntos o de a partes. En la puerta indican cuántos son.' : 'Presentá tu QR y tu DNI físico para ingresar.' : 'Este pase ya fue utilizado.'}</p>
            {remaining > 0 && <div className="member-actions mt-5">
                {canMove && splittable > 0 && <Pill size="head" tone="outline" onClick={() => onSplit(lead, splittable)}>Repartir lugares</Pill>}
                {canMove && <Pill size="head" tone="outline" onClick={() => onTransfer(lead, remaining)}>{size > 1 ? 'Transferir el grupo' : 'Transferir'}</Pill>}
                <Pill size="head" tone="outline" loading={mailBusy === lead.id} disabled={!!mailBusy} onClick={() => { void onResend(lead.id); }}>Reenviar QR por mail</Pill>
            </div>}
            {remaining > 0 && <p className="member-note mt-3 text-muted">{canMove ? `Podés ${splittable ? 'repartir o transferir' : 'transferir'} hasta el ${untilText(deadline)}.` : `Transferir y repartir cerraron ${db.settings.transferDeadlineHours} horas antes de la fiesta.`}</p>}
          </div>

          {isDeposit && order && <section aria-label="Saldo de la reserva" className="member-detail">
            <h3 className="flyer text-[30px]">Faltan {money(balance)}</h3><p className="mt-3 text-sm text-muted">Mesa reservada</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Pago de la mesa" aria-valuemin={0} aria-valuemax={total} aria-valuenow={paid}><div className="h-full rounded-full bg-chrome" style={{ width: `${Math.min(100, paid / total * 100)}%` }} /></div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{money(paid)} abonados</span><span>{money(total)} total</span></div>
            <p className="mt-4 text-sm leading-relaxed">Completá el saldo hasta {order.balanceDueAt ? deadlineText(order.balanceDueAt) : `las ${db.settings.depositDueTime ?? '04:00'}`}.</p>
            <p className="mt-2 text-xs leading-relaxed text-muted">Este QR ya está activo para ingresar. El consumo se habilita cuando completes el saldo. Coordiná el pago del saldo con la organización.</p>
            <details className="mt-3 text-xs text-muted"><summary className="flex min-h-11 cursor-pointer items-center">Condiciones de la reserva</summary><p className="pb-2 leading-relaxed">Si el pago no se acredita a tiempo, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario.</p></details>
          </section>}
          {wallet && <section aria-label="Saldo para consumir" className="member-detail"><p className="text-sm text-muted">Disponible para consumir</p><p className="member-balance num mt-1 font-extrabold text-chrome"><CountUp id={`saldo-${lead.id}`} value={wallet.balance} format={(n) => money(Math.round(n))} /></p><p className="member-note mt-1 text-muted">De {money(wallet.initial)} · Mostrá este QR en la barra.</p></section>}
        </div>
      </article>
    );
  }

  const [pastDates, setHistory] = useState<PurchaseEvent[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyRetry, setHistoryRetry] = useState(0);
  useEffect(() => {
    if (sandboxEventId) return;
    const controller = new AbortController();
    setHistoryError(false);
    void purchaseEvents(controller.signal).then(
      (dates) => {
        if (controller.signal.aborted) return;
        const url = new URL(location.href);
        if (dates[0] && !url.searchParams.has('fecha') && !dates.some((date) => date.id === db.event.id)) {
          url.searchParams.set('fecha', dates[0].id);
          location.replace(url.href);
          return;
        }
        setHistory(dates);
      },
      () => { if (!controller.signal.aborted) setHistoryError(true); },
    );
    return () => controller.abort();
  }, [db.event.id, user.id, historyRetry]);
  return <WebPage wide className="member-page flex flex-col pb-8">
    <MemberHeader title="Mi cuenta" subtitle={`Hola, ${user.name.split(' ')[0]}`} />
    {!!pastDates.length && <nav aria-label="Fechas de tus compras" className="mb-4 flex flex-wrap gap-2">
      {pastDates.map((date) => <PillLink key={date.id} href={`/mi-cuenta?fecha=${date.id}${tab === 'compras' ? '#compras' : ''}`}
        size="head" tone={date.id === db.event.id ? 'solid' : 'outline'} aria-current={date.id === db.event.id ? 'page' : undefined}>
        {eventDate(date.starts_at)} · {date.venue || date.name}
      </PillLink>)}
    </nav>}
    {historyError && <button className="mb-4 self-start underline" onClick={() => setHistoryRetry((n) => n + 1)}>Reintentar historial de fiestas</button>}
    <div role="tablist" aria-label="Secciones de mi cuenta" className="member-tabs" style={{ '--tab': TABS.findIndex((t) => t.id === tab) } as CSSProperties}>{TABS.map((item, index) => <button key={item.id} id={`tab-${item.id}`} role="tab" type="button" aria-selected={tab === item.id} aria-controls={`panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} onClick={() => selectTab(item.id)} onKeyDown={(e) => {
      const next = e.key === 'ArrowRight' ? (index + 1) % 3 : e.key === 'ArrowLeft' ? (index + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : -1;
      if (next >= 0) { e.preventDefault(); selectTab(TABS[next].id); document.getElementById(`tab-${TABS[next].id}`)?.focus(); }
    }} className="member-tab">{item.label}</button>)}<span aria-hidden="true" className="member-tab-bar" /></div>

    <section id="panel-entradas" role="tabpanel" aria-labelledby="tab-entradas" hidden={tab !== 'entradas'} className="member-panel flex flex-col gap-7">
      <h2 className="sr-only">Tus entradas</h2>
      {active.length === 0 && <MemberEmptyState level={3} title={reservations.length ? 'Tu mesa está reservada' : pending.length ? pending.length === 1 ? 'Tenés una compra pendiente' : 'Tenés compras pendientes' : previous.length ? 'Ya viviste esta noche' : 'Tu próxima noche empieza acá'} action={reservations.length || pending.length ? <Pill size="md" onClick={() => selectTab('compras')}>{reservations.length ? 'Ver reserva' : 'Ver compras'}</Pill> : <PillLink href="/#entradas" size="md">Ver entradas</PillLink>}>{reservations.length ? 'La reserva está confirmada. Si tu QR todavía no aparece, volvé a consultar en unos instantes.' : pending.length ? 'Cuando se confirme el pago, tu QR va a aparecer acá.' : previous.length ? 'Tus pases utilizados quedan guardados abajo.' : 'Cuando tengas una entrada, vas a encontrar tu QR en este lugar.'}</MemberEmptyState>}
      {active.map(renderTicket)}
      {active.length > 0 && pending.length > 0 && <div className="flex flex-wrap items-center justify-between gap-4 web-card p-5"><div><p className="font-semibold">{pending.length === 1 ? 'Tenés una compra pendiente' : `Tenés ${pending.length} compras pendientes`}</p><p className="mt-1 text-sm text-muted">Consultá el estado del pago en tus compras.</p></div><Pill size="head" tone="outline" onClick={() => selectTab('compras')}>Ver compras</Pill></div>}
      <MyBenefits key={user.id} summary />
      {previous.length > 0 && <details className="group border-t border-line pt-2"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">Entradas anteriores ({previous.length})<Icon name="plus" size={18} className="text-chrome transition-transform group-open:rotate-45" /></summary><div className="flex flex-col gap-7 pt-4">{previous.map(renderTicket)}</div></details>}
    </section>

    <section id="panel-compras" role="tabpanel" aria-labelledby="tab-compras" hidden={tab !== 'compras'} className="member-panel flex flex-col gap-5">
      <div><h2 className="flyer text-[32px]">Tus compras</h2><p className="mt-2 text-sm text-muted">Pagos, reservas y pedidos en un solo lugar.</p></div>
      {!orders.length && <div className="web-card p-8 text-center"><p className="font-semibold">Todavía no hiciste compras</p><p className="mt-2 text-sm text-muted">Si te transfirieron una entrada, la encontrás en Entradas.</p><PillLink href="/#entradas" size="md" tone="outline" className="mt-5">Ver entradas</PillLink></div>}
      {orders.map((o) => {
        const paid = o.total + (o.balancePaid ?? 0), total = o.contractTotal ?? o.total, balance = Math.max(0, total - paid);
        return <details key={o.id} className="member-purchase group"><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-4 [&::-webkit-details-marker]:hidden"><div className="min-w-0 flex-1"><p className="break-words text-base font-semibold">{o.items.map((i) => `${i.quantity} × ${db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.name ?? 'Entrada'}`).join(', ') || 'Compra de entradas'}</p><p className="mt-2 text-sm text-muted">{dateTime(o.createdAt)}</p></div><div className="text-right"><p className="num font-bold">{money(paid)}</p><p className={`mt-1 text-sm ${o.status === 'pagada' ? 'text-ok-ink' : 'text-muted'}`}>{o.status === 'pagada' && balance ? 'Reserva señada' : STATUS[o.status]}</p></div><Icon name="plus" size={18} className="text-chrome transition-transform group-open:rotate-45" /></summary>
          <div className="flex flex-col gap-4 border-t border-line p-5 text-sm"><dl className="grid gap-3"><div className="flex justify-between gap-4"><dt className="text-muted">Abonado</dt><dd className="num font-semibold">{money(paid)}</dd></div>{balance > 0 && <><div className="flex justify-between gap-4"><dt className="text-muted">Valor completo</dt><dd className="num">{money(total)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Falta abonar</dt><dd className="num font-semibold text-chrome">{money(balance)}</dd></div></>}{o.shortCode && <div className="flex justify-between gap-4"><dt className="text-muted">Referencia</dt><dd>{o.shortCode}</dd></div>}</dl>
            {o.status === 'pendiente' && o.payMethod === 'transferencia' && <PillLink size="head" href={`/checkout?orden=${encodeURIComponent(o.id)}&estado=transferencia`}>{o.transferReportedAt ? 'En revisión' : 'Ver cómo transferir'}</PillLink>}
            {isResumable(o) && <PendingPurchase order={o} compact />}
            {o.status === 'pendiente' && o.payMethod === 'mp' && <PillLink size="head" href={`/checkout?orden=${encodeURIComponent(o.id)}`}>Ver estado del pago</PillLink>}
            {o.status === 'pagada' && balance > 0 && <p className="text-xs leading-relaxed text-muted">Completá el saldo {o.balanceDueAt ? `hasta ${deadlineText(o.balanceDueAt)}` : 'antes del vencimiento de la reserva'}. Coordiná el pago con la organización.</p>}
          </div>
        </details>;
      })}
    </section>

    <section id="panel-datos" role="tabpanel" aria-labelledby="tab-datos" hidden={tab !== 'datos'} className="member-panel flex flex-col gap-5">
      <div><h2 className="flyer text-[32px]">Tus datos</h2><p className="mt-2 text-sm text-muted">La información de tu cuenta.</p></div>
      <dl className="member-profile divide-y divide-line">{[['Nombre y apellido', user.name], ['Mail', user.email], ['DNI', user.dni || 'No informado']].map(([label, value]) => <div key={label} className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-5"><dt className="text-muted">{label}</dt><dd className="break-words font-semibold [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
      <div className="member-access flex flex-col items-start gap-4"><h3 className="text-base font-semibold">Acceso a tu cuenta</h3><div className="flex flex-wrap gap-3"><PillLink href="/login?recuperar=1" size="head" tone="outline">Recuperar contraseña</PillLink><Pill size="head" tone="outline" onClick={async () => { await api.logout(); location.href = '/'; }}>Cerrar sesión</Pill></div></div>
      <NewsPreference />
      <DeleteMyAccount userId={user.id} email={user.email} />
    </section>
    <QRPresentation type={db.ticketTypes.find((t) => t.id === selected?.ticketTypeId)} ticket={selected && selectedSecret ? selected : undefined} secret={selectedSecret} event={db.event} remaining={selected ? groupOf(selected).filter((t) => t.status === 'valida').length : 0} onClose={() => setPresentation(null)} />
  </WebPage>;
}

function QRPresentation({ ticket, type, secret, event, remaining, onClose }: { ticket?: Ticket; type?: TicketType; secret: string; event: DB['event']; remaining: number; onClose: () => void }) {
  const { name: brandName } = usePublicIdentity();
  const extra = type?.sector === 'extra' ? extraText(type) : null;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!ticket) { if (node.open) node.close(); return; }
    if (!node.open) node.showModal();
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = overflow; };
  }, [ticket?.id]);
  return <dialog ref={dialog} aria-label={extra ? `QR para mostrar ${extra.use}` : 'QR para ingresar'} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black/95 p-4 text-white backdrop:bg-black/80 sm:m-auto sm:h-auto sm:w-[420px] sm:rounded-[24px] sm:p-6">
    {ticket && <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-5"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{extra?.show ?? 'Mostralo en la puerta'}</p><Pill size="head" tone="outline" onClick={onClose}>Cerrar</Pill></div><Plate className="flex flex-col items-center gap-5 p-5 text-center">{brandName && <p className="display text-xs">{brandName}</p>}<TicketQR ticketId={ticket.id} secret={secret} size={240} /><div><p className="break-words font-bold">{ticket.holderName}</p><p className="muted mt-1 text-sm">{extra ? `${type!.name} · ${remaining} sin usar` : `${remaining} ${remaining === 1 ? 'lugar disponible' : 'lugares disponibles'}`}</p></div></Plate><p className="text-center text-sm text-muted">{eventDate(event.date)} · {event.venue}<br />Acompañalo con tu DNI físico.</p></div>}
  </dialog>;
}
