import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { api } from '@/lib/data';
import { homeFor } from '@/lib/domain/permissions';
import { auth, authStore } from '@/lib/data/auth';
import { useBackToClose } from '@/lib/hooks/navigation';
import { partyDate } from '@/lib/data/supabase/partyDate';
import {
  MIN_PASSWORD, birthDateIssue, dniIssue, emailIssue, maskDate, nameIssue, normalizeDni, parseBirthDate, passwordIssue,
} from '@/lib/domain/validation';
import { Field } from '@/components/ui/primitives';
import { Check, Flyer, Pill, PillLink, WebPage } from './ui';
import { withBoundary } from '@/lib/monitoring';
import { Turnstile, useTurnstile } from './Turnstile';
import { CodeStep } from './CodeStep';

/**
 * Ingreso, registro y recuperación de contraseña (docs/historico/11-investigacion-ux.md §3):
 *  - se valida al salir de cada campo, no mientras se escribe (Wroblewski 2009);
 *  - el error va pegado al campo y dice cómo arreglarlo;
 *  - lo importante ("revisá tu mail") es una pantalla, no un aviso que se va solo.
 */
type Mode = 'login' | 'registro';
type View = 'form' | 'recover' | 'recover-sent' | 'check-email' | 'code' | 'code-sent';
type Key = 'name' | 'dni' | 'birth' | 'email' | 'phone' | 'password';

/**
 * Quien se registra desde el checkout y abre el link del mail (casi siempre en otra pestaña) no tiene el `next` de la URL:
 * se guarda a dónde iba, un día, y se usa cuando la cuenta queda confirmada.
 */
const NEXT_KEY = 'mc-auth-next';
function rememberNext() {
  const n = new URLSearchParams(location.search).get('next');
  if (n) try { localStorage.setItem(NEXT_KEY, JSON.stringify({ n, at: Date.now() })); } catch { /* sin storage */ }
}
function takeNext(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(NEXT_KEY) || 'null') as { n?: string; at?: number } | null;
    localStorage.removeItem(NEXT_KEY);
    return v?.n && Date.now() - Number(v.at) < 864e5 ? v.n : null;
  } catch { return null; }
}
function goNext(home: string) {
  const n = new URLSearchParams(location.search).get('next') ?? takeNext();
  const target = new URL(n || home, location.origin);
  // replace: después de ingresar, "atrás" no vuelve al formulario de ingreso (plan 13 · A.3).
  location.replace(target.origin === location.origin ? target.href : home);
}

