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

  return (
    <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-[1.3fr_1fr]">
      {step === 'datos' ? (
        <Card as="section">
          <h1 className="display mb-1 text-[28px]">Tus datos</h1>
          <p className="mb-5 text-sm text-muted">La entrada es nominal: va a tu nombre y se controla con tu DNI en la puerta.</p>
          <form onSubmit={submit} className="flex flex-col gap-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre y apellido"><input id="co-name" className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="DNI"><input id="co-dni" className="input" inputMode="numeric" required value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} placeholder="40.123.456" /></Field>
            </div>
            <Field label="Mail" hint="Te creamos una cuenta con este mail para que veas tus entradas.">
              <input id="co-email" className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Código de pública"><input id="co-code" className="input uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Opcional" /></Field>
              <Field label="Cupón"><input id="co-coupon" className="input uppercase" value={form.coupon} onChange={(e) => setForm({ ...form, coupon: e.target.value })} placeholder="Opcional · probá MALA10" /></Field>
            </div>
            <label className="flex items-start gap-2.5 text-sm text-muted">
              <input id="co-terms" type="checkbox" className="mt-1" checked={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.checked })} />
              <span>Soy mayor de 18 y acepto los <a href="/terminos" target="_blank" className="text-ink underline">términos y condiciones</a> y la <a href="/privacidad" target="_blank" className="text-ink underline">política de privacidad</a>.</span>
            </label>
            <Button type="submit" variant="primary" size="lg" loading={busy}>Ir a pagar {money(total)}</Button>
          </form>
        </Card>
      ) : (
        <section className="flex flex-col gap-3 rounded-[var(--radius-box)] bg-white p-6 text-[#1b1b1b]">
          <div className="flex items-center gap-2 font-bold text-[#00336f]"><span className="inline-block size-7 rounded-full bg-[#00b1ea]" aria-hidden />Mercado Pago <span className="text-xs font-normal text-[#666]">(simulado en el prototipo)</span></div>
          <p className="text-sm text-[#555]">Mala Costumbre · {order?.items.reduce((a, i) => a + i.quantity, 0)} entrada(s)</p>
          <p className="num text-3xl font-semibold">{money(order?.total ?? 0)}</p>
          <p className="text-sm text-[#555]">Tu lugar está reservado por <b className="num">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</b>.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <button disabled={busy} onClick={() => pay('aprobado')} className="cursor-pointer rounded-lg bg-[#009ee3] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Procesando…' : 'Pagar'}</button>
            <button disabled={busy} onClick={() => pay('rechazado')} className="cursor-pointer rounded-lg border border-[#ccc] px-4 py-3 font-semibold text-[#333] disabled:opacity-50">Simular pago rechazado</button>
          </div>
          <p className="text-xs text-[#777]">En la versión real acá se abre Checkout Pro de Mercado Pago, y la entrada se emite cuando MP confirma el pago por webhook.</p>
        </section>
      )}

      <Card as="section" className="h-fit">
        <h2 className="mb-2 text-[15px] font-semibold">Tu compra</h2>
        {items.map((i) => (
          <ListRow key={i.t.id}>
            <span className="min-w-0 truncate">{i.q} × {i.t.name} <span className="text-faint">· {i.b.name}</span></span>
            <b className="num">{money(i.b.price * i.q)}</b>
          </ListRow>
        ))}
        {order && order.subtotal + order.fees !== total && (
          <ListRow><span className="text-muted">Descuento ({order.couponCode})</span><span className="num">−{money(total - order.total)}</span></ListRow>
        )}
        <ListRow><b>Total</b><b className="num text-lg">{money(order?.total ?? total)}</b></ListRow>
        {items.some((i) => i.t.barCredit) && <p className="mt-2 text-xs text-faint">Incluye saldo de barra: se usa con el mismo QR de la entrada.</p>}
      </Card>
      <Toaster />
    </div>
  );
}
