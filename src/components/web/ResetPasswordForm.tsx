import { useState, type SyntheticEvent } from 'react';
import { auth } from '@/lib/data/auth';
import { Button } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';

export default function ResetPasswordForm() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 12) return setError('La contraseña debe tener al menos 12 caracteres.');
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    const params = new URLSearchParams(location.hash.slice(1));
    const token = params.get('access_token');
    const type = params.get('type');
    if (!token || !['recovery','invite'].includes(type || '')) return setError('El enlace es inválido o venció. Solicitá uno nuevo.');
    setBusy(true);
    try {
      await auth.updatePassword(password, token);
      history.replaceState(null, '', '/restablecer');
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar la contraseña.'); }
    finally { setBusy(false); }
  }
  return <Card className="mx-auto max-w-lg p-6 sm:p-8">
    <h1 className="mb-3 text-2xl font-bold">Crear nueva contraseña</h1>
    {done ? <><p className="text-muted">Tu contraseña se actualizó. Ahora podés ingresar.</p><a href="/login" className="mt-4 inline-block text-chrome underline">Ir a iniciar sesión</a></> :
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <p className="text-sm text-muted">Elegí una contraseña nueva para tu cuenta.</p>
        <Field label="Contraseña nueva"><input className="input" type="password" required minLength={12} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} /></Field>
        <Field label="Repetir contraseña"><input className="input" type="password" required minLength={12} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <Button type="submit" variant="primary" loading={busy}>Guardar nueva contraseña</Button>
      </form>}
  </Card>;
}
