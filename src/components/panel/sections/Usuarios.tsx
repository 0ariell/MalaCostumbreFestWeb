import { useState, type SyntheticEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { PERMISSIONS, ROLE_LABEL, ROLE_PERMISSIONS } from '@/lib/domain/permissions';
import { emailIssue } from '@/lib/domain/validation';
import { money } from '@/lib/domain/money';
import type { Role } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, EmptyState, Field, TableWrap } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report, toast } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { ConfirmButton } from '../ConfirmButton';
import { MoneyInput } from '@/components/ui/MoneyInput';

const STAFF: Role[] = ['owner', 'organizador', 'rrpp', 'puerta', 'barra'];
/** Qué hace cada rol, en una línea (para elegir sin dudar). */
const ROLE_HINT: Record<Role, string> = {
  owner: 'Ve y controla todo, igual que vos.',
  organizador: 'Arma su equipo de públicas, ve sus ventas y recibe su efectivo.',
  rrpp: 'Vende con su link y en efectivo, y anota su lista de invitados.',
  puerta: 'Escanea entradas y controla el ingreso.',
  barra: 'Cobra consumos con el saldo de las entradas.',
  cliente: '',
};
const SIGNUP_URL = typeof location !== 'undefined' ? `${location.origin}/registro` : '/registro';

/**
 * Accesos del equipo. Invitar = dejar anotado "este mail tiene este rol":
 * si ya tiene cuenta, entra al instante; si no, el acceso se activa solo cuando
 * se registra con ese mail. No depende de que llegue un mail.
 */
