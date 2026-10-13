import { useState, type FormEvent } from 'react';
import { api, isDemo } from '@/lib/data';
import { DEMO_USERS } from '@/lib/data/mock/seed';
import { Button } from '@/components/ui/Button';
import { Card, Field } from '@/components/ui/primitives';
import { Toaster, toast } from '@/components/ui/toast';

const DEMO = [
  { id: DEMO_USERS.owner, label: 'Owner', desc: 'Todo el control: ventas, caja, configuración' },
  { id: DEMO_USERS.tomi, label: 'Organizador de públicas', desc: 'Tomás Rivero y su equipo' },
  { id: DEMO_USERS.juani, label: 'Pública', desc: 'Juani Cabrera: link, ventas, efectivo, lista' },
  { id: DEMO_USERS.puerta, label: 'Puerta', desc: 'Escaneo de QR y control de aforo' },
  { id: DEMO_USERS.barra, label: 'Barra', desc: 'Cobro con saldo de la entrada' },
  { id: DEMO_USERS.martina, label: 'Cliente', desc: 'Martina López y sus entradas' },
];

function next(home: string) {
  const n = new URLSearchParams(location.search).get('next');
  location.href = n && n.startsWith('/') && !n.startsWith('//') ? n : home;
}

export default function AuthForm({ mode }: { mode: 'login' | 'registro' }) {
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: '', dni: '', email: '', password: '', birthDate: '', phone: '' });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = mode === 'login' ? await api.loginWithEmail(f.email, f.password) : await api.register(f);
    setBusy(false);
    if (!res.ok) return toast(res.error, 'bad');
    next(res.value.home);
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-[1fr_1fr]">
      <Card as="section" className="p-6">
        <div className="eyebrow">{mode === 'login' ? 'Ingresá' : 'Creá tu cuenta'}</div>
        <h1 className="display mt-1.5 mb-5 text-xl">{mode === 'login' ? 'Tu cuenta' : 'Registrate'}</h1>
        <form onSubmit={submit} className="flex flex-col gap-3.5">
          {mode === 'registro' && (
            <>
              <Field label="Nombre y apellido"><input id="au-name" className="input" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="DNI"><input id="au-dni" className="input" required inputMode="numeric" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
                <Field label="Fecha de nacimiento"><input id="au-birth" className="input" type="date" required value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} /></Field>
              </div>
              <Field label="Celular"><input id="au-phone" className="input" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            </>
          )}
          <Field label="Mail"><input id="au-email" className="input" type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Contraseña" hint={mode === 'registro' ? 'Mínimo 8 caracteres.' : undefined}>
            <input id="au-pass" className="input" type="password" required minLength={mode === 'registro' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </Field>
          <Button type="submit" variant="primary" loading={busy}>{mode === 'login' ? 'Ingresar' : 'Crear cuenta'}</Button>
        </form>
        {mode === 'login' && (
          <div className="mt-3 grid gap-2">
            <Button variant="secondary" onClick={() => (f.email.includes('@') ? toast(`Te mandamos un link de acceso a ${f.email} (simulado)`) : toast('Escribí tu mail arriba y te mandamos un link.', 'bad'))}>Mandarme un link al mail</Button>
            <Button variant="ghost" onClick={() => toast('El acceso con Google se activa cuando conectemos Supabase.', 'bad')}>Continuar con Google</Button>
          </div>
        )}
        <p className="mt-5 text-sm text-muted">
          {mode === 'login' ? <>¿No tenés cuenta? <a className="text-violet-hi underline" href="/registro">Registrate</a></> : <>¿Ya tenés cuenta? <a className="text-violet-hi underline" href="/login">Ingresá</a></>}
        </p>
      </Card>

      {isDemo && (
        <Card as="section" className="p-6">
          <div className="eyebrow">Prototipo</div>
          <h2 className="mt-1.5 mb-1 font-semibold">Entrar con una cuenta de prueba</h2>
          <p className="mb-4 text-sm text-muted">Cada cuenta tiene un rol distinto y ve un panel distinto.</p>
          <div className="grid gap-2">
            {DEMO.map((d) => (
              <button key={d.id} onClick={async () => { const r = await api.loginAsDemo(d.id); if (r.ok) next(r.value.home); }} className="cursor-pointer rounded-xl border border-line bg-surface-2 px-4 py-3 text-left hover:border-violet">
                <b className="block">{d.label}</b>
                <span className="text-xs text-muted">{d.desc}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
      <Toaster />
    </div>
  );
}
