import { useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { api, useDB, useLoadState, useSession } from '@/lib/data';
import { activeBatch, isSellable, unitFee, unitPrice } from '@/lib/domain/batches';
import { sales } from '@/lib/data/supabase/sales';
import { VibePicker, type Vibe } from './VibePicker';
import { money } from '@/lib/domain/money';
import { dniIssue, emailIssue, nameIssue, normalizeDni } from '@/lib/domain/validation';
import { clearCart, getCart, getRef, type Cart } from '@/lib/data/cart';
import type { OrderStatusInfo } from '@/lib/data/api';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, Field, ListRow } from '@/components/ui/primitives';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';
import { withBoundary } from '@/lib/monitoring';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';

/**
 * Compra (Baymard / NN/g): pasos visibles, pocos campos, errores al lado del campo,
 * el total siempre a la vista. Plan 14: se paga con Mercado Pago o por transferencia
 * (nunca efectivo); los QR gratis salen sin pago. Precio, cupo y aforo los decide el servidor.
 */
type Key = 'name' | 'dni' | 'email';

function CheckoutApp() {
  const [params, setParams] = useState<URLSearchParams | null>(null);
  useEffect(() => { setParams(new URLSearchParams(location.search)); }, []);
  if (!params) return <CheckoutSkeleton />;
  const orderId = params.get('orden');
  return orderId ? <PaymentResult orderId={orderId} reported={params.get('estado')} /> : <CheckoutForm />;
}

/** Esqueleto con la forma final (sin saltos ni "No elegiste entradas" mientras carga: plan 13 · A.1.1). */
function CheckoutSkeleton() {
  return (
    <SkeletonGroup className="mx-auto max-w-5xl">
      <Skeleton className="h-7 rounded-full" />
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Skeleton className="h-[520px] rounded-[var(--radius-box)]" />
        <Skeleton className="hidden h-56 rounded-[var(--radius-box)] lg:block" />
      </div>
    </SkeletonGroup>
  );
}

