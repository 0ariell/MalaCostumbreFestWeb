import { useEventOffer } from '@/lib/data/supabase/eventOffer';
import { eventEnded } from '@/config/supabase';
import { useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { flyerDate } from './NightPicker';
import { activeBatch, purchaseLimit, isSellable, unitFee, unitPrice } from '@/lib/domain/batches';
import { sales } from '@/lib/data/supabase/sales';
import { VibePicker, type Vibe } from './VibePicker';
import { money } from '@/lib/domain/money';
import { dniIssue, emailIssue, nameIssue, normalizeDni } from '@/lib/domain/validation';
import { clearCart, clearRef, getCart, rememberPendingOrder, getRef, importCheckoutLink, type Cart } from '@/lib/data/cart';
import type { OrderStatusInfo } from '@/lib/data/api';
import { Field } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { usePublicIdentity } from './publicIdentity';
import { ChapterRail, Check, ChoiceRow, Flyer, Moment, Pill, PillLink, Plate, WebPage, pillClass } from './ui';
import { withBoundary } from '@/lib/monitoring';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { LoadingGlyph, LoadingState } from '@/components/ui/LoadingState';
import { salesLinks, type SalesLinkPreview } from '@/lib/data/supabase/salesLinks';
import { isResumable, PendingPurchase } from './PendingPurchase';
import { usePromoterPublic } from './usePromoterPublic';

/**
 * Compra (Baymard / NN/g): pasos visibles, pocos campos, errores al lado del campo,
 * el total siempre a la vista. Plan 14: se paga con Mercado Pago o por transferencia
 * (nunca efectivo); los QR gratis salen sin pago. Precio, cupo y aforo los decide el servidor.
 */
type Key = 'name' | 'dni' | 'email';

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
  const [f, setF] = useState({ name: '', dni: '', email: '', code: '', coupon: '', terms: false });
  // La transferencia va primero y elegida (no tiene comisión). Si la persona elige otra cosa, se respeta.
  const [picked, setMethod] = useState<'mp' | 'transferencia' | null>(null);
  // Al pasar de transferencia a tarjeta se ofrece una vez más la transferencia (un toque de más, honesto: nada se traba).
  const [cardAsk, setCardAsk] = useState(false);
  const [vibe, setVibe] = useState<Vibe | null>(null);
  const [lockedRef, setLockedRef] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
  useEffect(() => { const shared = importCheckoutLink(); setLinkError(shared.error ?? ''); const ref = getRef(); setCartState(getCart()); setLockedRef(!!ref); setF((x) => ({ ...x, code: (ref ?? '').toUpperCase() })); }, []);
  useEffect(() => {
    if (user) setF((x) => ({ ...x, name: x.name || user.name, dni: x.dni || user.dni, email: x.email || user.email }));
  }, [user]);

  const offer = useEventOffer(db.event.id, !!reservation || roles.some((role) => role !== 'cliente'), db.batches);
  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([typeId, q]) => {
    const t = db.ticketTypes.find((x) => x.id === typeId && (reservation ? !x.archivedAt && x.sellable !== false : isSellable(x)));
    const current = offer?.get(typeId);
    const local = t && (current ? db.batches.find((b) => b.id === current.batchId) : activeBatch(db, t.id));
    const b = local && current ? { ...local, price: current.price, serviceFee: current.fee } : local;
    return t && b ? { t, b, q } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [cart, db, reservation, offer]);
  const fullTotal = items.reduce((a, i) => a + (unitPrice(i.b) + unitFee(i.b)) * i.q, 0);
  const subtotal = items.reduce((a, i) => a + unitPrice(i.b) * i.q, 0);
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
  const fees = items.reduce((a, i) => a + unitFee(i.b) * i.q, 0);
  const allFree = items.length > 0 && items.every((i) => i.b.free);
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
  const unavailable = (!!reservation && reservation.total!==fullTotal) || Object.entries(cart).some(([id, q]) => q > 0 && !items.some((i) => i.t.id === id && Number.isInteger(q) && q <= (offer?.get(id)?.maxUnits ?? purchaseLimit(i.t, i.b, roles.includes('owner')))));
  // Igual que el servidor: en pausa o borrador el equipo puede probar la compra; un evento finalizado no vende a nadie.
  const saleClosed = (!!db.event.id && eventEnded(db.event.date, Date.now(), db.event.endsAt)) || db.event.status === 'finalizado' || (db.event.status === 'pausada' && !roles.some((r) => r !== 'cliente'));
  // Plan 14 §3: cada producto comprado es un solo QR para todas sus personas.
  const groupOf = (i: (typeof items)[number]) => (i.t.groupPass !== false ? i.q * Math.max(1, i.t.peoplePerUnit) : 1);
  const anyGroup = items.some((i) => groupOf(i) > 1);

  const issues: Record<Key, string> = { name: nameIssue(f.name), dni: dniIssue(f.dni), email: emailIssue(f.email) };
  const err = (k: Key) => (touched[k] ? issues[k] : '');

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (busy || linkError || unavailable || saleClosed || codeBlocked) return;
    setError('');
    setTouched({ name: true, dni: true, email: true });
    const bad = (Object.keys(issues) as Key[]).find((k) => issues[k]);
    if (bad) return document.getElementById(`co-${bad}`)?.focus();
    if (!f.terms) { document.getElementById('co-terms')?.focus(); return setError('Para seguir, aceptá los términos y la política de privacidad.'); }
    setBusy(true);
    let res: Awaited<ReturnType<typeof api.startCheckout>>;
    try { res = await api.startCheckout({
      items: items.map((i) => ({ ticketTypeId: i.t.id, quantity: i.q })),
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
      // La pública a la que llegó por link dejó de vender: el código queda fijo 7 días y no se podía sacar. Se suelta y puede seguir sin código.
      // MC101: código de pública no disponible (docs/errores.md). El texto queda de respaldo para respuestas viejas.
      if (f.code && ((!res.ok && res.code === 'MC101') || /ventas deshabilitadas|continuar sin c[oó]digo/i.test(res.error))) {
        clearRef(); setLockedRef(false); setF((x) => ({ ...x, code: '' }));
        setError('Ese código de pública ya no está activo. Lo sacamos: tocá de nuevo el botón para seguir sin código, o escribí otro.');
        return;
      }
      setError(res.error);
      return;
    }
    const r = res.value;
    if (r.initPoint) { rememberPendingOrder(r.orderId); location.href = r.initPoint; return; }   // Mercado Pago
    clearCart();
    location.replace(`/checkout?orden=${r.orderId}&estado=${r.free ? 'gratis' : 'transferencia'}`);
  }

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
      <p role="alert" className="text-muted">{linkError || (saleClosed ? 'La venta está cerrada por ahora.' : 'Alguna entrada del carrito ya no está disponible en esa cantidad. Elegí nuevamente antes de pagar.')}</p>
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
          <li key={i.t.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[15px]">
            <span className="min-w-0"><b className="num">{i.q}×</b> {i.b.free ? 'QR gratis' : i.t.name}{groupOf(i) > 1 && <span className="muted">, un QR para {groupOf(i)}</span>}</span>
            <span className="num shrink-0">{i.b.free ? 'Gratis' : money(unitPrice(i.b) * i.q)}</span>
          </li>
        ))}
        {fees > 0 && <li className="muted flex justify-between py-1.5 text-[15px]"><span>Cargo de servicio</span><span className="num">{money(fees)}</span></li>}
        {discount > 0 && <li className="flex justify-between py-1.5 text-[15px] font-semibold"><span>Cupón {couponOk!.code}</span><span className="num">−{money(discount)}</span></li>}
      </ul>
      {reservation && reservation.balance>0 && <div className="mx-5 mt-3 rounded-xl bg-black/5 p-3 text-[14px]"><p>Valor completo: <b>{money(reservation.total)}</b></p><p>Saldo después de esta seña: <b>{money(reservation.balance)}</b></p><p className="mt-2">El QR se habilita al confirmar la seña. La mesa queda reservada hasta las {db.settings.depositDueTime ?? '04:00'}; si el saldo no se acredita, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario. El consumo se habilita al completar el pago.</p></div>}
      <div className="mx-5 mt-2 flex items-baseline justify-between border-t border-black/10 pt-3 pb-5">
        <span className="text-[15px] font-semibold">{reservation?.balance ? 'Seña a pagar ahora' : 'Total'}</span>
        <span className="num text-[30px] leading-none font-extrabold [font-stretch:108%]">{allFree ? 'Gratis' : money(total)}</span>
      </div>
      {anyGroup && <p className="muted px-5 pb-4 text-[13px]">En la puerta dicen cuántos entran. Si llegan por separado, lo repartís desde “Mis entradas”.</p>}
      {f.coupon.trim() && !reservation && <p className="muted px-5 pb-4 text-[13px]">{couponOk ? `Cupón ${couponOk.code}: −${money(couponOk.discount)} ya descontados del total.` : couponInfo?.code === f.coupon.trim() ? (couponInfo.unknown ? 'No pudimos revisar el cupón ahora: se valida al pagar.' : 'Ese cupón no es válido o ya se usó: se va a rechazar al pagar.') : 'Revisando el cupón…'}</p>}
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

          {!user ? (
            <section className="mt-8">
              <p className="text-[17px] text-white/85">{allFree ? 'Ingresá para sacar tu QR gratis.' : 'Ingresá para comprar.'} Las entradas quedan en tu cuenta, a tu nombre, con su QR. Tu elección se guarda: volvés acá apenas ingreses.</p>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <PillLink href={`/login?next=${encodeURIComponent(location.pathname+location.search)}`} className="sm:flex-1">Ingresar</PillLink>
                <PillLink href={`/registro?next=${encodeURIComponent(location.pathname+location.search)}`} tone="outline" className="sm:flex-1">Crear cuenta</PillLink>
              </div>
            </section>
          ) : (
            <form onSubmit={submit} noValidate className="mt-8 flex flex-col gap-10">
              {pendingMine[0] && <PendingPurchase order={pendingMine[0]} />}
              <section className="flex flex-col gap-5" aria-labelledby="co-datos">
                <div>
                  <h2 id="co-datos" className="flyer text-[26px]">Tus datos</h2>
                  <p className="mt-1 text-[15px] text-muted">La entrada sale a tu nombre y en la puerta se controla con tu DNI.</p>
                </div>
                <Field label="Nombre y apellido" hint="Como figura en tu DNI." error={err('name')} errorId="co-name-err">
                  <input id="co-name" className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onBlur={() => setTouched({ ...touched, name: true })} aria-invalid={err('name') ? true : undefined} aria-describedby={err('name') ? 'co-name-err' : undefined} />
                </Field>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field label="DNI" error={err('dni')} errorId="co-dni-err">
                    <input id="co-dni" className="input num" inputMode="numeric" autoComplete="off" placeholder="40123456" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} onBlur={() => setTouched({ ...touched, dni: true })} aria-invalid={err('dni') ? true : undefined} aria-describedby={err('dni') ? 'co-dni-err' : undefined} />
                  </Field>
                  <Field label="Mail" hint="Para el comprobante." error={err('email')} errorId="co-email-err">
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
                {/* El error va pegado al botón (en el celular, arriba del formulario no se ve) y se trae a la vista. */}
                {error && <p id="co-error" role="alert" className="rounded-[14px] bg-bad-soft px-4 py-3 text-[15px] text-bad-ink">{error}</p>}
                <Pill type="submit" disabled={codeBlocked} loading={busy} className="w-full">
                  {allFree ? 'Sacar mi QR gratis' : method === 'transferencia' ? `Reservar y transferir ${money(total)}` : `Pagar ${money(total)} con tarjeta`}
                </Pill>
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

/** Troquel del talón: línea punteada con dos medias lunas. */
function Perforation() {
  return (
    <div className="relative h-0 border-t-2 border-dashed border-black/15" aria-hidden>
      <span className="absolute -top-3 -left-3 size-6 rounded-full bg-black" />
      <span className="absolute -top-3 -right-3 size-6 rounded-full bg-black" />
    </div>
  );
}

/** Vuelta de Mercado Pago: se espera la confirmación del servidor (no la de la URL). */
const CONFIRMED_KEY = 'mc-confirmadas';
const markConfirmed = (id: string) => { try { sessionStorage.setItem(CONFIRMED_KEY, JSON.stringify([...new Set([id, ...(JSON.parse(sessionStorage.getItem(CONFIRMED_KEY) || '[]') as string[])])].slice(0, 10))); } catch { /* sin almacenamiento */ } };

function PaymentResult({ orderId, reported }: { orderId: string; reported: string | null }) {
  const { contactEmail } = usePublicIdentity();
  const { user, ready } = useSession();
  // Ni la URL de MP ni el caché de la pestaña prueban el estado actual o el saldo.
  const [state, setState] = useState<'esperando' | 'pagada' | 'fallo' | 'demora' | 'transferencia'>('esperando');
  const [email, setEmail] = useState('');
  const [info, setInfo] = useState<OrderStatusInfo | null>(null);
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
      <Flyer size="xl">{info?.contractTotal && info.contractTotal>info.total+(info.balancePaid??0) ? <>Reserva<br />confirmada</> : <>Estás<br />adentro</>}</Flyer>
      <p className="text-[17px] text-white/85">
        {info?.contractTotal && info.contractTotal>info.total+(info.balancePaid??0) ? <>Recibimos tu seña de {money(info.total)}. Quedan {money(info.contractTotal-info.total-(info.balancePaid??0))} por completar. Tu QR ya está activo y la mesa queda reservada hasta {info.balanceDueAt ? paymentDeadlineText(info.balanceDueAt) : 'las 04:00'}. Si el saldo no se acredita, la reserva se cancela y la seña no se reintegra, salvo cuando la ley establezca lo contrario. El consumo se habilita al completar el pago.</> : free ? 'Tu QR gratis ya está en tu cuenta y se envía por mail. Vale para entrar hasta la hora que dice la entrada.'
          : <>Pago aprobado. Tus entradas ya están en tu cuenta, con su QR para entrar.{email ? <> También se envían con su QR a <b className="text-white">{email}</b>. Podés entrar con el QR del mail y tu DNI.</> : ''}</>}
      </p>
      <PillLink href="/mi-cuenta" className="w-full">Ver mis entradas</PillLink>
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

const PAYMENT_DEADLINE = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
const paymentDeadlineText = (value: string) => {
  const p = Object.fromEntries(PAYMENT_DEADLINE.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `el ${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
};

/** Transferencia: alias, monto exacto y código para el concepto; el comprador avisa cuando transfirió. */
function TransferPending({ orderId, info, onReported }: { orderId: string; info: OrderStatusInfo; onReported: (at: string) => void }) {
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
            ? 'Apenas veamos la plata en la cuenta, tus entradas aparecen en Mis entradas. No hace falta que hagas nada más.'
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

export default withBoundary(CheckoutApp, 'web:checkout');