export default function Usuarios() {
  const db = useDB();
  const { user } = useSession();
  const [f, setF] = useState({ name: '', email: '', role: 'rrpp' as Role, parentId: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ email: string; applied: boolean } | null>(null);
  const staff = db.profiles.filter((p) => db.roles.some((r) => r.userId === p.id && r.role !== 'cliente'));
  const organizers = db.roles.filter((r) => r.role === 'organizador' && r.active).map((r) => db.profiles.find((p) => p.id === r.userId)).filter((p): p is NonNullable<typeof p> => !!p);
  const pending = (db.invitations ?? []).filter((i) => !i.acceptedAt);
  const emailError = touched ? emailIssue(f.email) : '';

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setTouched(true);
    if (emailIssue(f.email)) return document.getElementById('us-email')?.focus();
    setBusy(true);
    const res = await api.inviteUser({ ...f, parentId: f.role === 'rrpp' ? f.parentId || undefined : undefined });
    setBusy(false);
    if (!res.ok) return void report(res, '');
    setLast({ email: f.email.trim().toLowerCase(), applied: res.value.applied });
    toast(res.value.applied ? `Listo: ${f.email} ya tiene acceso` : `Anotado: cuando ${f.email} se registre, va a tener acceso`);
    setF({ ...f, name: '', email: '' });
    setTouched(false);
  }

  async function shareSignup() {
    const text = `Registrate en Mala Costumbre con tu mail para tener acceso al panel: ${SIGNUP_URL}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Link copiado'); }
    } catch { /* cancelado */ }
  }

  return (
    <>
      <PageHeader title="Accesos del equipo" description="Quién puede entrar al panel y qué puede hacer." />

      <Card as="section">
        <CardTitle>Sumar a alguien</CardTitle>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mail" hint="El mismo con el que se registra (o se va a registrar) en la web." error={emailError} errorId="us-email-err">
              <input id="us-email" className="input" type="email" inputMode="email" autoCapitalize="none" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} onBlur={() => setTouched(true)} aria-invalid={emailError ? true : undefined} aria-describedby={emailError ? 'us-email-err' : undefined} />
            </Field>
            <Field label="Nombre (opcional)" hint="Para reconocerlo en la lista hasta que se registre.">
              <input id="us-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Rol</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {STAFF.map((r) => (
                <label key={r} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-[var(--radius-ctl)] border px-3 py-2.5 ${f.role === r ? 'border-chrome bg-chrome/8' : 'border-line-strong'}`}>
                  <input type="radio" name="role" className="mt-1 accent-violet" checked={f.role === r} onChange={() => setF({ ...f, role: r })} />
                  <span><span className="block text-[15px] font-medium">{ROLE_LABEL[r]}</span><span className="block text-[13px] text-muted">{ROLE_HINT[r]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          {f.role === 'rrpp' && organizers.length > 0 && (
            <Field label="Responde a" hint="El organizador que recibe su efectivo y ve sus ventas.">
              <select id="us-parent" className="input" value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
                <option value="">Directo a los dueños</option>
                {organizers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={busy}>Dar acceso</Button>
            <span className="text-[13px] text-muted">No se manda ningún mail: el acceso queda anotado.</span>
          </div>
        </form>
        {last && !last.applied && (
          <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-violet/12 px-4 py-3 text-[15px]">
            <span><b>{last.email}</b> todavía no tiene cuenta. Mandale el link para registrarse: apenas lo haga, entra con este rol.</span>
            <Button size="sm" onClick={shareSignup}><Icon name="share" size={16} />Mandar link</Button>
          </div>
        )}
      </Card>

      {pending.length > 0 && (
        <Card as="section" className="mt-4">
          <CardTitle>Esperando que se registren</CardTitle>
          <ul className="flex flex-col">
            {pending.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-0">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium">{i.name || i.email}</span>
                  <span className="block truncate text-[13px] text-muted">{i.name ? `${i.email} · ` : ''}{ROLE_LABEL[i.role]}</span>
                </span>
                <span className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={shareSignup}>Mandar link</Button>
                  <ConfirmButton label="Cancelar" confirm="¿Cancelar?" onConfirm={async () => report(await api.cancelInvitation(i.id), 'Invitación cancelada')} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card as="section" className="mt-4">
        <CardTitle>Equipo</CardTitle>
        {staff.length === 0 ? (
          <EmptyState title="Todavía no hay nadie más">Sumá a tus públicas, a quien controla la puerta y a la barra con el formulario de arriba.</EmptyState>
        ) : (
          <ul className="flex flex-col">
            {staff.map((p) => <Member key={p.id} profileId={p.id} self={p.id === user?.id} organizers={organizers} />)}
          </ul>
        )}
      </Card>

      <details className="card group mt-4 p-0">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-5 font-semibold">
          Qué puede hacer cada rol <Icon name="chevron" size={18} className="text-muted transition-transform group-open:rotate-90" />
        </summary>
        <div className="px-5 pb-5">
          <TableWrap>
            <thead><tr><th>Permiso</th>{STAFF.map((r) => <th key={r} className="text-center">{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>
              {(Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((k) => k !== 'tickets.own').map((k) => (
                <tr key={k}>
                  <td>{PERMISSIONS[k]}</td>
                  {STAFF.map((r) => <td key={r} className="text-center">{ROLE_PERMISSIONS[r].includes(k) ? <span className="text-ok-ink" aria-label="Sí">●</span> : <span className="text-faint" aria-label="No">·</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <p className="mt-3 text-xs text-faint">Estos permisos los aplica la base de datos, no solo la pantalla.</p>
        </div>
      </details>
    </>
  );
}

function Member({ profileId, self, organizers }: { profileId: string; self: boolean; organizers: { id: string; name: string }[] }) {
  const db = useDB();
  const p = db.profiles.find((x) => x.id === profileId)!;
  const rs = db.roles.filter((r) => r.userId === p.id && r.role !== 'cliente');
  const active = rs.some((r) => r.active);
  const promoter = db.promoters.find((x) => x.userId === p.id);
  const rrpp = rs.find((r) => r.role === 'rrpp');
  const [limits, setLimits] = useState({ guestQuota: promoter?.guestQuota ?? 0, cashLimit: promoter?.cashLimit ?? 0 });
  const [open, setOpen] = useState(false);
  const dirty = promoter && (limits.guestQuota !== promoter.guestQuota || limits.cashLimit !== promoter.cashLimit);
  const link = promoter && typeof location !== 'undefined' ? `${location.origin}/r/${promoter.slug}` : '';

  return (
    <li className={`border-b border-line py-3 last:border-0 ${active ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{p.name}{self && <span className="ml-1.5 text-[13px] font-normal text-muted">(vos)</span>}</p>
          <p className="truncate text-[13px] text-muted">{p.email}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {rs.map((r) => <Badge key={r.role} tone={r.role === 'owner' ? 'vio' : 'neutral'}>{ROLE_LABEL[r.role]}</Badge>)}
            {!active && <Badge tone="bad">Sin acceso</Badge>}
            {promoter && <Badge>Código {promoter.code}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {promoter && <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Cerrar' : 'Ajustes'}</Button>}
          {!self && (active
            ? <ConfirmButton label="Quitar acceso" confirm="¿Quitar acceso?" onConfirm={async () => report(await api.setUserActive(p.id, false), `${p.name} ya no tiene acceso`)} />
            : <Button size="sm" onClick={async () => report(await api.setUserActive(p.id, true), `${p.name} tiene acceso de nuevo`)}>Devolver acceso</Button>)}
        </div>
      </div>
      {open && promoter && (
        <div className="mt-3 grid gap-3 rounded-[var(--radius-ctl)] bg-surface-2 p-3 sm:grid-cols-2">
          <Field label="Cupo de invitados (lista free)"><input className="input num" type="number" inputMode="numeric" min={0} value={limits.guestQuota} onChange={(e) => setLimits({ ...limits, guestQuota: Number(e.target.value) })} /></Field>
          <Field label="Tope de efectivo sin rendir ($)" hint={`Hoy: ${money(promoter.cashLimit)}`}><MoneyInput className="input num" value={limits.cashLimit} onChange={(e) => setLimits({ ...limits, cashLimit: Number(e.target.value) })} /></Field>
          {rrpp && organizers.length > 0 && (
            <Field label="Responde a">
              <select className="input" value={rrpp.parentId ?? ''} onChange={async (e) => report(await api.setRoleParent(p.id, e.target.value || null), 'Listo')}>
                <option value="">Directo a los dueños</option>
                {organizers.filter((o) => o.id !== p.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-col justify-end gap-2">
            {link && <p className="truncate text-[13px] text-muted">Link de venta: <span className="code text-ink">{link.replace(/^https?:\/\//, '')}</span></p>}
            {dirty && <Button size="sm" variant="primary" onClick={async () => report(await api.updatePromoter(p.id, limits), 'Límites guardados')}>Guardar límites</Button>}
          </div>
        </div>
      )}
    </li>
  );
}