function CheckoutForm() {
  const db = useDB();
  const load = useLoadState();
  const { user, ready } = useSession();
  const [cart, setCartState] = useState<Cart>({});
  const [f, setF] = useState({ name: '', dni: '', email: '', code: '', coupon: '', terms: false });
  const [method, setMethod] = useState<'mp' | 'transferencia'>('mp');
  const [vibe, setVibe] = useState<Vibe | null>(null);
  const [lockedRef, setLockedRef] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Si vino por el link de una pública, su código queda puesto y no se cambia (plan 14 · §4.1).
  useEffect(() => { const ref = getRef(); setCartState(getCart()); setLockedRef(!!ref); setF((x) => ({ ...x, code: (ref ?? '').toUpperCase() })); }, []);
  useEffect(() => {
    if (user) setF((x) => ({ ...x, name: x.name || user.name, dni: x.dni || user.dni, email: x.email || user.email }));
  }, [user]);

  const items = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([typeId, q]) => {
    const t = db.ticketTypes.find((x) => x.id === typeId && isSellable(x));
    const b = t && activeBatch(db, t.id);
    return t && b ? { t, b, q } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [cart, db]);
  const total = items.reduce((a, i) => a + (unitPrice(i.b) + unitFee(i.b)) * i.q, 0);
  const fees = items.reduce((a, i) => a + unitFee(i.b) * i.q, 0);
  const allFree = items.length > 0 && items.every((i) => i.b.free);
  const transferOn = !!db.settings.transferAlias;
  const promoter = f.code ? db.promoters.find((p) => p.slug.toLowerCase() === f.code.toLowerCase() || p.code?.toLowerCase() === f.code.toLowerCase()) : undefined;
  const promoterName = promoter && db.profiles.find((p) => p.id === promoter.userId)?.name;
  const count = items.reduce((a, i) => a + i.q, 0);

  const issues: Record<Key, string> = { name: nameIssue(f.name), dni: dniIssue(f.dni), email: emailIssue(f.email) };
  const err = (k: Key) => (touched[k] ? issues[k] : '');

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    setTouched({ name: true, dni: true, email: true });
    const bad = (Object.keys(issues) as Key[]).find((k) => issues[k]);
    if (bad) return document.getElementById(`co-${bad}`)?.focus();
    if (!f.terms) return setError('Para seguir, aceptá los términos y la política de privacidad.');
    setBusy(true);
    const res = await api.startCheckout({
      items: items.map((i) => ({ ticketTypeId: i.t.id, quantity: i.q })),
      buyer: { name: f.name.trim(), dni: normalizeDni(f.dni), email: f.email.trim() },
      promoterCode: f.code.trim() || undefined,
      couponCode: f.coupon.trim() || undefined,
      method: allFree ? undefined : method,
      vibe: vibe ?? undefined,
    });
    if (!res.ok) { setBusy(false); setError(res.error); return; }
    const r = res.value;
    if (r.initPoint) { location.href = r.initPoint; return; }   // Mercado Pago
    clearCart();
    location.replace(`/checkout?orden=${r.orderId}&estado=${r.free ? 'gratis' : 'transferencia'}`);
  }

  // Volver desde Mercado Pago con el botón atrás (caché del navegador): el botón no queda trabado.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  if (!ready || (!load.ready && !load.error)) return <CheckoutSkeleton />;
  if (!load.ready)
    return (
      <Card size="lg" className="mx-auto max-w-lg text-center">
        <h1 className="title-block">No pudimos cargar las entradas</h1>
        <p role="alert" className="mt-2 mb-5 text-muted">{load.error} Tu elección sigue guardada.</p>
        <Button variant="primary" onClick={load.retry}>Reintentar</Button>
      </Card>
    );

  if (!count)
    return (
      <div className="mx-auto flex min-h-[55dvh] max-w-lg flex-col items-center justify-center text-center">
        <h1 className="display text-[clamp(30px,8vw,44px)]">Tu carrito está vacío</h1>
        <p className="mt-3 mb-6 text-muted">Elegí tus entradas y volvé acá para pagar.</p>
        <LinkButton href="/#entradas" variant="primary" size="lg">Elegir entradas</LinkButton>
      </div>
    );

  const summary = (
    <>
      {items.map((i) => (
        <ListRow key={i.t.id}>
          <span className="min-w-0 truncate">{i.q} × {i.t.name} <span className="text-muted">· {i.b.name}</span></span>
          <span className="num">{i.b.free ? 'Gratis' : money(unitPrice(i.b) * i.q)}</span>
        </ListRow>
      ))}
      {fees > 0 && <ListRow><span className="text-muted">Cargo de servicio</span><span className="num text-muted">{money(fees)}</span></ListRow>}
      <ListRow><b>Total</b><b className="num text-lg">{money(total)}</b></ListRow>
      {f.coupon.trim() && <p className="mt-1 text-[13px] text-muted">El descuento del cupón se aplica en el paso siguiente.</p>}
    </>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Steps current={0} />
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <details className="card group p-0 lg:hidden">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5">
            <span className="text-[15px] font-medium">Tu compra · {count} {count === 1 ? 'producto' : 'productos'}</span>
            <span className="flex items-center gap-2"><b className="num">{money(total)}</b><Icon name="chevron" size={18} className="text-muted transition-transform group-open:rotate-90" /></span>
          </summary>
          <div className="px-5 pb-4">{summary}</div>
        </details>

        {!user ? (
          <Card as="section" size="lg">
            <h1 className="title-block">{allFree ? 'Ingresá para sacar tu QR gratis' : 'Ingresá para comprar'}</h1>
            <p className="mt-2 text-[15px] text-muted">Las entradas quedan en tu cuenta, a tu nombre, con su QR. Tu elección se guarda: volvés acá apenas ingreses.</p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <LinkButton href="/login?next=/checkout" variant="primary" size="lg" className="sm:flex-1">Ingresar</LinkButton>
              <LinkButton href="/registro?next=/checkout" size="lg" className="sm:flex-1">Crear cuenta</LinkButton>
            </div>
          </Card>
        ) : (
          <Card as="section" size="lg">
            <h1 className="title-block">Tus datos</h1>
            <p className="mt-1 mb-5 text-[15px] text-muted">La entrada sale a tu nombre y en la puerta se controla con tu DNI.</p>
            {error && <p role="alert" className="mb-4 rounded-[var(--radius-ctl)] border border-bad/40 bg-bad-soft px-4 py-3 text-[15px]">{error}</p>}
            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              <Field label="Nombre y apellido" hint="Como figura en tu DNI." error={err('name')} errorId="co-name-err">
                <input id="co-name" className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onBlur={() => setTouched({ ...touched, name: true })} aria-invalid={err('name') ? true : undefined} aria-describedby={err('name') ? 'co-name-err' : undefined} />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="DNI" error={err('dni')} errorId="co-dni-err">
                  <input id="co-dni" className="input" inputMode="numeric" autoComplete="off" placeholder="40123456" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} onBlur={() => setTouched({ ...touched, dni: true })} aria-invalid={err('dni') ? true : undefined} aria-describedby={err('dni') ? 'co-dni-err' : undefined} />
                </Field>
                <Field label="Mail" hint="Para el comprobante." error={err('email')} errorId="co-email-err">
                  <input id="co-email" className="input" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} onBlur={() => setTouched({ ...touched, email: true })} aria-invalid={err('email') ? true : undefined} aria-describedby={err('email') ? 'co-email-err' : undefined} />
                </Field>
              </div>
              {lockedRef ? (
                <p className="flex min-h-11 items-center gap-2 rounded-[var(--radius-ctl)] bg-violet/12 px-3 text-[15px]">
                  <Icon name="users" size={18} className="text-violet-hi" />Te atiende <b>{promoterName ?? f.code}</b>
                </p>
              ) : (
                <details className="group" open={!!f.code || !!f.coupon}>
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-medium text-chrome">
                    <Icon name="plus" size={18} className="transition-transform group-open:rotate-45" />¿Te pasó el link un pública? ¿Tenés cupón?
                  </summary>
                  <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Código de pública"><input id="co-code" className="input uppercase" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="Ej. JUANA" /></Field>
                    <Field label="Cupón"><input id="co-coupon" className="input uppercase" value={f.coupon} onChange={(e) => setF({ ...f, coupon: e.target.value })} /></Field>
                  </div>
                </details>
              )}
              <VibePicker value={vibe} onChange={setVibe} />
              {!allFree && transferOn && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1.5 text-sm font-medium text-ink/90">¿Cómo pagás?</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
                    {([['mp', 'Mercado Pago', 'Tarjeta, débito o dinero en cuenta'], ['transferencia', 'Transferencia', 'Al alias, con confirmación']] as const).map(([v, label, hint]) => (
                      <button key={v} type="button" role="radio" aria-checked={method === v} onClick={() => setMethod(v)}
                        className={`flex min-h-14 cursor-pointer flex-col items-start justify-center rounded-[var(--radius-ctl)] border px-4 py-2 text-left ${method === v ? 'border-chrome bg-chrome/10' : 'border-line-strong hover:bg-surface-2'}`}>
                        <span className="font-semibold">{label}</span><span className="text-[13px] text-muted">{hint}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              <label className="flex min-h-11 items-start gap-3 text-[15px] text-muted">
                <input id="co-terms" type="checkbox" className="mt-1 size-5 shrink-0" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} />
                <span>Soy mayor de 18 y acepto los <a href="/terminos" target="_blank" className="text-ink underline">términos</a> y la <a href="/privacidad" target="_blank" className="text-ink underline">privacidad</a>.</span>
              </label>
              <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
                {allFree ? 'Sacar mi QR gratis' : method === 'transferencia' ? `Reservar y transferir · ${money(total)}` : `Pagar con Mercado Pago · ${money(total)}`}
              </Button>
              <p className="flex items-center justify-center gap-2 text-center text-[13px] text-muted">
                <Icon name="wallet" size={16} />
                {allFree ? 'Uno por persona. Va a tu cuenta con su QR.'
                  : method === 'transferencia' ? `Te mostramos el alias y el monto. Tu lugar queda reservado ${Math.round((db.settings.transferReservationMinutes ?? 120) / 60)} horas.`
                  : 'Pagás en Mercado Pago. Tu lugar queda reservado 15 minutos.'}
              </p>
            </form>
          </Card>
        )}

        <Card as="section" className="hidden lg:block">
          <h2 className="mb-1 text-base font-semibold">Tu compra</h2>
          {summary}
        </Card>
      </div>
    </div>
  );
}

