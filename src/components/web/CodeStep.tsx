import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { auth } from '@/lib/data/auth';
import { Field } from '@/components/ui/primitives';
import { Flyer, Pill } from './ui';
import { Turnstile, useTurnstile } from './Turnstile';

/**
 * Código que llega por mail (decisión 028): lo usan la compra sin contraseña y el ingreso. Se queda en la misma pantalla,
 * así no se pierde la compra. El largo lo define Supabase (6 a 10 números): por eso no se envía solo al sexto.
 */
export function CodeStep({ email, action, note, resend, onBack, onDone }: {
  email: string;
  /** Qué dice el botón: lo que pasa después de confirmar. */
  action: string;
  note?: string;
  /** Devuelve false si todavía no se puede mandar otro (sirve el último). */
  resend: (captchaToken?: string) => Promise<boolean>;
  onBack: () => void;
  onDone: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [wait, setWait] = useState(60);
  const input = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLElement>(null);
  const bots = useTurnstile();
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (busy) return;
    setMsg('');
    if (code.length < 6) { setError('Escribí el código completo que te llegó por mail.'); input.current?.focus(); return; }
    setBusy(true); setError('');
    try { await auth.verifyCode(email, code); onDone(); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo confirmar. Probá de nuevo.'); setBusy(false); input.current?.focus(); }
  }
  async function again() {
    setError(''); setMsg('');
    setWait(60);
    try { const sent = await resend(bots.take()); setCode(''); setMsg(sent ? 'Te mandamos otro. Usá el último que te llegó.' : 'Hace un momento salió uno. Usá el último que te llegó.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo mandar. Probá de nuevo.'); }
  }

  return (
    <section ref={top} className="scroll-mt-20" aria-labelledby="codigo-titulo">
      <h2 id="codigo-titulo"><Flyer as="span" size="md">Revisá tu mail</Flyer></h2>
      <p className="mt-3 text-[17px] text-white/85">Mandamos un código a <b className="text-white [overflow-wrap:anywhere]">{email}</b>. Escribilo acá, sin cerrar esta pantalla.</p>
      <form onSubmit={submit} noValidate className="mt-6 flex max-w-md flex-col gap-4">
        <Field label="Código" error={error} errorId="codigo-err">
          <input ref={input} id="codigo" className="input num text-center text-[28px] font-extrabold tracking-[0.2em]" inputMode="numeric" autoComplete="one-time-code" maxLength={12}
            value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 10)); setError(''); }}
            aria-invalid={error ? true : undefined} aria-describedby={error ? 'codigo-err' : undefined} />
        </Field>
        <Pill type="submit" loading={busy} className="w-full">{action}</Pill>
        {note && <p className="text-center text-[14px] text-muted">{note}</p>}
        <Turnstile state={bots} action="codigo" />
        <p className="mt-2 text-[15px] text-muted">Puede tardar un minuto. Si no aparece, mirá en Spam o Promociones.</p>
        <div className="flex flex-wrap gap-2">
          <Pill tone="outline" size="sm" disabled={wait > 0 || busy} onClick={() => void again()}>{wait ? `Mandar otro en ${wait} s` : 'Mandar otro código'}</Pill>
          <Pill tone="quiet" size="sm" disabled={busy} onClick={onBack}>Cambiar el mail</Pill>
        </div>
        {msg && <p role="status" className="text-[15px] text-muted">{msg}</p>}
      </form>
    </section>
  );
}