function AuthForm({ mode }: { mode: Mode }) {
  const [view, setView] = useState<View>('form');
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [f, setF] = useState<Record<Key, string>>({ name: '', dni: '', birth: '', email: '', phone: '', password: '' });
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [serverError, setServerError] = useState('');
  const [params, setParams] = useState<URLSearchParams | null>(null);
  // Mayor de 18 el día de la fiesta: hasta saber cuál es, se compara con hoy.
  const [party, setParty] = useState(() => new Date());
  useEffect(() => { if (mode === 'registro') void partyDate().then(setParty); }, [mode]);
  const bots = useTurnstile();
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setParams(new URLSearchParams(location.search));
    // Si ya hay sesión, ir directo a donde iba (por ejemplo, al volver con "atrás").
    // (?cambiar=1: el panel ofrece "Ingresar con otra cuenta" y ahí sí se muestra el formulario.)
    const q = new URLSearchParams(location.search);
    if (mode === 'login' && q.has('recuperar')) {
      setView('recover');
      const account = authStore.snapshot();
      if (account) setF((current) => ({ ...current, email: account.email }));
      return;
    }
    if (authStore.snapshot() && !q.has('cambiar') && !location.hash.includes('access_token')) goNext('/mi-cuenta');
    // Llegó desde el link del mail de confirmación: cuando la sesión queda lista, sigue a donde iba (checkout, beneficio…).
    if (location.hash.includes('access_token')) void auth.bootstrap().then(() => { if (authStore.snapshot()) goNext('/mi-cuenta'); });
  }, []);
  // "Olvidé mi contraseña" se cierra con el botón atrás (vuelve al ingreso, no sale de la página).
  useBackToClose(view === 'recover' || view === 'code', () => setView('form'));
  useEffect(() => { if (serverError) alertRef.current?.focus(); }, [serverError]);

  const registering = mode === 'registro' && view === 'form';
  const fields: Key[] = view === 'recover' || view === 'code' ? ['email'] : registering ? ['name', 'dni', 'birth', 'email', 'password'] : ['email', 'password'];

  function issue(k: Key): string {
    switch (k) {
      case 'name': return nameIssue(f.name);
      case 'dni': return dniIssue(f.dni);
      case 'birth': return birthDateIssue(f.birth, party);
      case 'email': return emailIssue(f.email);
      case 'password': return registering ? passwordIssue(f.password) : f.password ? '' : 'Escribí tu contraseña.';
      default: return '';
    }
  }
  const errorOf = (k: Key) => (touched[k] ? issue(k) : '');
  const set = (k: Key, v: string) => setF((x) => ({ ...x, [k]: v }));
  const blur = (k: Key) => () => setTouched((t) => ({ ...t, [k]: true }));
  /** Props comunes de accesibilidad para cada input. */
  const a11y = (k: Key) => ({
    id: `auth-${k}`,
    name: k,
    onBlur: blur(k),
    'aria-invalid': errorOf(k) ? true : undefined,
    'aria-describedby': errorOf(k) ? `auth-${k}-err` : undefined,
  });

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setServerError('');
    const bad = fields.find((k) => issue(k));
    if (bad) {
      setTouched(Object.fromEntries(fields.map((k) => [k, true])));
      document.getElementById(`auth-${bad}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (registering) {
        // Puede enviar antes de que llegue la fecha: se vuelve a mirar con la de verdad.
        const day = await partyDate();
        setParty(day);
        if (birthDateIssue(f.birth, day)) { setTouched((t) => ({ ...t, birth: true })); document.getElementById('auth-birth')?.focus(); return; }
      }
      if (view === 'recover') {
        await auth.recover(f.email, bots.take());
        setView('recover-sent');
        return;
      }
      if (view === 'code') { await auth.sendCode(f.email, { captchaToken: bots.take() }); setView('code-sent'); return; }
      if (mode === 'registro') rememberNext();
      const result = mode === 'login'
        ? await api.loginWithEmail(f.email, f.password, bots.take())
        : await api.register({ name: f.name.trim(), dni: normalizeDni(f.dni), email: f.email.trim(), password: f.password, birthDate: parseBirthDate(f.birth)!, phone: f.phone.trim() || undefined, news, captchaToken: bots.take() });
      if (!result.ok) { setServerError(result.error); return; }
      if (mode === 'registro' && result.value.home.includes('registrado')) { setView('check-email'); return; }
      goNext(result.value.home);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'No se pudo completar. Probá de nuevo.');
    } finally { setBusy(false); }
  }

  if (view === 'check-email')
    return <CheckEmail email={f.email.trim()} onBack={() => { setView('form'); setServerError(''); }} />;

  if (view === 'recover-sent')
    return (
      <Shell>
        <Sent title="Revisá tu mail" email={f.email.trim()}>
          Si hay una cuenta con ese mail, te llega un link para crear una contraseña nueva. Vence en una hora.
        </Sent>
        <Pill tone="outline" className="mt-8 w-full" onClick={() => { setView('form'); setTouched({}); }}>Volver a ingresar</Pill>
      </Shell>
    );

  if (view === 'code-sent')
    return (
      <Shell>
        <CodeStep email={f.email.trim()} action="Ingresar" note="Si ese mail no tiene cuenta, no llega nada." resend={(t) => auth.sendCode(f.email, { captchaToken: t })}
          onBack={() => setView('code')} onDone={() => goNext(homeFor(authStore.rolesSnapshot()))} />
      </Shell>
    );

  const staff = params?.get('next')?.startsWith('/panel') || params?.get('next')?.startsWith('/staff');
  // Desde una invitación (equipo o invitado que solo mira): lo que importa es usar el mismo mail al que llegó.
  const title = view === 'recover' ? 'Recuperar contraseña' : view === 'code' ? 'Entrar con un código' : mode === 'login' ? (staff ? 'Ingresá al panel' : 'Ingresar') : 'Crear tu cuenta';
  const subtitle = view === 'recover'
    ? 'Escribí el mail de tu cuenta y te mandamos un link para crear una contraseña nueva.'
    : view === 'code' ? 'Escribí el mail de tu cuenta y te mandamos un código para entrar, sin contraseña.'
    : mode === 'login' ? (staff ? 'Con el mail al que te llegó la invitación y tu contraseña.' : 'Con el mail y la contraseña de tu cuenta.')
    : staff ? 'Usá el mismo mail al que te llegó la invitación: así el panel se abre solo. Te pedimos tus datos como a cualquier cuenta.'
    : 'Tus datos quedan guardados: comprar después te lleva un minuto. La entrada sale a tu nombre y se controla con tu DNI.';

  return (
    <Shell>
      <Flyer size="lg">{title}</Flyer>
      <p className="mt-3 mb-8 text-[16px] text-muted">{subtitle}</p>

      {params?.has('registrado') && mode === 'login' && view === 'form' && (
        <p className="mb-6 rounded-[14px] bg-chrome px-4 py-3 text-[15px] font-medium text-black">Cuenta creada. Confirmá tu mail con el link que te mandamos y después ingresá acá.</p>
      )}
      {serverError && (
        <div ref={alertRef} tabIndex={-1} role="alert" className="mb-6 rounded-[14px] bg-bad-soft px-4 py-3 text-[15px] text-ink outline-none">
          {serverError}
          {/no confirmaste/.test(serverError) && <ResendInline email={f.email.trim()} />}
        </div>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {registering && (
          <>
            <Field label="Nombre y apellido" hint="Como figura en tu DNI." error={errorOf('name')} errorId="auth-name-err">
              <input {...a11y('name')} className="input" autoComplete="name" autoCapitalize="words" value={f.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="DNI" hint="Sin puntos." error={errorOf('dni')} errorId="auth-dni-err">
                <input {...a11y('dni')} className="input" inputMode="numeric" autoComplete="off" placeholder="40123456" value={f.dni} onChange={(e) => set('dni', e.target.value)} />
              </Field>
              <Field label="Fecha de nacimiento" hint="Día/mes/año." error={errorOf('birth')} errorId="auth-birth-err">
                <input {...a11y('birth')} className="input" inputMode="numeric" autoComplete="bday" placeholder="20/03/1999" maxLength={10} value={f.birth} onChange={(e) => set('birth', maskDate(e.target.value))} />
              </Field>
            </div>
          </>
        )}
        <Field label="Mail" hint={registering ? (staff ? 'El mismo al que te llegó la invitación.' : 'Ahí te llegan las entradas.') : undefined} error={errorOf('email')} errorId="auth-email-err">
          <input {...a11y('email')} className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        {registering && (
          <Field label="Celular (opcional)" hint="Solo para avisarte si cambia algo de la fiesta.">
            <input id="auth-phone" className="input" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
        )}
        {view === 'form' && (
          <Field
            label="Contraseña"
            error={errorOf('password')}
            errorId="auth-password-err"
            hint={registering ? <PasswordMeter length={f.password.length} /> : undefined}
          >
            <span className="relative block">
              <input
                {...a11y('password')}
                className="input pr-24"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={f.password}
                onChange={(e) => set('password', e.target.value)}
              />
              <Pill tone="quiet" size="head"
                className="absolute top-1/2 right-1.5 -translate-y-1/2"
                aria-pressed={showPassword}
                aria-controls="auth-password"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? 'Ocultar' : 'Mostrar'}
              </Pill>
            </span>
          </Field>
        )}
        {mode === 'login' && view === 'form' && (
          <div className="-mt-1 flex flex-wrap gap-2">
            <Pill tone="outline" size="sm" onClick={() => { setView('recover'); setServerError(''); setTouched({}); }}>Olvidé mi contraseña</Pill>
            {!staff && <Pill tone="outline" size="sm" onClick={() => { setView('code'); setServerError(''); setTouched({}); }}>Entrar con un código</Pill>}
          </div>
        )}
        {registering && !staff && <Check id="auth-news" checked={news} onChange={setNews}>Avisame por mail de las próximas fechas. (Opcional)</Check>}
        {registering && (
          <p className="text-[13px] text-muted">
            Al crear tu cuenta aceptás los <a href="/terminos" target="_blank" className="text-white underline underline-offset-4">términos</a> y la{' '}
            <a href="/privacidad" target="_blank" className="text-white underline underline-offset-4">política de privacidad</a>. No compartimos tus datos.
          </p>
        )}
        <Turnstile state={bots} action={view === 'recover' ? 'recuperar' : view === 'code' ? 'codigo' : mode} />
        <Pill type="submit" loading={busy} className="mt-2 w-full">
          {view === 'recover' ? 'Mandarme el link' : view === 'code' ? 'Mandarme el código' : mode === 'login' ? 'Ingresar' : 'Crear cuenta'}
        </Pill>
      </form>

      <div className="mt-8 border-t border-line pt-6 text-[16px] text-muted">
        {view === 'recover' || view === 'code' ? (
          <Pill tone="outline" size="sm" onClick={() => { setView('form'); setServerError(''); }}>Volver a ingresar</Pill>
        ) : mode === 'login' ? (
          <>¿Primera vez? <PillLink tone="outline" size="sm" className="ml-2" href={`/registro${location.search}`}>Creá tu cuenta</PillLink></>
        ) : (
          <>¿Ya tenés cuenta? <PillLink tone="outline" size="sm" className="ml-2" href={`/login${location.search}`}>Ingresá</PillLink></>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <WebPage><section className="mx-auto w-full max-w-[460px]">{children}</section></WebPage>
  );
}

/** Progreso hacia el mínimo (NIST: largo antes que símbolos). */
function PasswordMeter({ length }: { length: number }) {
  const ok = length >= MIN_PASSWORD;
  return (
    <span className="flex items-center gap-2" aria-live="polite">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <span className={`block h-full rounded-full transition-[width] ${ok ? 'bg-ok' : 'bg-chrome'}`} style={{ width: `${Math.min(100, (length / MIN_PASSWORD) * 100)}%` }} />
      </span>
      {ok ? <span className="text-ok-ink">Largo suficiente</span> : <span>{length} de {MIN_PASSWORD} caracteres. Una frase corta sirve.</span>}
    </span>
  );
}

function Sent({ title, email, children }: { title: string; email: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center">
      <Flyer size="lg">{title}</Flyer>
      <p className="mt-2 text-[15px] text-muted">Lo mandamos a</p>
      <p className="mt-0.5 max-w-full truncate text-[17px] font-semibold">{email}</p>
      <p className="mt-4 text-[15px] text-muted">{children}</p>
      <p className="mt-3 text-[13px] text-muted">Puede tardar unos minutos. Si no aparece, mirá en Spam o Promociones.</p>
    </div>
  );
}

function CheckEmail({ email, onBack }: { email: string; onBack: () => void }) {
  return (
    <Shell>
      <Sent title="Confirmá tu mail" email={email}>
        Tocá el link del mail para activar tu cuenta. Después ingresás y listo.
      </Sent>
      <div className="mt-6 flex flex-col gap-2">
        <ResendButton email={email} />
        <Pill tone="outline" className="w-full" onClick={onBack}>Me equivoqué de mail</Pill>
      </div>
    </Shell>
  );
}

/** Reenviar con espera de 60 s, para no gastar el cupo de mails ni chocar con el límite. */
function useResend(email: string) {
  const [wait, setWait] = useState(0);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  async function send() {
    setMsg('');
    try { await auth.resendConfirmation(email); setMsg('Listo, te lo mandamos de nuevo.'); setWait(60); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo reenviar.'); }
  }
  return { wait, msg, send };
}

function ResendButton({ email }: { email: string }) {
  const { wait, msg, send } = useResend(email);
  return (
    <>
      <Pill className="w-full" disabled={wait > 0} onClick={send}>{wait ? `Reenviar en ${wait} s` : 'Reenviar el mail'}</Pill>
      {msg && <p role="status" className="text-center text-[13px] text-muted">{msg}</p>}
    </>
  );
}

function ResendInline({ email }: { email: string }) {
  const { wait, msg, send } = useResend(email);
  if (!email) return null;
  return (
    <span className="mt-2 block">
      <Pill tone="outline" size="head" disabled={wait > 0} onClick={send}>
        {wait ? `Reenviar en ${wait} s` : 'Reenviar el mail de confirmación'}
      </Pill>
      {msg && <span role="status" className="mt-1 block text-[13px] text-muted">{msg}</span>}
    </span>
  );
}

export default withBoundary(AuthForm, 'web:ingreso');
