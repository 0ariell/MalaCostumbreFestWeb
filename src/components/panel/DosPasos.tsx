import { useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { SITE_SEED } from '@/config/siteIdentity';
import { useSession } from '@/lib/data';
import { auth, authStore } from '@/lib/data/auth';
import { enrollTotp, verifyTotp } from '@/lib/data/mfa';
import { mfaNeed, tokenAal, verifiedTotp, type MfaNeed } from '@/lib/domain/mfa';
import { Button } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';
import { Star } from '@/components/ui/Star';

/**
 * F9.1 · Segundo paso de los dueños (decisión D9). En el panel se pide activarlo antes de entrar; en la puerta y la
 * barra solo se pide el código si ya está activado (de noche, sin señal, no se frena a nadie por activarlo).
 */
function useMfaState() {
  const raw = useSyncExternalStore(authStore.subscribe, authStore.sessionSnapshot, authStore.sessionSnapshot);
  return useMemo(() => ({ aal: tokenAal(raw?.access_token), verified: verifiedTotp(raw?.user.factors) }), [raw]);
}

export function useMfaNeed(askToActivate: boolean): MfaNeed {
  const session = useSession();
  const st = useMfaState();
  if (!session.ready || !session.user) return 'ok';
  return mfaNeed({ aal: st.aal, verifiedFactors: st.verified.length, owner: session.roles.includes('owner'), askToActivate });
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo completar. Probá de nuevo.');

function CodeForm({ submit, label }: { submit: (code: string) => Promise<void>; label: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6) { setError('El código tiene 6 números.'); return; }
    setBusy(true); setError('');
    try { await submit(code); } catch (err) { setError(errorText(err)); setCode(''); } finally { setBusy(false); }
  }
  return (
    <form className="flex flex-col gap-3 text-left" onSubmit={onSubmit} noValidate>
      <Field label="Código de 6 números">
        <input className="input code text-center text-[22px] tracking-[0.3em] num" inputMode="numeric" autoComplete="one-time-code" name="codigo"
          maxLength={12} value={code} aria-invalid={error ? true : undefined} aria-describedby={error ? 'dp-error' : undefined}
          onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} />
      </Field>
      <p id="dp-error" role="alert" className="min-h-5 text-[13px] text-bad-ink">{error}</p>
      <Button type="submit" variant="primary" size="lg" loading={busy} disabled={busy}>{busy ? 'Revisando…' : label}</Button>
    </form>
  );
}

export function DosPasos({ need, next }: { need: Exclude<MfaNeed, 'ok'>; next: string }) {
  const session = useSession();
  const st = useMfaState();
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string; uri: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [copied, setCopied] = useState(false);
  async function leave() { await auth.logout(); location.href = `/login?next=${encodeURIComponent(next)}`; }
  async function start() {
    setStarting(true); setStartError('');
    try { setSetup(await enrollTotp()); } catch (e) { setStartError(errorText(e)); } finally { setStarting(false); }
  }
  async function copy(secret: string) {
    try { await navigator.clipboard.writeText(secret); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* se puede copiar a mano */ }
  }
  const factor = st.verified[0];
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-sm p-6">
        <a href="/" className="display mb-5 inline-flex items-center gap-2 text-[13px]"><Star size={12} className="text-chrome" />{SITE_SEED.identity.name || 'Panel'}</a>
        {need === 'verificar' && factor ? (<>
          <h1 className="mb-2 text-xl font-bold text-balance">Escribí el código de tu app</h1>
          <p className="mb-5 text-[15px] text-muted">Abrí tu app de verificación (Google Authenticator, Authy o la que uses) y escribí los 6 números de Mala Costumbre.</p>
          <CodeForm label="Entrar" submit={(code) => verifyTotp(factor.id, code)} />
        </>) : !setup ? (<>
          <h1 className="mb-2 text-xl font-bold text-balance">Protegé tu cuenta de dueño</h1>
          <p className="mb-4 text-[15px] text-muted">Desde tu cuenta se ve y se mueve la plata. Por eso, además de la contraseña, vas a entrar con un código que te da una app del celular: aunque alguien sepa tu contraseña, no puede entrar.</p>
          <ol className="mb-5 flex list-decimal flex-col gap-1.5 pl-5 text-[15px]">
            <li>Instalá una app de verificación: Google Authenticator, Authy o la que ya uses.</li>
            <li>Escaneá el código que te mostramos (o cargá la clave a mano).</li>
            <li>Escribí los 6 números que te da la app.</li>
          </ol>
          <p role="alert" className="mb-2 min-h-5 text-[13px] text-bad-ink">{startError}</p>
          <Button variant="primary" size="lg" className="w-full" loading={starting} disabled={starting} onClick={() => void start()}>{starting ? 'Preparando…' : 'Empezar'}</Button>
        </>) : (<>
          <h1 className="mb-2 text-xl font-bold text-balance">Escaneá este código con la app</h1>
          <p className="mb-4 text-[15px] text-muted">En la app tocá “Agregar” o “+” y elegí escanear un código QR.</p>
          {setup.qr && <img src={setup.qr} alt="Código QR para la app de verificación" width={192} height={192} className="mx-auto mb-4 size-48 rounded-[var(--radius-ctl)] bg-white p-2" />}
          {setup.uri && <a href={setup.uri} className="mb-3 block text-center text-[15px] font-semibold text-chrome underline underline-offset-4">¿Estás en este mismo celular? Abrir en la app</a>}
          <details className="mb-5 text-[14px] text-muted">
            <summary className="cursor-pointer py-2">No puedo escanear: cargar la clave a mano</summary>
            <p className="mb-2">Elegí “Ingresar una clave”, poné de nombre “Mala Costumbre” y copiá esta clave:</p>
            <div className="flex items-center gap-2">
              <code className="code min-w-0 flex-1 rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2 text-[13px] break-all text-ink" translate="no">{setup.secret}</code>
              <Button size="sm" onClick={() => void copy(setup.secret)}>{copied ? 'Copiada' : 'Copiar'}</Button>
            </div>
          </details>
          <CodeForm label="Activar y entrar" submit={(code) => verifyTotp(setup.id, code)} />
        </>)}
        <p className="mt-5 border-t border-line pt-4 text-[13px] text-muted">
          Entraste como <b className="break-all text-ink">{session.user?.email}</b>.{' '}
          <button type="button" className="cursor-pointer text-ink underline underline-offset-2 hover:text-chrome" onClick={() => void leave()}>Salir</button>
        </p>
      </Card>
    </div>
  );
}
