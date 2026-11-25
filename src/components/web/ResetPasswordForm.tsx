import { useEffect, useState, type SyntheticEvent } from 'react';
import { auth } from '@/lib/data/auth';
import { MIN_PASSWORD, passwordIssue } from '@/lib/domain/validation';
import { Field } from '@/components/ui/primitives';
import { Flyer, Pill, PillLink, WebPage } from './ui';
import { withBoundary } from '@/lib/monitoring';
import { LoadingState } from '@/components/ui/LoadingState';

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
  if (link === undefined) return <WebPage><LoadingState label="Revisando el enlace…" className="min-h-64 items-center text-center" /></WebPage>;
  return (
    <WebPage>
      <section className="mx-auto w-full max-w-[460px]">
        {done ? (
          <>
            <Flyer size="lg">Contraseña guardada</Flyer>
            <p className="mt-3 mb-8 text-[16px] text-muted">Ya podés ingresar con tu mail y la contraseña nueva.</p>
            <PillLink href="/login" className="w-full">Ingresar</PillLink>
          </>
        ) : link === null ? (
          <>
            <Flyer size="lg">El link no sirve</Flyer>
            <p className="mt-3 mb-8 text-[16px] text-muted">Venció o ya se usó. Pedí uno nuevo desde "Olvidé mi contraseña" y abrilo desde el último mail que te llegue.</p>
            <PillLink href="/login" className="w-full">Pedir un link nuevo</PillLink>
          </>
        ) : (
          <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
            <div>
              <Flyer size="lg">{invite ? 'Bienvenido al equipo' : 'Contraseña nueva'}</Flyer>
              <p className="mt-3 text-[16px] text-muted">{invite ? 'Elegí una contraseña para tu cuenta: con ella entrás al panel.' : 'Elegí una contraseña nueva para tu cuenta.'}</p>
            </div>
            {error && <p role="alert" className="rounded-[14px] bg-bad-soft px-4 py-3 text-[15px]">{error}</p>}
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
                <button type="button" className="absolute top-1/2 right-1.5 h-11 -translate-y-1/2 cursor-pointer rounded-full px-3 text-sm font-semibold text-muted hover:text-white" aria-pressed={show} onClick={() => setShow(!show)}>
                  {show ? 'Ocultar' : 'Mostrar'}
                </button>
              </span>
            </Field>
            <Pill type="submit" loading={busy} disabled={link === undefined} className="w-full">Guardar contraseña</Pill>
          </form>
        )}
      </section>
    </WebPage>
  );
}

export default withBoundary(ResetPasswordForm, 'web:restablecer');
