import { withBoundary } from '@/lib/monitoring';
import { roomFor, useEventOffer } from '@/lib/data/supabase/eventOffer';
import { eventEnded } from '@/config/supabase';
import { Fragment, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { auth } from '@/lib/data/auth';
import { useBackToClose } from '@/lib/hooks/navigation';
import { CodeStep } from './CodeStep';
import { Turnstile, useTurnstile } from './Turnstile';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { flyerDate } from './NightPicker';
import { activeBatch, available, purchaseLimit, isSellable, sellableTypes, unitFee, unitPrice } from '@/lib/domain/batches';
import { choiceLimit, isExtra, usedUp } from '@/lib/domain/extras';
import { choiceLines, choiceTotal, toOrderItems, type Picks } from '@/lib/domain/choices';
import { AddExtras, ChoiceSections, choiceId, extrasUse } from './Extras';
import { sales } from '@/lib/data/supabase/sales';
import { VibePicker, type Vibe } from './VibePicker';
import { money } from '@/lib/domain/money';
import { birthDateIssue, dniIssue, emailIssue, maskDate, nameIssue, normalizeDni, parseBirthDate } from '@/lib/domain/validation';
import { clearCart, clearRef, getCart, getPicks, rememberPendingOrder, getRef, importCheckoutLink, setCart, setPicks, type Cart } from '@/lib/data/cart';
import { Field } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { usePublicIdentity } from './publicIdentity';
import { ChapterRail, Check, ChoiceRow, Flyer, Moment, Pill, PillLink, Plate, WebPage, pillClass } from './ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { LoadingState } from '@/components/ui/LoadingState';
import { salesLinks, type SalesLinkPreview } from '@/lib/data/supabase/salesLinks';
import { isResumable, PendingPurchase } from './PendingPurchase';
import { usePromoterPublic } from './usePromoterPublic';
import { markExtrasOnly, Perforation, PaymentResult } from './CheckoutResult';

/**
 * Compra (Baymard / NN/g): pasos visibles, pocos campos, errores al lado del campo,
 * el total siempre a la vista. Plan 14: se paga con Mercado Pago o por transferencia
 * (nunca efectivo); los QR gratis salen sin pago. Precio, cupo y aforo los decide el servidor.
 * Sin sesión se compra igual (decisión 028): los mismos datos, un código por mail y sigue sola. La cuenta queda creada.
 */
type Key = 'name' | 'dni' | 'birth' | 'email';

/** 120 → "2 horas", 60 → "1 hora", 45 → "45 minutos". */

function CheckoutApp() {
  const [params, setParams] = useState<URLSearchParams | null>(null);
  useEffect(() => { setParams(new URLSearchParams(location.search)); }, []);
  if (!params) return <CheckoutSkeleton />;
  const orderId = params.get('orden');
  return orderId ? <PaymentResult orderId={orderId} reported={params.get('estado')} /> : <CheckoutForm />;
}

/** Esqueleto con la forma final (sin saltos ni "No elegiste entradas" mientras carga: plan 13 · A.1.1). */
export function CheckoutSkeleton() {
  return (
    <WebPage wide>
      <SkeletonGroup label="Cargando tu compra…">
        <LoadingState label="Cargando tu compra…" detail="Revisando las entradas y el total actual." />
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Skeleton className="h-[560px] rounded-[18px]" />
          <Skeleton className="hidden h-72 rounded-[18px] lg:block" />
        </div>
      </SkeletonGroup>
    </WebPage>
  );
}

function CheckoutForm() {
  const { name: brandName } = usePublicIdentity();
  const db = useDB();
  const load = useLoadState();
  const { user, ready, roles } = useSession();
  const [cart, setCartState] = useState<Cart>({});
  const [f, setF] = useState({ name: '', dni: '', birth: '', email: '', code: '', coupon: '', terms: false, news: false });
  const bots = useTurnstile();
  // Compra sin sesión: el paso del código y lo que la persona vio al pedirlo (si algo cambió, no se paga solo).
  const [codeStep, setCodeStep] = useState(false);
  // Si tocó atrás mientras se confirmaba, entra igual pero la compra no sigue sola.
  const left = useRef(false);
  const leaveCode = () => { left.current = true; setCodeStep(false); };
  useBackToClose(codeStep, leaveCode);
  const [notice, setNotice] = useState('');
  const resume = useRef<string | null>(null);
  // Novedades: a quien ya aceptó no se le pregunta de nuevo.
  const [askNews, setAskNews] = useState(true);
  // La transferencia va primero y elegida (no tiene comisión). Si la persona elige otra cosa, se respeta.
  const [picked, setMethod] = useState<'mp' | 'transferencia' | null>(null);
  // Al pasar de transferencia a tarjeta se ofrece una vez más la transferencia (un toque de más, honesto: nada se traba).
  const [cardAsk, setCardAsk] = useState(false);
  const [picks, setPicksState] = useState<Picks>({});
  const [tried, setTried] = useState(false);
  const [vibe, setVibe] = useState<Vibe | null>(null);
  const [lockedRef, setLockedRef] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // El total (sin cupón) que el servidor rechazó por viejo: cuando llega el nuevo, el aviso dice cuánto es ahora.
  const [staleTotal, setStaleTotal] = useState<number | null>(null);
  const [linkError, setLinkError] = useState('');
  const [reservation, setReservation] = useState<SalesLinkPreview | null>(null);
  const [reservationLoading, setReservationLoading] = useState(() => !!new URLSearchParams(location.search).get('reserva'));
  useEffect(() => {
    const token = new URLSearchParams(location.search).get('reserva');
    if (!token) return;
    let active = true;
    void salesLinks.preview(token).then((r) => {
      if (!active) return;
      if (r.ok) {
        setReservation(r.value);
        setCartState(Object.fromEntries(r.value.items.map((i) => [i.ticketTypeId,i.quantity])));
        setLockedRef(true);
        setF((f) => ({ ...f, code: r.value.promoterCode.toUpperCase(), coupon: '' }));
      } else setLinkError(r.error);
      setReservationLoading(false);
    });
    return () => { active=false; };
  }, []);

  // Si vino por el link de una pública, su código queda puesto y no se cambia (plan 14 · §4.1).
  useEffect(() => { const shared = importCheckoutLink(); setLinkError(shared.error ?? ''); const ref = getRef(); setCartState(getCart()); setPicksState(getPicks()); setLockedRef(!!ref); setF((x) => ({ ...x, code: (ref ?? '').toUpperCase() })); }, []);
  useEffect(() => {
    if (user) setF((x) => ({ ...x, name: x.name || user.name, dni: x.dni || user.dni, email: x.email || user.email }));
  }, [user]);
  useEffect(() => { if (user) void auth.news().then((on) => setAskNews(on === false)); }, [user?.id]);

  const offer = useEventOffer(db.event.id, !!reservation || roles.some((role) => role !== 'cliente'), db.batches);
  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([typeId, q]) => {
    const t = db.ticketTypes.find((x) => x.id === typeId && (reservation ? !x.archivedAt && x.sellable !== false : isSellable(x)));
    const current = offer?.get(typeId);
    const local = t && (current ? db.batches.find((b) => b.id === current.batchId) : activeBatch(db, t.id));
    const b = local && current ? { ...local, price: current.price, serviceFee: current.fee } : local;
    return t && b ? { t, b, q } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [cart, db, reservation, offer]);
  // Lo que se elige con cada entrada (decisión 023): se suma al total solo si se paga aparte.
  const choices = useMemo(() => choiceLines(db, items, picks), [db, items, picks]);
  const chosen = choiceTotal(choices);
  const missing = choices.find((l) => l.missing > 0);
  const choose = (p: Picks) => { setPicksState(p); setPicks(p); setError(''); };
  const fees = items.reduce((a, i) => a + unitFee(i.b) * i.q, chosen.fees);
  const subtotal = items.reduce((a, i) => a + unitPrice(i.b) * i.q, chosen.price);
  const fullTotal = subtotal + fees;
  // El cupón se consulta al servidor (misma cuenta que al pagar) para mostrar el total real antes de pagar.
  const [couponInfo, setCouponInfo] = useState<{ code: string; ok: boolean; discount: number; unknown?: boolean } | null>(null);
  useEffect(() => {
    const code = f.coupon.trim();
    if (!code || reservation || !user) { setCouponInfo(null); return; }
    let live = true;
    const id = setTimeout(async () => {
      const r = await sales.couponPreview(code, subtotal);
      if (live) setCouponInfo(r.ok ? { code, ok: !!r.value.ok, discount: r.value.discount ?? 0 } : { code, ok: false, discount: 0, unknown: true });
    }, 500);
    return () => { live = false; clearTimeout(id); };
  }, [f.coupon, subtotal, reservation, user]);
  const couponOk = couponInfo?.code === f.coupon.trim() && couponInfo.ok ? couponInfo : null;
  const discount = couponOk?.discount ?? 0;
  const total = reservation?.payNow ?? Math.max(fullTotal - discount, 0);
  const allFree = items.length > 0 && items.every((i) => i.b.free) && fullTotal === 0;
  const transferOn = !!db.settings.transferAlias;
  const method: 'mp' | 'transferencia' = transferOn ? picked ?? 'transferencia' : 'mp';
  const { name: promoterName, invalid: invalidPromoter } = usePromoterPublic(f.code);
  // Un link de seña se cobra aunque la pública ya no venda (el servidor no lo atribuye): no se bloquea.
  const codeBlocked = invalidPromoter && !reservation;
  const removeCodeClass = 'inline-flex min-h-11 cursor-pointer items-center text-white underline underline-offset-4';
  function removeCode() {
    clearRef(); setLockedRef(false); setF((x) => ({ ...x, code: '' }));
    if (reservation) { setReservation(null); setLinkError('Elegí nuevamente tus entradas para continuar sin el código de esta reserva.'); }
  }
  const count = items.reduce((a, i) => a + i.q, 0);
  // Volvió de Mercado Pago sin pagar: su compra anterior sigue reservando lugar y cupón hasta que venza.
  const pendingMine = user ? db.orders.filter((o) => o.buyerId === user.id && isResumable(o)) : [];
  // Cada cantidad se mira contando el resto de la compra: el stock de un adicional y los lugares de la fiesta son uno solo.
  const maxOf = (i: (typeof items)[number]) => {
    const others = items.filter((x) => x.t.id !== i.t.id);
    return Math.min(offer?.get(i.t.id)?.maxUnits ?? purchaseLimit(i.t, i.b, roles.includes('owner')), choiceLimit(db, i.t, others), roomFor(offer, i.t, others));
  };
  const tooMany = items.find((i) => !Number.isInteger(i.q) || i.q > maxOf(i));
  const gone = Object.entries(cart).some(([id, q]) => q > 0 && !items.some((i) => i.t.id === id));
  const unavailable = (!!reservation && reservation.total!==fullTotal) || gone || !!tooMany;
  const short = usedUp(db, items);
  const why = short && short.taken > short.stock ? `${short.stock === 1 ? 'Queda 1' : `Quedan ${short.stock}`} de ${short.name} y tu compra lleva ${short.taken}. Bajá la cantidad antes de pagar.`
    : tooMany && maxOf(tooMany) > 0 && !gone ? `De ${tooMany.t.name} podés llevar hasta ${maxOf(tooMany)} en esta compra. Bajá la cantidad antes de pagar.`
    : 'Alguna entrada del carrito ya no está disponible en esa cantidad. Elegí nuevamente antes de pagar.';
  // Igual que el servidor: en pausa o borrador el equipo puede probar la compra; un evento finalizado no vende a nadie.
  const saleClosed = (!!db.event.id && eventEnded(db.event.date, Date.now(), db.event.endsAt)) || db.event.status === 'finalizado' || (db.event.status === 'pausada' && !roles.some((r) => r !== 'cliente'));
  // Plan 14 §3: cada producto comprado es un solo QR para todas sus personas.
  const groupOf = (i: (typeof items)[number]) => (i.t.groupPass !== false ? i.q * Math.max(1, i.t.peoplePerUnit) : 1);
  const anyGroup = items.some((i) => !isExtra(i.t) && groupOf(i) > 1);
  const looseExtras = items.filter((i) => isExtra(i.t)).map((i) => i.t);
  const onlyExtras = looseExtras.length > 0 && looseExtras.length === items.length;
  // Todos los adicionales de la compra, sueltos o elegidos: cada uno va con su QR.
  const allExtras = [...new Map([...looseExtras, ...choices.flatMap((l) => l.options.filter((o) => l.picked[o.t.id]).map((o) => o.t))].map((t) => [t.id, t])).values()];
  const addable = reservation || saleClosed ? [] : sellableTypes(db).filter(isExtra).flatMap((t) => {
    const b = activeBatch(db, t.id);
    const chosen = choices.reduce((a, l) => a + (l.picked[t.id] ?? 0), 0);
    return b ? [{ t, b, q: cart[t.id] ?? 0, left: Math.min(available(b) - chosen, choiceLimit(db, t, items.filter((i) => i.t.id !== t.id))), max: offer?.get(t.id)?.maxUnits ?? purchaseLimit(t, b, roles.includes('owner')) }] : [];
  });
  function changeExtra(id: string, q: number) { const next = { ...cart, [id]: q }; setCartState(next); setCart(next); setError(''); }

  const issues: Record<Key, string> = { name: nameIssue(f.name), dni: dniIssue(f.dni), birth: user ? '' : birthDateIssue(f.birth, new Date(db.event.date)), email: emailIssue(f.email) };
  // Lo que la persona aceptó pagar: si al confirmar el mail es distinto, lo revisa ella.
  const seen = JSON.stringify([toOrderItems(items, choices), total, method]);
  const err = (k: Key) => (touched[k] ? issues[k] : '');

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (busy || linkError || unavailable || saleClosed || codeBlocked) return;
    setError(''); setStaleTotal(null); setNotice('');
    setTouched({ name: true, dni: true, birth: true, email: true });
    setTried(true);
    if (missing) { const el = document.getElementById(choiceId(missing)); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    const bad = (Object.keys(issues) as Key[]).find((k) => issues[k]);
    if (bad) return document.getElementById(`co-${bad}`)?.focus();
    if (!f.terms) { document.getElementById('co-terms')?.focus(); return setError('Para seguir, aceptá los términos y la política de privacidad.'); }
    if (user) return pay();
    setBusy(true);
    try { await sendCode(bots.take()); left.current = false; setCodeStep(true); }
    catch (err) { setError(err instanceof Error ? err.message : 'No pudimos mandarte el código. Probá de nuevo.'); }
    setBusy(false);
  }
  async function sendCode(captchaToken?: string) {
    return auth.sendCode(f.email, { person: { name: f.name, dni: normalizeDni(f.dni), birthDate: parseBirthDate(f.birth)!, news: f.news }, captchaToken });
  }
  async function pay() {
    setBusy(true);
    if (f.news && askNews) void auth.setNews(true);
    let res: Awaited<ReturnType<typeof api.startCheckout>>;
    try { res = await api.startCheckout({
      items: toOrderItems(items, choices),
      buyer: { name: f.name.trim(), dni: normalizeDni(f.dni), email: f.email.trim() },
      promoterCode: f.code.trim() || undefined,
      couponCode: f.coupon.trim() || undefined,
      method: allFree ? undefined : method,
      vibe: vibe ?? undefined,
      salesLinkToken: reservation?.token,
      expectedTotal: total,
    }); } catch { setBusy(false); setError('No pudimos conectar. Revisá tu señal y probá de nuevo: no se te cobró nada.'); return; }
    if (!res.ok) {
      setBusy(false);
      // Rechazo seguro de la base (no quedó ninguna orden): precios y lugares cambiaron con la compra abierta. Se traen ya, sin esperar
      // los 30 s de `useEventOffer`. Ante un corte o un error de Mercado Pago no: la orden pudo quedar reservada y se recupera
      // reintentando el mismo pedido. En un link de reserva o seña el aviso del servidor ya dice qué hacer.
      const priceChanged = /cambió el total/i.test(res.error);
      if (!reservation && (priceChanged || /agotada|^(no )?quedan /i.test(res.error))) load.retry();
      // La pública a la que llegó por link dejó de vender: el código queda fijo 7 días y no se podía sacar. Se suelta y puede seguir sin código.
      // MC101: código de pública no disponible (docs/errores.md). El texto queda de respaldo para respuestas viejas.
      if (f.code && ((!res.ok && res.code === 'MC101') || /ventas deshabilitadas|continuar sin c[oó]digo/i.test(res.error))) {
        clearRef(); setLockedRef(false); setF((x) => ({ ...x, code: '' }));
        setError('Ese código de pública ya no está activo. Lo sacamos: tocá de nuevo el botón para seguir sin código, o escribí otro.');
        return;
      }
      if (priceChanged) setStaleTotal(fullTotal);
      setError(res.error);
      return;
    }
    const r = res.value;
    if (onlyExtras) markExtrasOnly(r.orderId, looseExtras);
    if (r.initPoint) { rememberPendingOrder(r.orderId); location.href = r.initPoint; return; }   // Mercado Pago
    clearCart();
    location.replace(`/checkout?orden=${r.orderId}&estado=${r.free ? 'gratis' : 'transferencia'}`);
  }

  // Confirmó el mail: con la cuenta y los precios ya cargados, la compra sigue sola solo si es la misma que aceptó.
  useEffect(() => {
    if (resume.current === null || !user || !ready || !load.ready) return;
    const same = resume.current === seen;
    resume.current = null;
    if (same && !missing && !linkError && !unavailable && !saleClosed && !codeBlocked && !pendingMine.length && !f.coupon.trim()) void pay();
    else setNotice(pendingMine.length ? 'Ya confirmamos tu mail. Tenés una compra sin terminar: mirala antes de seguir.' : 'Ya confirmamos tu mail. Revisá el total y tocá el botón para seguir.');
  });

  useEffect(() => { if (error) document.getElementById('co-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [error]);

  // Volver desde Mercado Pago con el botón atrás (caché del navegador): el botón no queda trabado.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  if (!ready || reservationLoading || (!load.ready && !load.error)) return <CheckoutSkeleton />;
  if (!load.ready)
    return (
      <WebPage><Moment>
        <Flyer size="md">No pudimos cargar las entradas</Flyer>
        <p role="alert" className="text-muted">{load.error} Tu elección sigue guardada.</p>
        <Pill onClick={load.retry} className="w-full">Reintentar</Pill>
      </Moment></WebPage>
    );

  if (linkError || unavailable || saleClosed)
    return <WebPage><Moment className="min-h-[55dvh] justify-center">
      <Flyer size="md">Revisá tu selección</Flyer>
      <p role="alert" className="text-muted">{linkError || (saleClosed ? 'La venta está cerrada por ahora.' : why)}</p>
      <PillLink href="/#entradas" className="w-full">Elegir entradas</PillLink>
      <Pill tone="outline" className="w-full" onClick={() => { clearCart(); location.href = '/#entradas'; }}>Vaciar carrito</Pill>
    </Moment></WebPage>;

  if (!count)
    return (
      <WebPage><Moment className="min-h-[55dvh] justify-center">
        <Flyer size="lg">Todavía no elegiste nada</Flyer>
        <p className="text-muted">Elegí tus entradas en la portada y volvé acá para pagar.</p>
        <PillLink href="/#entradas" className="w-full">Elegir entradas</PillLink>
      </Moment></WebPage>
    );

  // La compra como talón: lo que llevás y el total, en la placa blanca (a la derecha en la compu, arriba en el celular).
  const stub = (
    <Plate className="overflow-hidden">
      <div className="px-5 pt-5 pb-4">
        {brandName && <p className="display text-[12px]">{brandName}</p>}
        <p className="flyer mt-1 text-[30px]">{flyerDate(db.event.date)} {db.event.venue}</p>
      </div>
      <Perforation />
      <ul className="px-5 pt-3">
        {items.map((i) => (
          <Fragment key={i.t.id}>
            <li className="flex items-baseline justify-between gap-3 py-1.5 text-[15px]">
              <span className="min-w-0"><b className="num">{i.q}×</b> {i.b.free ? 'QR gratis' : i.t.name}{groupOf(i) > 1 && <span className="muted">, un QR para {groupOf(i)}</span>}</span>
              <span className="num shrink-0">{i.b.free ? 'Gratis' : money(unitPrice(i.b) * i.q)}</span>
            </li>
            {/* Lo que lleva cada entrada va pegado a ella: así se entiende de dónde sale cada línea. */}
            {choices.filter((l) => l.type.id === i.t.id).map((l) => (
              <Fragment key={l.rule.id}>
                {l.options.filter((o) => l.picked[o.t.id]).map((o) => (
                  <li key={o.t.id} className="muted flex items-baseline justify-between gap-3 py-1.5 pl-4 text-[15px]">
                    <span className="min-w-0"><b className="num">{l.picked[o.t.id]}×</b> {o.t.name}</span>
                    <span className="num shrink-0">{l.rule.included ? 'Incluido' : money((o.b ? unitPrice(o.b) : 0) * l.picked[o.t.id]!)}</span>
                  </li>
                ))}
                {l.missing > 0 && <li className="py-1.5 pl-4 text-[15px] font-semibold">Te falta elegir{l.need > 1 ? ` ${l.missing}` : ''}: {l.rule.title}</li>}
              </Fragment>
            ))}
          </Fragment>
        ))}
        {fees > 0 && <li className="muted flex justify-between py-1.5 text-[15px]"><span>Cargo de servicio</span><span className="num">{money(fees)}</span></li>}
        {discount > 0 && <li className="flex justify-between py-1.5 text-[15px] font-semibold"><span>Cupón {couponOk!.code}</span><span className="num">−{money(discount)}</span></li>}
      </ul>
      {reservation && reservation.balance>0 && <div className="mx-5 mt-3 rounded-xl bg-black/5 p-3 text-[14px]"><p>Valor completo: <b>{money(reservation.total)}</b></p><p>Saldo después de esta seña: <b>{money(reservation.balance)}</b></p><p className="mt-2">El QR se habilita al confirmar la seña. La mesa queda reservada hasta las {db.settings.depositDueTime ?? '04:00'}; si el saldo no se acredita, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario. El consumo se habilita al completar el pago.</p></div>}
      <div className="mx-5 mt-2 flex items-baseline justify-between border-t border-black/10 pt-3 pb-5">
        <span className="text-[15px] font-semibold">{reservation?.balance ? 'Seña a pagar ahora' : missing && !missing.rule.included ? 'Total hasta ahora' : 'Total'}</span>
        <span className="num text-[30px] leading-none font-extrabold [font-stretch:108%]">{allFree ? 'Gratis' : money(total)}</span>
      </div>
      {allExtras.length > 0 && <p className="mx-5 mb-4 rounded-xl bg-black/5 p-3 text-[14px]">{onlyExtras ? <><b>Esta compra no incluye la entrada a la fiesta.</b> Si todavía no tenés la tuya, <a href="/#entradas" className="underline underline-offset-4">sumala antes de pagar</a>.</> : `${extrasUse(allExtras)} En la puerta mostrás el de tu entrada.`}</p>}
      {anyGroup && <p className="muted px-5 pb-4 text-[13px]">En la puerta dicen cuántos entran. Si llegan por separado, lo repartís desde “Mis entradas”.</p>}
      {f.coupon.trim() && !reservation && <p className="muted px-5 pb-4 text-[13px]">{!user ? 'El cupón se revisa cuando confirmes tu mail: antes de pagar vas a ver el total con el descuento.' : couponOk ? `Cupón ${couponOk.code}: −${money(couponOk.discount)} ya descontados del total.` : couponInfo?.code === f.coupon.trim() ? (couponInfo.unknown ? 'No pudimos revisar el cupón ahora: se valida al pagar.' : 'Ese cupón no es válido o ya se usó: se va a rechazar al pagar.') : 'Revisando el cupón…'}</p>}
    </Plate>
  );

  return (
    <WebPage wide>
      <div className="max-w-md"><ChapterRail items={['Tus datos', 'Pago', 'Listo']} current={0} label="Pasos de la compra" /></div>
      {/* Quitar el código no es una acción principal: solo se destaca cuando el código no sirve. */}
      {(promoterName || codeBlocked) && <div className="mt-6">
        {promoterName && <p className="text-[15px] text-muted">De parte de {promoterName}.</p>}
        {codeBlocked && <p role="alert" className="text-[15px] text-bad-ink">Ese código no existe o no está activo. Podés continuar sin código. <button type="button" onClick={removeCode} className={removeCodeClass}>Quitar código</button></p>}
      </div>}
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="min-w-0">
          <Flyer size="lg">{allFree ? 'Tu QR gratis' : 'Tu compra'}</Flyer>
          {/* Varias fechas: que nadie compre la noche equivocada. */}
          <p className="flyer mt-2 text-[24px] text-chrome">Para el {flyerDate(db.event.date)} · {db.event.venue}</p>
          <div className="mt-6 lg:hidden">{stub}</div>
          {!codeStep && <><ChoiceSections lines={choices} picks={picks} onChange={choose} tried={tried} />
          <AddExtras rows={addable} onChange={changeExtra} /></>}

          {codeStep ? (
            <div className="mt-8">
              <CodeStep email={f.email.trim()} action={allFree ? 'Confirmar y sacar mi QR' : 'Confirmar y seguir'} resend={sendCode}
                note={allFree || f.coupon.trim() ? undefined : method === 'transferencia' ? `Después te mostramos los datos para transferir ${money(total)}.` : `Después vas a Mercado Pago a pagar ${money(total)}.`}
                onBack={() => { leaveCode(); requestAnimationFrame(() => document.getElementById('co-email')?.focus()); }}
                onDone={() => { if (!left.current) resume.current = seen; setCodeStep(false); }} />
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="mt-8 flex flex-col gap-10">
              {!user && <p className="-mb-4 text-[15px] text-muted">¿Ya tenés cuenta? <a href={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} className="inline-flex min-h-11 items-center text-white underline underline-offset-4">Ingresá</a> y completamos tus datos.</p>}
              {notice && <p role="status" className="rounded-[14px] bg-white/[.07] px-4 py-3 text-[15px] text-white">{notice}</p>}
              {pendingMine[0] && <PendingPurchase order={pendingMine[0]} />}
              <section className="flex flex-col gap-5" aria-labelledby="co-datos">
                <div>
                  <h2 id="co-datos" className="flyer text-[26px]">Tus datos</h2>
                  <p className="mt-1 text-[15px] text-muted">{onlyExtras ? 'Sale a tu nombre: al usarlo se controla con tu DNI.' : 'La entrada sale a tu nombre y en la puerta se controla con tu DNI.'}</p>
                </div>
                <Field label="Nombre y apellido" hint="Como figura en tu DNI." error={err('name')} errorId="co-name-err">
                  <input id="co-name" className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onBlur={() => setTouched({ ...touched, name: true })} aria-invalid={err('name') ? true : undefined} aria-describedby={err('name') ? 'co-name-err' : undefined} />
                </Field>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field label="DNI" error={err('dni')} errorId="co-dni-err">
                    <input id="co-dni" className="input num" inputMode="numeric" autoComplete="off" placeholder="40123456" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} onBlur={() => setTouched({ ...touched, dni: true })} aria-invalid={err('dni') ? true : undefined} aria-describedby={err('dni') ? 'co-dni-err' : undefined} />
                  </Field>
                  {!user && <Field label="Fecha de nacimiento" hint="Día/mes/año." error={err('birth')} errorId="co-birth-err">
                    <input id="co-birth" className="input num" inputMode="numeric" autoComplete="bday" placeholder="20/03/1999" maxLength={10} value={f.birth} onChange={(e) => setF({ ...f, birth: maskDate(e.target.value) })} onBlur={() => setTouched({ ...touched, birth: true })} aria-invalid={err('birth') ? true : undefined} aria-describedby={err('birth') ? 'co-birth-err' : undefined} />
                  </Field>}
                  <Field className={user ? undefined : 'sm:col-span-2'} label="Mail" hint={user ? 'Para el comprobante.' : 'Te mandamos un código para confirmarlo. Ahí llegan tus QR.'} error={err('email')} errorId="co-email-err">
                    <input id="co-email" className="input" type="email" inputMode="email" autoComplete="email" spellCheck={false} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} onBlur={() => setTouched({ ...touched, email: true })} aria-invalid={err('email') ? true : undefined} aria-describedby={err('email') ? 'co-email-err' : undefined} />
                  </Field>
                </div>
                {lockedRef ? (
                  <>
                    <p className="text-[15px] text-muted">Código de pública: <b className="text-white">{f.code}</b>{!codeBlocked && !reservation && <> · <button type="button" onClick={removeCode} className={removeCodeClass}>Quitar código</button></>}</p>
                    {!reservation && <details open={!!f.coupon}><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold">¿Tenés un cupón?</summary><Field label="Cupón"><input id="co-coupon" className="input uppercase" spellCheck={false} value={f.coupon} onChange={(e) => setF({ ...f, coupon: e.target.value })} /></Field></details>}
                  </>
                ) : (
                  <details className="group" open={!!f.code || !!f.coupon}>
                    <summary className={pillClass('outline', 'sm', 'list-none [&::-webkit-details-marker]:hidden')}>¿Te pasó el link una pública? ¿Tenés cupón?<Icon name="chevron" size={16} className="rotate-90 group-open:-rotate-90" /></summary>
                    <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <Field label="Código de pública"><input id="co-code" className="input uppercase" spellCheck={false} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="Ej. JUANA" /></Field>
                      <Field label="Cupón"><input id="co-coupon" className="input uppercase" spellCheck={false} value={f.coupon} onChange={(e) => setF({ ...f, coupon: e.target.value })} /></Field>
                    </div>
                  </details>
                )}
              </section>

              <VibePicker value={vibe} onChange={setVibe} />

              {!allFree && transferOn && (
                <fieldset>
                  <legend className="flyer text-[26px]">Cómo pagás</legend>
                  <div className="mt-3 flex flex-col gap-2" role="radiogroup">
                    <div className={`transfer-row rounded-[18px] px-4 ${method === 'transferencia' ? 'is-on' : ''}`}>
                      <ChoiceRow checked={method === 'transferencia'} onClick={() => { setCardAsk(false); setMethod('transferencia'); }} title="Transferencia"
                        badge={<span className="transfer-pick inline-flex items-center gap-1 rounded-full bg-chrome px-2.5 py-1 text-[12px] font-extrabold tracking-wide text-black uppercase"><span aria-hidden className="transfer-spark">✦</span>Recomendado</span>}
                        hint="Al alias, al mismo precio y sin usar la tarjeta. Desde tu Mercado Pago, el QR te llega solo." />
                    </div>
                    <div className={`pay-row rounded-[18px] px-4 ${method === 'mp' ? 'is-on' : ''}`}>
                      <ChoiceRow checked={method === 'mp'} onClick={() => { if (method === 'transferencia') setCardAsk(true); else setMethod('mp'); }} title="Tarjeta" hint="Crédito o débito, se paga en Mercado Pago." />
                      {cardAsk && (
                        <div role="group" aria-label="Antes de pagar con tarjeta" className="card-ask mb-3 rounded-[14px] bg-white/[.06] p-4">
                          <p className="text-[15px] text-white/85"><b className="text-white">¿Y si transferís?</b> Pagás lo mismo, sin usar la tarjeta, y desde tu Mercado Pago el QR te llega solo.</p>
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                            <Pill type="button" size="sm" onClick={() => { setCardAsk(false); setMethod('transferencia'); }}>Mejor transfiero</Pill>
                            <Pill tone="quiet" size="head" onClick={() => { setCardAsk(false); setMethod('mp'); }}>Sigo con tarjeta</Pill>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </fieldset>
              )}

              <div className="flex flex-col gap-4">
                <Check id="co-terms" checked={f.terms} onChange={(v) => setF({ ...f, terms: v })}>
                  Soy mayor de 18 y acepto los <a href="/terminos" target="_blank" className="text-white underline underline-offset-4">términos</a> y la <a href="/privacidad" target="_blank" className="text-white underline underline-offset-4">privacidad</a>.
                </Check>
                {askNews && <Check id="co-news" checked={f.news} onChange={(v) => setF({ ...f, news: v })}>Avisame por mail de las próximas fechas. (Opcional)</Check>}
                {!user && <Turnstile state={bots} action="compra" />}
                {/* El error va pegado al botón (en el celular, arriba del formulario no se ve) y se trae a la vista. */}
                {error && <p id="co-error" role="alert" className="rounded-[14px] bg-bad-soft px-4 py-3 text-[15px] text-bad-ink">{staleTotal !== null && staleTotal !== fullTotal ? `El precio cambió: ahora el total es ${money(total)}. Revisalo y tocá de nuevo el botón.` : error}</p>}
                <Pill type="submit" disabled={codeBlocked} loading={busy} className="w-full">
                  {missing ? 'Elegí lo que te falta' : !user ? 'Seguir con mi compra' : allFree ? 'Sacar mi QR gratis' : method === 'transferencia' ? `Reservar y transferir ${money(total)}` : `Pagar ${money(total)} con tarjeta`}
                </Pill>
                {!user && <p className="text-center text-[14px] text-muted">Sin contraseña: confirmás tu mail con un código y seguís. Con estos datos queda creada tu cuenta para ver tus entradas.</p>}
                {allFree && <p className="text-center text-[14px] text-muted">Uno por persona. Va a tu cuenta con su QR.</p>}
              </div>
            </form>
          )}
        </div>
        <aside className="hidden lg:sticky lg:top-20 lg:block" aria-label="Tu compra">{stub}</aside>
      </div>
    </WebPage>
  );
}

export default withBoundary(CheckoutApp, 'web:checkout');
