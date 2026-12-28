import { useEffect, useState } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { sales } from '@/lib/data/supabase/sales';
import { extraText } from '@/lib/domain/extraText';
import type { TicketType } from '@/lib/domain/types';
import { money } from '@/lib/domain/money';
import { clearCart } from '@/lib/data/cart';
import type { OrderStatusInfo } from '@/lib/data/api';
import { usePublicIdentity } from './publicIdentity';
import { ChapterRail, Flyer, Moment, Pill, PillLink, Plate, WebPage } from './ui';
import { InviteFriends } from './InviteFriends';
import { LoadingGlyph } from '@/components/ui/LoadingState';

/** Troquel del talón: línea punteada con dos medias lunas. */
export function Perforation() {
  return (
    <div className="relative h-0 border-t-2 border-dashed border-black/15" aria-hidden>
      <span className="absolute -top-3 -left-3 size-6 rounded-full bg-black" />
      <span className="absolute -top-3 -right-3 size-6 rounded-full bg-black" />
    </div>
  );
}
/** Vuelta de Mercado Pago: se espera la confirmación del servidor (no la de la URL). */
export const CONFIRMED_KEY = 'mc-confirmadas';
export const markConfirmed = (id: string) => { try { sessionStorage.setItem(CONFIRMED_KEY, JSON.stringify([...new Set([id, ...(JSON.parse(sessionStorage.getItem(CONFIRMED_KEY) || '[]') as string[])])].slice(0, 10))); } catch { /* sin almacenamiento */ } };
/** Compra de solo adicionales: el resultado no puede decir "Estás adentro". Se anota en este navegador antes de ir a pagar. */
const EXTRAS_ONLY_KEY = 'mc-solo-adicionales';
export const markExtrasOnly = (id: string, types: TicketType[]) => { try { localStorage.setItem(EXTRAS_ONLY_KEY, JSON.stringify({ id, use: [...new Set(types.map((t) => extraText(t).use))] })); } catch { /* sin almacenamiento */ } };
const extrasOnly = (id: string): string | null => { try { const v = JSON.parse(localStorage.getItem(EXTRAS_ONLY_KEY) ?? 'null'); return v?.id === id ? (v.use as string[]).join(' y ') : null; } catch { return null; } };
export function PaymentResult({ orderId, reported }: { orderId: string; reported: string | null }) {
  const { contactEmail } = usePublicIdentity();
  const { user, ready } = useSession();
  // Ni la URL de MP ni el caché de la pestaña prueban el estado actual o el saldo.
  const [state, setState] = useState<'esperando' | 'pagada' | 'fallo' | 'demora' | 'transferencia'>('esperando');
  const [email, setEmail] = useState('');
  const [info, setInfo] = useState<OrderStatusInfo | null>(null);
  const only = extrasOnly(orderId);
  const free = reported === 'gratis' || info?.payMethod === 'gratis';
  useEffect(() => {
    if ((state !== 'esperando' && state !== 'transferencia') || !ready || !user) return;
    let tries = 0;
    let stop = false;
    async function poll() {
      if (stop) return;
      tries++;
      const res = await api.orderStatus(orderId);
      if (res.ok) {
        setEmail(res.value.buyerEmail);
        setInfo(res.value);
        if (res.value.status === 'pagada') { clearCart(); markConfirmed(orderId); setState('pagada'); return; }
        if (['expirada', 'anulada', 'reembolsada'].includes(res.value.status)) { setState('fallo'); return; }
        // Transferencia: espera a que un dueño la confirme (puede tardar), sin límite de intentos.
        if (res.value.payMethod === 'transferencia') { setState('transferencia'); setTimeout(poll, 10000); return; }
      }
      if (tries >= 45) { setState('demora'); return; }
      setTimeout(poll, 2000);
    }
    void poll();
    return () => { stop = true; };
  }, [orderId, state === 'esperando' || state === 'transferencia', ready, user]);  // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'transferencia' && info) return <TransferPending orderId={orderId} info={info} onReported={(at) => setInfo({ ...info, transferReportedAt: at })} />;

  const frame = (step: number, body: React.ReactNode) => (
    <WebPage>
      <ChapterRail items={['Tus datos', 'Pago', 'Listo']} current={step} label="Pasos de la compra" />
      <Moment className="mt-10">{body}</Moment>
    </WebPage>
  );

  // Volvió de Mercado Pago sin sesión (otro navegador o el navegador interno de MP): pedir ingresar.
  if (state === 'esperando' && ready && !user)
    return frame(1, <>
      <Flyer size="md">Ingresá para ver tu compra</Flyer>
      <p className="text-muted">{reported === 'aprobado' ? 'Mercado Pago aprobó tu pago. ' : ''}Ingresá con la cuenta con la que compraste y vas a ver tus entradas. No vuelvas a pagar.</p>
      <PillLink href={`/login?next=${encodeURIComponent(`/checkout?orden=${orderId}`)}`} className="w-full">Ingresar</PillLink>
    </>);

  if (state === 'pagada')
    return frame(2, <>
      <Flyer size="xl">{info?.contractTotal && info.contractTotal>info.total+(info.balancePaid??0) ? <>Reserva<br />confirmada</> : only ? <>Ya es<br />tuyo</> : <>Estás<br />adentro</>}</Flyer>
      <p className="text-[17px] text-white/85">
        {info?.contractTotal && info.contractTotal>info.total+(info.balancePaid??0) ? <>Recibimos tu seña de {money(info.total)}. Quedan {money(info.contractTotal-info.total-(info.balancePaid??0))} por completar. Tu QR ya está activo y la mesa queda reservada hasta {info.balanceDueAt ? paymentDeadlineText(info.balanceDueAt) : 'las 04:00'}. Si el saldo no se acredita, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario. El consumo se habilita al completar el pago.</> : free && !only ? 'Tu QR gratis ya está en tu cuenta y se envía por mail. Vale para entrar hasta la hora que dice la entrada.'
          : only ? <>{free ? '' : 'Pago aprobado. '}Ya está en tu cuenta con su QR: mostralo {only}.{email ? <> También va a <b className="text-white">{email}</b>.</> : ''} No es una entrada: para la fiesta necesitás la tuya aparte.</>
          : <>Pago aprobado. Tus entradas ya están en tu cuenta, con su QR para entrar.{email ? <> También se envían con su QR a <b className="text-white">{email}</b>. Podés entrar con el QR del mail y tu DNI.</> : ''}</>}
      </p>
      <PillLink href="/mi-cuenta" className="w-full">Ver mis entradas</PillLink>
      <InviteFriends />
    </>);
  if (state === 'fallo')
    return frame(1, <>
      <Flyer size="md">{info?.mpPaid ? 'Recibimos tu pago, pero no pudimos darte la entrada' : 'El pago no se completó'}</Flyer>
      <p className="text-muted">{info?.mpPaid
        ? `Mercado Pago aprobó tu pago, pero el lugar ya no estaba disponible. Te lo devolvemos${info.shortCode ? ` (código ${info.shortCode})` : ''}: no vuelvas a pagar. Si en unos días no lo ves, escribinos${contactEmail ? ` a ${contactEmail}` : ''}.`
        : info?.payMethod === 'transferencia'
        ? 'La reserva venció o no pudimos confirmar la transferencia. Si ya transferiste, escribinos con tu código y lo resolvemos.'
        : 'No se te cobró nada y el lugar se liberó. Podés intentar de nuevo, con otra tarjeta o medio de pago.'}</p>
      {!info?.mpPaid && <PillLink href="/checkout" className="w-full">Intentar de nuevo</PillLink>}
    </>);
  if (state === 'demora')
    return frame(1, <>
      <Flyer size="md">Esperando a Mercado Pago</Flyer>
      <p className="text-muted">Mercado Pago todavía no nos confirmó el pago. Apenas lo haga, tus entradas aparecen en tu cuenta. No vuelvas a pagar.</p>
      <PillLink href="/mi-cuenta" className="w-full">Ir a mis entradas</PillLink>
    </>);
  return frame(1, <div className="flex flex-col items-center gap-4" aria-busy="true">
    <LoadingGlyph className="size-12" />
    <Flyer size="md">Confirmando tu pago</Flyer>
    <p role="status" className="text-muted">Estamos esperando la confirmación de Mercado Pago. No cierres esta pantalla ni vuelvas a pagar.</p>
  </div>);
}
export const PAYMENT_DEADLINE = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
export const paymentDeadlineText = (value: string) => {
  const p = Object.fromEntries(PAYMENT_DEADLINE.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `el ${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
};
/** Transferencia: alias, monto exacto y código para el concepto; el comprador avisa cuando transfirió. */
export function TransferPending({ orderId, info, onReported }: { orderId: string; info: OrderStatusInfo; onReported: (at: string) => void }) {
  const db = useDB();
  const s = db.settings;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const until = info.reservedUntil ? new Date(info.reservedUntil) : null;
  const copy = (text: string, what: string) => { void navigator.clipboard?.writeText(text).then(() => setMsg(`${what} copiado.`)).catch(() => setMsg('')); };
  async function report() {
    setBusy(true);
    const r = await sales.reportTransfer(orderId);
    setBusy(false);
    if (r.ok) onReported(new Date().toISOString()); else setMsg(r.error);
  }
  const row = (label: string, value: string, copyable?: string) => (
    <div className="flex items-center justify-between gap-3 border-b border-black/10 px-5 py-3.5 last:border-0">
      <span className="min-w-0"><span className="muted block text-[13px]">{label}</span><b className="num block truncate text-[19px]">{value}</b></span>
      {copyable && <Pill tone="dark" size="head" className="shrink-0" aria-label={`Copiar ${label}`} onClick={() => copy(copyable, label)}>Copiar</Pill>}
    </div>
  );
  return (
    <WebPage>
      <ChapterRail items={['Tus datos', 'Pago', 'Listo']} current={1} label="Pasos de la compra" />
      <div className="mt-8 flex flex-col gap-5">
        <Flyer size="lg">{info.transferReportedAt ? 'Estamos revisando tu transferencia' : 'Transferí para confirmar'}</Flyer>
        <p className="text-[17px] text-white/85">
          {info.transferReportedAt
            ? 'Apenas veamos la plata en la cuenta, tu compra aparece en Mis entradas. No hace falta que hagas nada más.'
            : <>Tu lugar está reservado{until ? <> hasta el <b className="text-white">{until.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })}</b></> : ''}. Transferí el monto exacto y poné el código en el concepto.</>}
        </p>
        <p className="rounded-[14px] bg-white/[.07] px-4 py-3 text-[15px] text-white/85"><b className="text-white">Desde tu cuenta de Mercado Pago, tu QR llega solo en pocos minutos.</b> Desde otro banco o billetera lo confirmamos nosotros apenas veamos la plata.
        </p>
        <Plate>
          {row('Alias', s.transferAlias ?? '', s.transferAlias)}
          {s.transferHolder && row('Titular', s.transferHolder)}
          {s.transferCbu && row('CBU / CVU', s.transferCbu, s.transferCbu)}
          {row('Monto exacto', money(info.total), String(info.total))}
          {info.shortCode && row('Código para el concepto', info.shortCode, info.shortCode)}
        </Plate>
        {msg && <p role="status" className="text-center text-[14px] text-muted">{msg}</p>}
        {!info.transferReportedAt && <Pill loading={busy} onClick={report} className="w-full">Ya transferí</Pill>}
        <PillLink href="/mi-cuenta" tone="outline" className="w-full">Ir a mis entradas</PillLink>
      </div>
    </WebPage>
  );
}

