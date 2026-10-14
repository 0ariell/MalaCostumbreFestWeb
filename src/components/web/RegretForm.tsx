import { useState, type SyntheticEvent } from 'react';
import { EVENT_CONTENT } from '@/config/event';
import { regret } from '@/lib/data/supabase/regret';
import { dateTime } from '@/lib/domain/money';
import { dniIssue, emailIssue, nameIssue } from '@/lib/domain/validation';
import { Field } from '@/components/ui/primitives';
import { Pill, Plate } from './ui';
import { withBoundary } from '@/lib/monitoring';

type Key = 'name' | 'dni' | 'email' | 'order';

/**
 * Pedido de arrepentimiento sin cuenta (plan 13 · A.1.7). Queda guardado en la base y se muestra
 * al instante el código de trámite con fecha y hora: esa es la constancia del pedido.
 * Los dueños lo ven en Panel → Compradores y devuelven el dinero desde la compra.
 */
function RegretForm() {
  const [f, setF] = useState<Record<Key, string>>({ name: '', dni: '', email: '', order: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ code: string; at: string } | null>(null);
  const issues = { name: nameIssue(f.name), dni: dniIssue(f.dni), email: emailIssue(f.email), order: '' };
  const contact = EVENT_CONTENT.contactEmail;

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setTouched(true);
    setError('');
    const bad = (Object.keys(issues) as Key[]).find((k) => issues[k]);
    if (bad) return document.getElementById(`rg-${bad}`)?.focus();
    setBusy(true);
    const r = await regret.request({ name: f.name, dni: f.dni, email: f.email, order: f.order });
    setBusy(false);
    if (r.ok) setDone(r.value); else setError(r.error);
  }

  const err = (k: Key) => (touched ? issues[k] : '');
  const input = (k: Key, props: Record<string, unknown> = {}) => (
    <input id={`rg-${k}`} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={err(k) ? true : undefined} aria-describedby={err(k) ? `rg-${k}-err` : undefined} {...props} />
  );

  if (done)
    return (
      <Plate as="section" className="p-6">
        <h2 className="flyer text-[34px]">Recibimos tu pedido</h2>
        <p className="muted mt-3 text-[15px]">Tu código de trámite:</p>
        <p className="code mt-1 text-3xl font-bold tracking-wider" aria-live="polite">{done.code}</p>
        <p className="muted mt-1 text-sm">Recibido el {dateTime(done.at)}. Sacale una captura: es tu constancia.</p>
        <p className="muted mt-4 text-[15px]">
          Si el pedido corresponde, anulamos la entrada y te devolvemos el dinero por el mismo medio de pago. Te escribimos al mail que pusiste
          {contact ? <> (y podés consultar a <b>{contact}</b> con el código)</> : null}.
        </p>
        <button type="button" className="mt-5 h-11 cursor-pointer rounded-full bg-black px-5 text-[15px] font-bold text-white" onClick={() => { void navigator.clipboard?.writeText(done.code); }}>Copiar código</button>
      </Plate>
    );

  return (
    <section>
      <h2 className="flyer text-[34px]">Pedir la cancelación</h2>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
        <Field label="Nombre y apellido" error={err('name')} errorId="rg-name-err">{input('name', { autoComplete: 'name' })}</Field>
        <Field label="DNI" error={err('dni')} errorId="rg-dni-err">{input('dni', { inputMode: 'numeric' })}</Field>
        <Field label="Mail con el que compraste" error={err('email')} errorId="rg-email-err">{input('email', { type: 'email', autoComplete: 'email' })}</Field>
        <Field label="Número de compra (opcional)" hint="Está en el mail de la compra.">{input('order')}</Field>
        {error && <p role="alert" className="text-sm text-bad-ink">{error}</p>}
        <Pill type="submit" loading={busy} className="mt-2 w-full">Quiero arrepentirme</Pill>
      </form>
    </section>
  );
}

export default withBoundary(RegretForm, 'web:arrepentimiento');
