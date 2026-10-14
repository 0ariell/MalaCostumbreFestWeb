import { useEffect, useState, type SyntheticEvent } from 'react';
import { auth } from '@/lib/data/auth';
import { MIN_PASSWORD, passwordIssue } from '@/lib/domain/validation';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';
import { withBoundary } from '@/lib/monitoring';

/** Nueva contraseña desde el link del mail (recuperación o invitación al equipo). */
function ResetPasswordForm() {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [link, setLink] = useState<{ token: string; type: string } | null | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const token = params.get('access_token');
    const type = params.get('type') || '';
    setLink(token && ['recovery', 'invite'].includes(type) ? { token, type } : null);
  }, []);

  const issue = passwordIssue(password);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setTouched(true);
    setError('');
    if (issue || !link) return;
    setBusy(true);
    try {
      await auth.updatePassword(password, link.token);
      history.replaceState(null, '', '/restablecer');
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar la contraseña.'); }
    finally { setBusy(false); }
  }

  const invite = link?.type === 'invite';
  return (
    <div className="mx-auto w-full max-w-[440px]">
      <Card className="p-6 sm:p-8">
        {done ? (
          <>
            <h1 className="text-[26px] leading-tight font-bold [font-stretch:110%]">Contraseña guardada</h1>
            <p className="mt-2 mb-6 text-[15px] text-muted">Ya podés ingresar con tu mail y la contraseña nueva.</p>
            <LinkButton href="/login" variant="primary" size="lg" className="w-full">Ingresar</LinkButton>
          </>
        ) : link === null ? (
          <>
            <h1 className="text-[26px] leading-tight font-bold [font-stretch:110%]">El link no sirve</h1>
            <p className="mt-2 mb-6 text-[15px] text-muted">Venció o ya se usó. Pedí uno nuevo desde "Olvidé mi contraseña" y abrilo desde el último mail que te llegue.</p>
            <LinkButton href="/login" variant="primary" size="lg" className="w-full">Pedir un link nuevo</LinkButton>
          </>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
            <div>
              <h1 className="text-[28px] leading-tight font-bold [font-stretch:110%]">{invite ? 'Bienvenido al equipo' : 'Contraseña nueva'}</h1>
              <p className="mt-1.5 text-[15px] text-muted">{invite ? 'Elegí una contraseña para tu cuenta del equipo.' : 'Elegí una contraseña nueva para tu cuenta.'}</p>
            </div>
            {error && <p role="alert" className="rounded-[var(--radius-ctl)] border border-bad/40 bg-bad-soft px-4 py-3 text-[15px]">{error}</p>}
            <Field
              label="Contraseña nueva"
              error={touched && issue ? issue : ''}
              errorId="rp-err"
              hint={`Mínimo ${MIN_PASSWORD} caracteres. Una frase corta es fácil de recordar y difícil de adivinar.`}
            >
              <span className="relative block">
                <input
                  id="rp-password"
                  className="input pr-24"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => setTouched(true)}
                  aria-invalid={touched && issue ? true : undefined}
                  aria-describedby={touched && issue ? 'rp-err' : undefined}
                />
                <button type="button" className="absolute top-1/2 right-1 h-10 -translate-y-1/2 cursor-pointer px-3 text-sm font-medium text-muted hover:text-ink" aria-pressed={show} onClick={() => setShow(!show)}>
                  {show ? 'Ocultar' : 'Mostrar'}
                </button>
              </span>
            </Field>
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={link === undefined} className="w-full">Guardar contraseña</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

export default withBoundary(ResetPasswordForm, 'web:restablecer');
