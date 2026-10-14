import { useState, type SyntheticEvent } from 'react';
import { EVENT_CONTENT } from '@/config/event';
import { dniIssue, emailIssue, nameIssue, normalizeDni } from '@/lib/domain/validation';
import { Button } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';
import { withBoundary } from '@/lib/monitoring';

type Key = 'name' | 'dni' | 'email' | 'order';

/**
 * Pedido de arrepentimiento sin registro. Mientras no haya un mail del proyecto
 * definido (plan maestro §11) se explica en vez de mostrar un formulario que no llega a nadie.
 * Con mail: arma el pedido y abre el correo del usuario con todo cargado.
 */
function RegretForm() {
  const to = EVENT_CONTENT.contactEmail;
  const [f, setF] = useState<Record<Key, string>>({ name: '', dni: '', email: '', order: '' });
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const issues = { name: nameIssue(f.name), dni: dniIssue(f.dni), email: emailIssue(f.email), order: '' };

  if (!to)
    return (
      <Card className="p-6">
        <h2 className="text-xl font-semibold">Todavía no hay compras</h2>
        <p className="mt-2 text-[15px] text-muted">La venta de entradas todavía no abrió. Cuando abra, desde acá vas a poder pedir la cancelación de tu compra.</p>
      </Card>
    );

  function submit(e: SyntheticEvent) {
    e.preventDefault();
    setTouched(true);
    const bad = (Object.keys(issues) as Key[]).find((k) => issues[k]);
    if (bad) return document.getElementById(`rg-${bad}`)?.focus();
    const body = [`Quiero arrepentirme de mi compra de entradas para ${EVENT_CONTENT.name} (${EVENT_CONTENT.dateLong}).`, '', `Nombre: ${f.name.trim()}`, `DNI: ${normalizeDni(f.dni)}`, `Mail de compra: ${f.email.trim()}`, `Número de compra: ${f.order.trim() || 'no lo tengo'}`].join('\n');
    location.href = `mailto:${to}?subject=${encodeURIComponent('Botón de arrepentimiento')}&body=${encodeURIComponent(body)}`;
    setSent(true);
  }

  const err = (k: Key) => (touched ? issues[k] : '');
  const input = (k: Key, props: Record<string, unknown> = {}) => (
    <input id={`rg-${k}`} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={err(k) ? true : undefined} aria-describedby={err(k) ? `rg-${k}-err` : undefined} {...props} />
  );

  return (
    <Card as="section" className="p-6">
      <h2 className="text-xl font-semibold">Pedir la cancelación</h2>
      {sent ? (
        <p role="status" className="mt-3 text-[15px] text-muted">Se abrió tu correo con el pedido listo: tocá enviar. Si no se abrió, mandalo vos a <b className="text-ink">{to}</b>. Te respondemos con el código de trámite dentro de las 24 horas.</p>
      ) : (
        <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
          <Field label="Nombre y apellido" error={err('name')} errorId="rg-name-err">{input('name', { autoComplete: 'name' })}</Field>
          <Field label="DNI" error={err('dni')} errorId="rg-dni-err">{input('dni', { inputMode: 'numeric' })}</Field>
          <Field label="Mail con el que compraste" error={err('email')} errorId="rg-email-err">{input('email', { type: 'email', autoComplete: 'email' })}</Field>
          <Field label="Número de compra (opcional)" hint="Está en el mail de la compra.">{input('order')}</Field>
          <Button type="submit" variant="primary" size="lg" className="w-full">Quiero arrepentirme</Button>
        </form>
      )}
    </Card>
  );
}

export default withBoundary(RegretForm, 'web:arrepentimiento');
