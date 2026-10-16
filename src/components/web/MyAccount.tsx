import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { dateTime, money } from '@/lib/domain/money';
import type { Ticket } from '@/lib/domain/types';
import { Field, Modal } from '@/components/ui/primitives';
import { Flyer, Moment, Pill, PillLink, Plate, WebPage } from './ui';
import { TicketQR } from '@/components/ui/QR';
import { report, Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { sales } from '@/lib/data/supabase/sales';
import { MyBenefits } from './MyBenefits';

type QrSecretsState = { userId: string | null; values: Record<string, string> };
type QrLoadState = { userId: string | null; status: 'idle' | 'loading' | 'ready' | 'error' };

function MyAccount() {
  const { user, ready } = useSession();
  const db = useDB();
  const load = useLoadState();
  const [transfer, setTransfer] = useState<{ ticket: Ticket; size: number } | null>(null);
  const [split, setSplit] = useState<{ lead: Ticket; left: number } | null>(null);
  const [mailBusy, setMailBusy] = useState<string | null>(null);
  // Las claves del QR no viajan con los datos: se piden aparte y solo llegan las de tus entradas.
  const [secrets, setSecrets] = useState<QrSecretsState>({ userId: null, values: {} });
  const secretsRef = useRef(secrets);
  const [qrLoad, setQrLoad] = useState<QrLoadState>({ userId: null, status: 'idle' });
  const [qrAttempt, setQrAttempt] = useState(0);
  const ownedForQr = user ? db.tickets.filter((t) => t.ownerId === user.id && t.status !== 'anulada') : [];
  const qrTicketIds = ownedForQr
    .filter((lead) => ((lead.passId ?? lead.id) === lead.id || !ownedForQr.some((x) => x.id === lead.passId))
      && ownedForQr.some((x) => (x.passId ?? x.id) === lead.id && x.status === 'valida'))
    .map((t) => t.id)
    .sort();
  const qrTicketIdsKey = qrTicketIds.join(',');
  useEffect(() => {
    const userId = user?.id ?? null;
    if (!userId) {
      const empty = { userId: null, values: {} };
      secretsRef.current = empty;
      setSecrets(empty);
      setQrLoad({ userId: null, status: 'idle' });
      return;
    }

    const current = secretsRef.current.userId === userId ? secretsRef.current.values : {};
    if (secretsRef.current.userId !== userId) {
      const empty = { userId, values: {} };
      secretsRef.current = empty;
      setSecrets(empty);
    }
    if (!qrTicketIdsKey) {
      setQrLoad({ userId, status: 'idle' });
      return;
    }
    if (qrTicketIds.every((id) => current[id])) {
      setQrLoad({ userId, status: 'ready' });
      return;
    }

    let active = true;
    setQrLoad({ userId, status: 'loading' });
    void api.ticketSecrets().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setQrLoad({ userId, status: 'error' });
        return;
      }
      const previous = secretsRef.current.userId === userId ? secretsRef.current.values : {};
      const next = { userId, values: { ...previous, ...result.value } };
      secretsRef.current = next;
      setSecrets(next);
      setQrLoad({ userId, status: qrTicketIds.every((id) => next.values[id]) ? 'ready' : 'error' });
    });
    return () => { active = false; };
  }, [user?.id, qrTicketIdsKey, qrAttempt]);

  if (!ready) return <AccountSkeleton />;

  if (!user)
    return (
      <WebPage><Moment>
        <Flyer size="lg">Tus entradas</Flyer>
        <p className="text-muted">Ingresá con el mail con el que compraste.</p>
        <PillLink href="/login?next=/mi-cuenta" className="w-full">Ingresar</PillLink>
      </Moment></WebPage>
    );

  // Regla de los cuatro estados (plan 13 · A.1.2): nunca "no tenés entradas" antes de tener los datos.
  if (!load.ready)
    return load.error ? (
      <WebPage><Moment>
        <Flyer size="md">No pudimos cargar tus entradas</Flyer>
        <p role="alert" className="text-muted">{load.error}</p>
        <Pill onClick={load.retry} className="w-full">Reintentar</Pill>
      </Moment></WebPage>
    ) : <AccountSkeleton />;

  // Plan 14: un QR por grupo. Se muestra la entrada del titular; las demás del grupo se cuentan.
  const owned = ownedForQr;
  const groupOf = (lead: Ticket) => owned.filter((x) => (x.passId ?? x.id) === lead.id);
  const mine = owned.filter((t) => (t.passId ?? t.id) === t.id || !owned.some((x) => x.id === t.passId));
  const orders = db.orders.filter((o) => o.buyerId === user.id).slice().reverse();
  const hasDepositOrder = orders.some((o) => o.status === 'pagada' && (o.contractTotal ?? 0) > (o.total + (o.balancePaid ?? 0)));
  // Transferir y repartir cierran juntos, N horas antes de la fiesta (la puerta trabaja con la lista bajada antes).
  const deadline = new Date(new Date(db.event.date).getTime() - db.settings.transferDeadlineHours * 3600e3);
  const canMove = Date.now() < deadline.getTime();
  const until = untilText(deadline);
  const STATUS: Record<string, string> = { pagada: 'Pagada', pendiente: 'Pendiente', expirada: 'Vencida', anulada: 'Anulada', reembolsada: 'Devuelta' };

  return (
    <WebPage wide className="flex flex-col gap-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <Flyer size="lg">Tus entradas</Flyer>
        <p className="text-[15px] text-muted">{user.email}{user.dni && `, DNI ${user.dni}`} <button type="button" className="ml-3 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-white/35 px-4 text-sm font-semibold text-white hover:bg-white/10" onClick={async () => { await api.logout(); location.href = '/'; }}>Salir</button></p>
      </header>

      <MyBenefits />

      {mine.length === 0 && (
        hasDepositOrder ? (
          <Moment>
            <Flyer size="md">Mesa reservada</Flyer>
            <p className="text-muted">Tu reserva con seña está confirmada. Si el QR no aparece de inmediato, recargá la página.</p>
          </Moment>
        ) : (
          <Moment>
            <Flyer size="md">Todavía no tenés entradas</Flyer>
            <p className="text-muted">Cuando compres, aparecen acá con su QR para entrar.</p>
            <PillLink href="/#entradas" className="w-full">Elegir entradas</PillLink>
          </Moment>
        )
      )}

      {mine.map((lead) => {
        const group = groupOf(lead);
        const size = group.length;
        const used = group.filter((x) => x.status === 'usada').length;
        const remaining = size - used;
        // El QR del titular sirve mientras quede alguien del grupo por entrar.
        const t = { ...lead, status: remaining > 0 ? 'valida' as const : 'usada' as const, usedAt: lead.usedAt ?? group.find((x) => x.usedAt)?.usedAt };
        const splittable = group.filter((x) => x.id !== lead.id && x.status === 'valida').length;
        const type = db.ticketTypes.find((x) => x.id === t.ticketTypeId)!;
        const batch = db.batches.find((x) => x.id === t.batchId)!;
        const order = db.orders.find((x) => x.id === t.orderId);
        const paid = order ? order.total + (order.balancePaid ?? 0) : 0;
        const contractTotal = order?.contractTotal ?? 0;
        const balance = Math.max(0, contractTotal - paid);
        const isDeposit = order?.status === 'pagada' && contractTotal > 0 && balance > 0;
        const paidPct = contractTotal > 0 ? Math.min(100, Math.round(paid / contractTotal * 100)) : 0;
        const wallet = t.walletId ? db.wallets.find((w) => w.id === t.walletId) : undefined;
        const consumos = wallet ? db.barSales.filter((s) => s.walletId === wallet.id) : [];
        const secret = (secrets.userId === user.id ? secrets.values[t.id] : undefined) || t.qrSecret;
        const qrStatus = qrLoad.userId === user.id ? qrLoad.status : 'loading';
        return (
          <article key={t.id} className="grid items-start gap-6 md:grid-cols-[360px_minmax(0,1fr)] md:gap-10">
            {/* El pase: lo que se muestra en la puerta. Blanco, porque el QR se lee mejor sobre blanco. */}
            <Plate className="mx-auto w-full max-w-[380px] overflow-hidden">
              <div className="flex items-center justify-between px-5 pt-4">
                <span className="display text-[12px]">Mala Costumbre</span>
                <span className={`max-w-[58%] text-right text-[13px] leading-tight font-bold ${t.status === 'valida' ? 'text-[#14703f]' : 'muted'}`}>{t.status === 'valida' ? (isDeposit ? `Válida · faltan ${money(balance)}` : size > 1 ? `Para ${remaining} de ${size}` : 'Válida') : 'Usada'}</span>
              </div>
              <div className="flex justify-center px-5 pt-4 pb-3">
                {t.status === 'usada'
                  ? <div className="grid size-[240px] place-items-center rounded-[14px] bg-black/[.04] text-center text-[15px]"><span><b className="flyer block text-[30px]">Ya entraste</b><span className="muted">{t.usedAt && dateTime(t.usedAt)}</span></span></div>
                  : secret ? <TicketQR ticketId={t.id} secret={secret} size={240} />
                  : qrStatus === 'error'
                    ? <div className="grid size-[240px] place-items-center rounded-[14px] bg-black/[.04] px-5 text-center" role="alert">
                        <span className="flex flex-col items-center gap-3 text-sm text-muted">
                          No pudimos cargar este QR.
                          <Pill type="button" tone="dark" size="sm" onClick={() => setQrAttempt((n) => n + 1)} aria-label={`Reintentar cargar el QR de ${t.holderName}`}>Reintentar</Pill>
                        </span>
                      </div>
                    : <div className="muted grid size-[240px] place-items-center rounded-[14px] bg-black/[.04] text-sm" role="status">Cargando QR…</div>}
              </div>
              {t.status === 'valida' && secret && <p className="muted px-5 pb-4 text-center text-[13px]">Es el mismo QR que te llegó por mail. Subí el brillo y mostrá esta pantalla en la puerta.</p>}
              <div className="relative h-0 border-t-2 border-dashed border-black/15" aria-hidden>
                <span className="absolute -top-3 -left-3 size-6 rounded-full bg-black" />
                <span className="absolute -top-3 -right-3 size-6 rounded-full bg-black" />
              </div>
              <div className="px-5 pt-4 pb-5">
                <p className="flyer text-[30px]">{t.holderName}</p>
                <p className="muted mt-1 text-[14px]">{[type.name, batch?.name !== type.name ? batch?.name : '', type.vip ? 'VIP' : ''].filter(Boolean).join(', ')}{t.holderDni !== '—' ? `. DNI ${t.holderDni}` : ''}</p>
                <p className="mt-3 flex items-baseline justify-between text-[15px] font-semibold"><span>Viernes 20.11</span><span>Sucht</span></p>
              </div>
            </Plate>

            <div className="flex min-w-0 flex-col gap-6">
              {size > 1 && (
                <div>
                  <p className="flyer text-[26px]">Este QR hace entrar a {size}</p>
                  <p className="mt-1 text-[16px] text-muted">{used > 0 ? `Ya entraron ${used}, quedan ${remaining}.` : 'Pueden llegar juntos o de a partes: en la puerta se escanea cada vez.'}</p>
                </div>
              )}
              {isDeposit && order && (
                <section className="rounded-[18px] border border-white/15 bg-white/[.07] p-4" aria-label="Saldo de la reserva">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-white">Mesa reservada</p>
                    <p className="num text-[14px] font-bold text-chrome">Faltan {money(balance)}</p>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-label="Pago de la mesa" aria-valuemin={0} aria-valuemax={contractTotal} aria-valuenow={paid}>
                    <div className="h-full rounded-full bg-chrome transition-[width] duration-500" style={{ width: `${paidPct}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between gap-3 text-[13px] text-muted">
                    <span>{money(paid)} abonados</span>
                    <span>{money(contractTotal)} total</span>
                  </div>
                  <p className="mt-4 text-[14px] leading-relaxed text-white/85">Tu mesa está reservada hasta {order.balanceDueAt ? deadlineText(order.balanceDueAt) : `las ${db.settings.depositDueTime ?? '04:00'}`}. Para mantenerla, completá el saldo antes de ese horario. Si el pago no se acredita, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario.</p>
                  <p className="mt-2 text-[13px] text-muted">Este QR ya está activo para ingresar. El consumo se habilita cuando completes el saldo.</p>
                </section>
              )}
              {wallet && (
                <div className="border-y border-line py-4">
                  <p className="text-[14px] text-muted">{type.kind === 'mesa' ? 'Saldo de la mesa para la barra' : 'Saldo para la barra'}</p>
                  <p className="num mt-1 text-[32px] leading-none font-extrabold [font-stretch:108%]">{money(wallet.balance)} <span className="text-[15px] font-medium text-muted">de {money(wallet.initial)}</span></p>
                  {consumos.length > 0 && <p className="mt-2 text-[14px] text-muted">{consumos.length === 1 ? '1 consumo' : `${consumos.length} consumos`}, el último {dateTime(consumos[consumos.length - 1]!.at)}</p>}
                </div>
              )}
              {t.status === 'valida' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    {canMove && splittable > 0 && <Pill size="md" onClick={() => setSplit({ lead, left: splittable })}>Repartir lugares</Pill>}
                    {canMove && <Pill size="md" tone="outline" onClick={() => setTransfer({ ticket: lead, size: remaining })}>{size > 1 ? 'Transferir el grupo' : 'Transferir'}</Pill>}
                    <Pill size="md" tone="outline" loading={mailBusy === t.id} disabled={!!mailBusy} onClick={async () => {
                      setMailBusy(t.id); const r = await api.resendTicketMail(t.id); setMailBusy(null);
                      report(r, r.ok ? `Pedimos el envío a ${r.value}. Revisá también Spam o Promociones.` : '');
                    }}>Reenviar QR por mail</Pill>
                  </div>
                  <p className="text-[14px] text-muted">
                    {canMove
                      ? `Podés ${splittable > 0 ? 'repartir o transferir' : 'transferir'} hasta el ${until}.`
                      : `Transferir y repartir cerraron ${db.settings.transferDeadlineHours} horas antes de la fiesta.${size > 1 ? ' Entran todos con este QR: en la puerta dicen cuántos son.' : ''}`}
                  </p>
                </div>
              )}
              <p className="code text-[11px] text-faint">{t.id}</p>
            </div>
          </article>
        );
      })}

      {orders.length > 0 && (
        <section aria-labelledby="compras">
          <h2 id="compras" className="flyer text-[30px]">Tus compras</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                <span className="min-w-0">
                  <span className="block text-[16px] font-semibold">{o.items.map((i) => `${i.quantity}× ${db.ticketTypes.find((t) => t.id === i.ticketTypeId)?.name}`).join(', ')}</span>
                  <span className="block text-[14px] text-muted">{dateTime(o.createdAt)}</span>
                  {o.contractTotal && o.contractTotal>o.total && <span className="mt-1 block text-[14px] text-chrome">Valor completo: {money(o.contractTotal)} · Abonado: {money(o.total+(o.balancePaid??0))} · Falta: {money(Math.max(0,o.contractTotal-o.total-(o.balancePaid??0)))}{o.status==='pagada' && o.contractTotal>o.total+(o.balancePaid??0) ? '. QR activo; consumo disponible al completar el saldo.' : ''}</span>}
                </span>
                <span className="flex items-center gap-4">
                  {o.status === 'pendiente' && o.payMethod === 'transferencia'
                    ? <PillLink size="sm" tone="outline" href={`/checkout?orden=${o.id}&estado=transferencia`}>{o.transferReportedAt ? 'En revisión' : 'Ver cómo transferir'}</PillLink>
                    : <span className={`text-[14px] font-semibold ${o.status === 'pagada' ? 'text-ok-ink' : 'text-muted'}`}>{o.status==='pagada' && o.contractTotal && o.contractTotal>o.total+(o.balancePaid??0) ? 'Reserva señada' : STATUS[o.status] ?? o.status}</span>}
                  <span className="num text-[17px] font-bold">{money(o.total + (o.balancePaid ?? 0))}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <TransferModal transfer={transfer} onClose={() => setTransfer(null)} />
      <SplitModal split={split} onClose={() => setSplit(null)} />
      <Toaster />
    </WebPage>
  );
}

/** Límite en hora argentina (la fiesta es en Castelar), sin importar la zona del celular. */
const UNTIL = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
function untilText(d: Date) {
  const p = Object.fromEntries(UNTIL.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
}

const DEPOSIT_DEADLINE = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
function deadlineText(value: string) {
  const p = Object.fromEntries(DEPOSIT_DEADLINE.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `el ${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
}

function TransferModal({ transfer, onClose }: { transfer: { ticket: Ticket; size: number } | null; onClose: () => void }) {
  const [f, setF] = useState({ name: '', dni: '', email: '' });
  const [busy, setBusy] = useState(false);
  const group = (transfer?.size ?? 1) > 1;
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!transfer) return;
    setBusy(true);
    const res = await api.transferTicket(transfer.ticket.id, f);
    setBusy(false);
    if (report(res, `${group ? 'Grupo transferido' : 'Entrada transferida'} a ${f.name}. Tu QR anterior ya no sirve.`)) { setF({ name: '', dni: '', email: '' }); onClose(); }
  }
  return (
    <Modal open={!!transfer} onClose={onClose} title={group ? 'Transferir el grupo' : 'Transferir entrada'}>
      <p className="text-sm text-muted">
        {group
          ? `Pasan los ${transfer!.size} lugares que quedan, con el saldo de consumición si tiene, a la cuenta de la otra persona y a su nombre. Tu QR deja de servir. Para pasar solo algunos lugares, usá “Repartir lugares”.`
          : 'La entrada pasa a la cuenta de la otra persona, a su nombre, y tu QR deja de servir.'}
        {' '}Le llega su QR por mail y puede entrar con DNI, sin registrarse. Revisá bien el mail antes de confirmar. Esto no se puede deshacer.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nombre y apellido"><input id="tr-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="tr-dni" className="input" inputMode="numeric" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="tr-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Pill type="submit" loading={busy} className="mt-2 w-full">{group ? 'Transferir el grupo' : 'Transferir'}</Pill>
      </form>
    </Modal>
  );
}

/** Repartir: pasar algunos lugares del grupo a otra persona, que recibe su propio QR. */
function SplitModal({ split, onClose }: { split: { lead: Ticket; left: number } | null; onClose: () => void }) {
  const [f, setF] = useState({ name: '', dni: '', email: '', count: 1 });
  const [busy, setBusy] = useState(false);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!split) return;
    setBusy(true);
    const res = await sales.splitPass(split.lead.id, f.count, f);
    setBusy(false);
    if (report(res, `Listo: ${f.count === 1 ? '1 lugar pasó' : `${f.count} lugares pasaron`} a ${f.name}, con su propio QR.`)) { setF({ name: '', dni: '', email: '', count: 1 }); onClose(); }
  }
  return (
    <Modal open={!!split} onClose={onClose} title="Repartir lugares">
      <p className="text-sm text-muted">Si alguien del grupo llega por su cuenta, pasale sus lugares: recibe su propio QR por mail y puede entrar con DNI, sin registrarse. Si tiene cuenta, también lo ve en Mis entradas. Revisá bien el mail antes de confirmar. El saldo de consumición queda en tu QR.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="¿Cuántos lugares?" hint={`Podés repartir hasta ${split?.left ?? 0}.`}>
          <input id="sp-count" className="input num" type="number" inputMode="numeric" min={1} max={split?.left ?? 1} value={f.count} onChange={(e) => setF({ ...f, count: Math.max(1, Math.min(split?.left ?? 1, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label="Nombre y apellido de quien los recibe"><input id="sp-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="DNI"><input id="sp-dni" className="input" inputMode="numeric" required value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
          <Field label="Mail"><input id="sp-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Pill type="submit" loading={busy} className="mt-2 w-full">Repartir</Pill>
      </form>
    </Modal>
  );
}

/** Esqueleto con la forma de la entrada (talón con QR + datos): sin saltos al cargar. */
function AccountSkeleton() {
  return (
    <WebPage wide>
      <SkeletonGroup label="Cargando tus entradas" className="flex flex-col gap-10">
        <Skeleton className="h-14 w-72" />
        <Skeleton className="h-[520px] w-full max-w-[380px] rounded-[18px]" />
      </SkeletonGroup>
    </WebPage>
  );
}

export default withBoundary(MyAccount, 'web:mi-cuenta');