/** Vuelta de Mercado Pago: se espera la confirmación del servidor (no la de la URL). */
const CONFIRMED_KEY = 'mc-confirmadas';
const wasConfirmed = (id: string) => { try { return (JSON.parse(sessionStorage.getItem(CONFIRMED_KEY) || '[]') as string[]).includes(id); } catch { return false; } };
const markConfirmed = (id: string) => { try { sessionStorage.setItem(CONFIRMED_KEY, JSON.stringify([...new Set([id, ...(JSON.parse(sessionStorage.getItem(CONFIRMED_KEY) || '[]') as string[])])].slice(0, 10))); } catch { /* sin almacenamiento */ } };

function PaymentResult({ orderId, reported }: { orderId: string; reported: string | null }) {
  const { user, ready } = useSession();
  // Si esta compra ya se confirmó en esta pestaña (por ejemplo, volvés con atrás), no se repite la espera.
  const [state, setState] = useState<'esperando' | 'pagada' | 'fallo' | 'demora' | 'transferencia'>(() => (wasConfirmed(orderId) ? 'pagada' : reported === 'rechazado' ? 'fallo' : 'esperando'));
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

  // Volvió de Mercado Pago sin sesión (otro navegador o el navegador interno de MP): pedir ingresar.
  if (state === 'esperando' && ready && !user)
    return (
      <Card className="mx-auto flex max-w-lg flex-col gap-3 p-8 text-center">
        <Steps current={1} />
        <h1 className="mt-2 title-block">Ingresá para ver tu compra</h1>
        <p className="text-muted">{reported === 'aprobado' ? 'Mercado Pago aprobó tu pago. ' : ''}Ingresá con la cuenta con la que compraste y vas a ver tus entradas. No vuelvas a pagar.</p>
        <LinkButton href={`/login?next=${encodeURIComponent(`/checkout?orden=${orderId}`)}`} variant="primary" size="lg" className="w-full">Ingresar</LinkButton>
      </Card>
    );

  if (state === 'pagada')
    return (
      <Card className="mx-auto flex max-w-lg flex-col items-center gap-4 p-8 text-center">
        <Steps current={2} />
        <Star size={34} className="text-chrome" />
        <h1 className="display text-[30px]">¡Listo, estás adentro!</h1>
        <p className="text-muted">
          {free ? 'Tu QR gratis ya está en tu cuenta. Acordate: vale para entrar hasta la hora que dice la entrada.'
            : <>Pago aprobado. Tus entradas ya están en tu cuenta, con su QR para entrar.{email && info?.payMethod !== 'transferencia' ? <> Mercado Pago te manda el comprobante a <b className="text-ink">{email}</b>.</> : ''}</>}
        </p>
        <LinkButton href="/mi-cuenta" variant="primary" size="lg" className="w-full">Ver mis entradas</LinkButton>
      </Card>
    );
  if (state === 'fallo')
    return (
      <Card className="mx-auto flex max-w-lg flex-col gap-3 p-8 text-center">
        <Steps current={1} />
        <h1 className="mt-2 title-block">El pago no se completó</h1>
        <p className="text-muted">{info?.payMethod === 'transferencia'
          ? 'La reserva venció o no pudimos confirmar la transferencia. Si ya transferiste, escribinos con tu código y lo resolvemos.'
          : 'No se te cobró nada y el lugar se liberó. Podés intentar de nuevo, con otra tarjeta o medio de pago.'}</p>
        <LinkButton href="/checkout" variant="primary" size="lg" className="w-full">Intentar de nuevo</LinkButton>
      </Card>
    );
  if (state === 'demora')
    return (
      <Card className="mx-auto flex max-w-lg flex-col gap-3 p-8 text-center">
        <h1 className="title-block">Esperando a Mercado Pago</h1>
        <p className="text-muted">Mercado Pago todavía no nos confirmó el pago. Apenas lo haga, tus entradas aparecen en tu cuenta. No vuelvas a pagar.</p>
        <LinkButton href="/mi-cuenta" variant="primary" size="lg" className="w-full">Ir a mis entradas</LinkButton>
      </Card>
    );
  return (
    <Card className="mx-auto flex max-w-lg flex-col items-center gap-4 p-8 text-center" aria-busy="true">
      <Steps current={1} />
      <span className="mt-2 size-8 animate-spin rounded-full border-[3px] border-chrome border-t-transparent" aria-hidden />
      <h1 className="title-block">Confirmando tu pago…</h1>
      <p role="status" className="text-muted">Estamos esperando la confirmación de Mercado Pago. No cierres esta pantalla ni vuelvas a pagar.</p>
    </Card>
  );
}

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
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
      <span className="min-w-0"><span className="block text-[13px] text-muted">{label}</span><b className="num block truncate text-lg">{value}</b></span>
      {copyable && <Button size="sm" onClick={() => copy(copyable, label)}>Copiar</Button>}
    </div>
  );
  return (
    <Card size="lg" className="mx-auto flex max-w-lg flex-col gap-3">
      <Steps current={1} />
      <h1 className="mt-2 title-block">{info.transferReportedAt ? 'Estamos revisando tu transferencia' : 'Transferí para confirmar'}</h1>
      <p className="text-muted">
        {info.transferReportedAt
          ? 'Apenas veamos la plata en la cuenta, tus entradas aparecen en Mis entradas. No hace falta que hagas nada más.'
          : <>Tu lugar está reservado{until ? <> hasta las <b className="text-ink">{until.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</b></> : ''}. Transferí el monto exacto y poné el código en el concepto.</>}
      </p>
      <div className="rounded-[var(--radius-box)] border border-line-strong px-4">
        {row('Alias', s.transferAlias ?? '', s.transferAlias)}
        {s.transferHolder && row('Titular', s.transferHolder)}
        {s.transferCbu && row('CBU / CVU', s.transferCbu, s.transferCbu)}
        {row('Monto exacto', money(info.total), String(info.total))}
        {info.shortCode && row('Código (en el concepto)', info.shortCode, info.shortCode)}
      </div>
      {msg && <p role="status" className="text-center text-[13px] text-muted">{msg}</p>}
      {!info.transferReportedAt && <Button variant="primary" size="lg" loading={busy} onClick={report} className="w-full">Ya transferí</Button>}
      <LinkButton href="/mi-cuenta" size="lg" className="w-full">Ir a mis entradas</LinkButton>
    </Card>
  );
}

function Steps({ current }: { current: number }) {
  const steps = ['Tus datos', 'Pago', 'Listo'];
  return (
    <ol className="flex w-full items-center gap-2 text-sm" aria-label="Pasos de la compra">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === current ? 'step' : undefined}>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold ${i < current ? 'bg-violet text-white' : i === current ? 'bg-chrome text-on-chrome' : 'bg-surface-3 text-muted'}`}>{i + 1}</span>
          <span className={`whitespace-nowrap ${i === current ? 'font-semibold text-ink' : 'text-muted'}`}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-line-strong" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

export default withBoundary(CheckoutApp, 'web:checkout');
