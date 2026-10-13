import { useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { activeBatch } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import { clearCart, getCart, getRef, type Cart } from '@/lib/data/cart';
import type { Order } from '@/lib/domain/types';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, Field, ListRow } from '@/components/ui/primitives';
import { Toaster, toast } from '@/components/ui/toast';
import { Star } from '@/components/ui/Star';
import { Icon } from '@/components/ui/Icon';

type Step = 'datos' | 'pago' | 'listo';

export default function CheckoutApp() {
  const db = useDB();
  const { user } = useSession();
  const [cart, setCart] = useState<Cart>({});
  const [step, setStep] = useState<Step>('datos');
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', dni: '', email: '', code: '', coupon: '', terms: false });
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    setCart(getCart());
    setForm((f) => ({ ...f, code: (getRef() ?? '').toUpperCase() }));
  }, []);
  useEffect(() => {
    if (user) setForm((f) => ({ ...f, name: f.name || user.name, dni: f.dni || user.dni, email: f.email || user.email }));
  }, [user]);
  useEffect(() => {
    if (step !== 'pago') return;
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [step]);

  const items = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, q]) => q > 0)
        .map(([typeId, q]) => {
          const t = db.ticketTypes.find((x) => x.id === typeId);
          const b = t && activeBatch(db, t.id);
          return t && b ? { t, b, q } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x),
    [cart, db],
  );
  const total = items.reduce((a, i) => a + (i.b.price + i.b.serviceFee) * i.q, 0);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (!form.terms) return toast('Aceptá los términos y condiciones para seguir.', 'bad');
    setBusy(true);
    const res = await api.createOrder({
      items: items.map((i) => ({ ticketTypeId: i.t.id, quantity: i.q })),
      buyer: { name: form.name, dni: form.dni, email: form.email },
      promoterCode: form.code || undefined,
      couponCode: form.coupon || undefined,
    });
    setBusy(false);
    if (!res.ok) return toast(res.error, 'bad');
    setOrder(res.value);
    setSecondsLeft(db.settings.reservationMinutes * 60);
    setStep('pago');
  }

  async function pay(outcome: 'aprobado' | 'rechazado') {
    if (!order) return;
    setBusy(true);
    const res = await api.simulatePayment(order.id, outcome);
    setBusy(false);
    if (!res.ok) return toast(res.error, 'bad');
    if (res.value.status !== 'pagada') {
      toast('El pago fue rechazado. Tu reserva se liberó: podés intentar de nuevo.', 'bad');
      setStep('datos');
      setOrder(null);
      return;
    }
    clearCart();
    setOrder(res.value);
    setStep('listo');
  }

  if (step === 'listo' && order)
    return (
      <Card className="mx-auto flex max-w-lg flex-col items-center gap-4 p-8 text-center">
        <Steps current={2} />
        <Star size={34} className="text-chrome" />
        <h1 className="display text-[30px]">¡Listo, estás adentro!</h1>
        <p className="text-muted">
          Pago aprobado. Tus entradas ya están en tu cuenta y te mandamos un mail a <b className="text-ink">{order.buyerEmail}</b>.
        </p>
        <p className="num text-xs text-faint">Orden {order.id} · {money(order.total)}</p>
        <LinkButton href="/mi-cuenta" variant="primary" className="w-full">Ver mis entradas</LinkButton>
        <Toaster />
      </Card>
    );

  if (!items.length && step === 'datos')
    return (
      <Card className="mx-auto max-w-lg text-center">
        <p className="mb-4 text-muted">No elegiste entradas todavía.</p>
        <LinkButton href="/#entradas" variant="primary">Elegir entradas</LinkButton>
      </Card>
    );

  const summary = (
    <>
      {items.map((i) => (
        <ListRow key={i.t.id}>
          <span className="min-w-0 truncate">{i.q} × {i.t.name} <span className="text-muted">· {i.b.name}</span></span>
          <span className="num">{money(i.b.price * i.q)}</span>
        </ListRow>
      ))}
      {order && order.subtotal + order.fees !== total && (
        <ListRow><span className="text-muted">Descuento ({order.couponCode})</span><span className="num">−{money(total - order.total)}</span></ListRow>
      )}
      <ListRow><b>Total</b><b className="num text-lg">{money(order?.total ?? total)}</b></ListRow>
      {items.some((i) => i.t.barCredit) && <p className="mt-2 text-[13px] text-muted">Incluye saldo de barra: se usa con el mismo QR de la entrada.</p>}
    </>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Steps current={step === 'datos' ? 0 : 1} />
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        {/* Celular: el resumen va arriba y plegado; compu: columna derecha */}
        <details className="card group p-0 lg:hidden">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5">
            <span className="text-[15px] font-medium">Tu compra · {items.reduce((a, i) => a + i.q, 0)} {items.reduce((a, i) => a + i.q, 0) === 1 ? 'entrada' : 'entradas'}</span>
            <span className="flex items-center gap-2"><b className="num">{money(order?.total ?? total)}</b><Icon name="chevron" size={18} className="text-muted transition-transform group-open:rotate-90" /></span>
          </summary>
          <div className="px-5 pb-4">{summary}</div>
        </details>

        {step === 'datos' ? (
          <Card as="section">
            <h1 className="text-2xl font-bold [font-stretch:110%]">Tus datos</h1>
            <p className="mt-1 mb-5 text-[15px] text-muted">La entrada va a tu nombre y en la puerta se controla con tu DNI.</p>
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
              <Field label="Nombre y apellido"><input id="co-name" className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="DNI"><input id="co-dni" className="input" inputMode="numeric" autoComplete="off" required value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} placeholder="40123456" /></Field>
                <Field label="Mail" hint="Ahí te llega la entrada."><input id="co-email" className="input" type="email" inputMode="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              </div>
              <details className="group" open={!!form.code || !!form.coupon}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-medium text-chrome">
                  <Icon name="plus" size={18} className="transition-transform group-open:rotate-45" />¿Tenés código de pública o cupón?
                </summary>
                <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Código de pública"><input id="co-code" className="input uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Ej. JUANI" /></Field>
                  <Field label="Cupón"><input id="co-coupon" className="input uppercase" value={form.coupon} onChange={(e) => setForm({ ...form, coupon: e.target.value })} placeholder="Ej. MALA10" /></Field>
                </div>
              </details>
              <label className="flex min-h-11 items-start gap-3 text-[15px] text-muted">
                <input id="co-terms" type="checkbox" className="mt-1 size-5 shrink-0" checked={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.checked })} />
                <span>Soy mayor de 18 y acepto los <a href="/terminos" target="_blank" className="text-ink underline">términos</a> y la <a href="/privacidad" target="_blank" className="text-ink underline">privacidad</a>.</span>
              </label>
              <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">Ir a pagar · {money(total)}</Button>
              <p className="flex items-center justify-center gap-2 text-[13px] text-muted"><Icon name="wallet" size={16} />Pago seguro con Mercado Pago · la entrada llega al instante</p>
            </form>
          </Card>
        ) : (
          <section className="flex flex-col gap-4 rounded-[var(--radius-box)] bg-white p-6 text-[#1b1b1b]">
            <div className="flex items-center gap-2 font-bold text-[#00336f]"><span className="inline-block size-7 rounded-full bg-[#00b1ea]" aria-hidden />Mercado Pago <span className="text-xs font-normal text-[#666]">(simulado)</span></div>
            <div>
              <p className="text-[15px] text-[#555]">Mala Costumbre · {order?.items.reduce((a, i) => a + i.quantity, 0)} entrada(s)</p>
              <p className="num text-4xl font-bold">{money(order?.total ?? 0)}</p>
            </div>
            <p className="rounded-lg bg-[#f3f4f6] px-3 py-2 text-sm text-[#444]">Tu lugar está reservado por <b className="num">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</b></p>
            <button disabled={busy} onClick={() => pay('aprobado')} className="h-[52px] cursor-pointer rounded-xl bg-[#009ee3] px-4 text-base font-semibold text-white disabled:opacity-50">{busy ? 'Procesando…' : 'Pagar'}</button>
            <button disabled={busy} onClick={() => pay('rechazado')} className="h-11 cursor-pointer rounded-xl text-sm font-medium text-[#555] underline disabled:opacity-50">Simular pago rechazado</button>
            <p className="text-xs text-[#777]">En la versión real se abre Checkout Pro de Mercado Pago y la entrada se emite cuando MP confirma el pago.</p>
          </section>
        )}

        <Card as="section" className="hidden lg:block">
          <h2 className="mb-1 text-base font-semibold">Tu compra</h2>
          {summary}
        </Card>
      </div>
      <Toaster />
    </div>
  );
}

/** Pasos del checkout: Datos · Pago · Listo. */
function Steps({ current }: { current: number }) {
  const steps = ['Tus datos', 'Pago', 'Listo'];
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Pasos de la compra">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === current ? 'step' : undefined}>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold ${i < current ? 'bg-violet text-white' : i === current ? 'bg-chrome text-[#120a1f]' : 'bg-surface-3 text-muted'}`}>{i + 1}</span>
          <span className={`whitespace-nowrap ${i === current ? 'font-semibold text-ink' : 'text-muted'}`}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-line-strong" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}
