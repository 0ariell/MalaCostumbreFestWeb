import { useState, type SyntheticEvent } from 'react';
import { api } from '@/lib/data';
import { auth } from '@/lib/data/auth';
import { Button } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';
import { Toaster, toast } from '@/components/ui/toast';

function next(home: string) {
  const n = new URLSearchParams(location.search).get('next');
  const target = new URL(n || home, location.origin);
  location.href = target.origin === location.origin ? target.href : home;
}
export default function AuthForm({ mode }: { mode: 'login' | 'registro' }) {
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [recover, setRecover] = useState(false);
  const [f, setF] = useState({ name: '', dni: '', email: '', password: '', birthDate: '', phone: '' });

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (recover) {
        await auth.recover(f.email);
        toast('Si existe una cuenta con ese correo, vas a recibir instrucciones para recuperar el acceso.');
        setRecover(false);
        return;
      }
      const result = mode === 'login' ? await api.loginWithEmail(f.email, f.password) : await api.register(f);
      if (!result.ok) { toast(result.error, 'bad'); return; }
      if (mode === 'registro' && result.value.home.includes('registrado')) {
        toast('Revisá tu correo para confirmar la cuenta antes de ingresar.');
        location.href = result.value.home;
        return;
      }
      next(result.value.home);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'No se pudo completar la solicitud.', 'bad');
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-lg">
      <Card as="section" className="p-6 sm:p-8">
        <h1 className="mb-2 text-3xl font-bold">{recover ? 'Recuperar acceso' : mode === 'login' ? 'Ingresar a mi cuenta' : 'Crear una cuenta'}</h1>
        <p className="mb-6 text-sm text-muted">{recover ? 'Te enviaremos un correo para restablecer la contraseña.' : mode === 'login' ? 'Ingresá con tu correo electrónico y contraseña.' : 'Completá tus datos para registrarte.'}</p>
        {typeof window !== 'undefined' && new URLSearchParams(location.search).has('registrado') && <p className="mb-4 rounded-lg bg-surface-2 p-3 text-sm">Si te registraste, revisá tu correo para confirmar el acceso.</p>}
        <form onSubmit={submit} className="flex flex-col gap-4">
          {mode === 'registro' && !recover && <>
            <Field label="Nombre y apellido"><input className="input" required autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="DNI"><input className="input" required inputMode="numeric" value={f.dni} onChange={e => setF({ ...f, dni: e.target.value })} /></Field>
              <Field label="Fecha de nacimiento"><input className="input" type="date" required value={f.birthDate} onChange={e => setF({ ...f, birthDate: e.target.value })} /></Field>
            </div>
            <Field label="Celular (opcional)"><input className="input" type="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
          </>}
          <Field label="Correo electrónico"><input className="input" type="email" required autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
          {!recover && <Field label="Contraseña" hint={mode === 'registro' ? 'Usá 12 caracteres o más.' : undefined}>
            <div className="relative">
              <input className="input pr-20" type={showPassword ? 'text' : 'password'} required minLength={mode === 'registro' ? 12 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
              <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-2 text-sm text-muted" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
          </Field>}
          <Button type="submit" variant="primary" loading={busy}>{recover ? 'Enviar instrucciones' : mode === 'login' ? 'Ingresar' : 'Crear cuenta'}</Button>
        </form>
        {mode === 'login' && <button type="button" className="mt-4 text-sm text-chrome underline" onClick={() => setRecover(!recover)}>{recover ? 'Volver al inicio de sesión' : 'Olvidé mi contraseña'}</button>}
        <p className="mt-5 text-sm text-muted">{mode === 'login' ? <>¿No tenés cuenta? <a className="text-ink underline" href="/registro">Registrate</a></> : <>¿Ya tenés cuenta? <a className="text-ink underline" href="/login">Ingresá</a></>}</p>
      </Card>
      <Toaster />
    </div>
  );
}
