import { activeEventId } from '@/config/supabase';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { api, useSession } from '@/lib/data';
import { PERMISSIONS, ROLE_LABEL, ROLE_PERMISSIONS } from '@/lib/domain/permissions';
import { emailIssue } from '@/lib/domain/validation';
import type { Role } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, EmptyState, Field, Switch, TableWrap } from '@/components/ui/primitives';
import { bar } from '@/lib/door/bar';
import { Icon } from '@/components/ui/Icon';
import { report, toast } from '@/components/ui/toast';
import { PageHeader, RefsGate, useBaseDB } from './shared';
import { ConfirmButton } from '../ConfirmButton';
import { BulkBar, runBulk, SelectAll, SelectBox, useSelection } from '../Bulk';
import { useConfirm } from '@/components/ui/useConfirm';
import { guests } from '@/lib/data/supabase/guests';
import { accounts } from '@/lib/data/supabase/accounts';
import { DeleteAccount } from '../DeleteAccount';
import { detailBlocked, detailsOf, guestSummary, GUEST_DETAIL_INFO, GUEST_SCOPE_INFO, GUEST_SCOPES, isGuestDetail, toggleAccess, type GuestAccess, type GuestDetail, type GuestScope, type GuestState } from '@/lib/domain/guest';

const STAFF: Role[] = ['owner', 'organizador', 'rrpp', 'puerta', 'barra', 'invitado'];
/** Qué hace cada rol, en una línea (para elegir sin dudar). */
const ROLE_HINT: Record<Role, string> = {
  owner: 'Ve y controla todo, igual que vos.',
  organizador: 'Vende con su link y ve las ventas de su equipo de públicas.',
  rrpp: 'Vende con su link y gana por objetivos y mesas.',
  puerta: 'Escanea entradas y controla el ingreso.',
  barra: 'Cobra en la barra: con el saldo de las entradas, en efectivo o por transferencia.',
  cliente: '',
  invitado: 'Solo mira los datos de esta fecha que vos le prendas. No vende ni cambia nada.',
};
const SIGNUP_URL = typeof location !== 'undefined' ? `${location.origin}/registro` : '/registro';

/**
 * Accesos del equipo. Invitar = dejar anotado "este mail tiene este rol":
 * si ya tiene cuenta, entra al instante; si no, el acceso se activa solo cuando
 * se registra con ese mail. No depende de que llegue un mail.
 */
const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });

function UsuariosBody() {
  const db = useBaseDB();
  const { user } = useSession();
  const [f, setF] = useState({ name: '', email: '', role: 'rrpp' as Role, parentId: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [last, setLast] = useState<{ email: string; applied: boolean } | null>(null);
  const staff = db.profiles.filter((p) => db.roles.some((r) => r.userId === p.id && r.role !== 'cliente'));
  const organizers = db.roles.filter((r) => r.role === 'organizador' && r.active).map((r) => db.profiles.find((p) => p.id === r.userId)).filter((p): p is NonNullable<typeof p> => !!p);
  const pending = (db.invitations ?? []).filter((i) => !i.acceptedAt && !i.revokedAt);
  const emailError = touched ? emailIssue(f.email) : '';
  // Selección múltiple: invitaciones y personas (nunca vos mismo).
  const invSel = useSelection(pending.map((i) => i.id));
  const others = staff.filter((p) => p.id !== user?.id);
  const memSel = useSelection(others.map((p) => p.id));
  const { confirm, dialog } = useConfirm();
  const [bulkBusy, setBulkBusy] = useState(false);
  // Interruptores de cada invitado (solo los dueños los leen, por RPC).
  const [guestList, setGuestList] = useState<GuestAccess[] | null>(null);
  const [guestError, setGuestError] = useState('');
  const hasGuests = db.roles.some((r) => r.role === 'invitado');
  // Si se piden varias veces seguidas (cambió el equipo, se guardó un interruptor), vale solo la última respuesta.
  const guestReq = useRef(0);
  const loadGuests = useCallback(async () => {
    const id = ++guestReq.current;
    const r = await guests.list();
    if (id !== guestReq.current) return;
    if (r.ok) { setGuestList(r.value); setGuestError(''); } else setGuestError(r.error);
  }, []);
  useEffect(() => { if (hasGuests) void loadGuests(); }, [hasGuests, db.roles, loadGuests]);
  const nameOf = (id: string) => db.profiles.find((p) => p.id === id)?.name ?? 'Alguien';
  async function bulkInvites(kind: 'reenviar' | 'cancelar') {
    const picked = pending.filter((i) => invSel.has(i.id));
    if (kind === 'cancelar') {
      if (!await confirm({ title: `¿Cancelar ${picked.length} ${picked.length === 1 ? 'invitación' : 'invitaciones'}?`, text: picked.map((i) => i.name || i.email).join(', '), ok: 'Cancelar invitaciones', danger: true })) return;
      setBulkBusy(true);
      if (report(await api.cancelInvitations(picked.map((i) => i.id)), `Listo: ${picked.length} canceladas.`)) invSel.clear();
      setBulkBusy(false);
      return;
    }
    const ready = picked.filter((i) => !(cooldowns[i.id] && Date.now() < cooldowns[i.id]));
    if (!ready.length) return toast('Ya las reenviaste hace un momento. Esperá un par de minutos.', 'bad');
    setBulkBusy(true);
    await runBulk(ready, (i) => api.resendInvitation(i.id), (i) => i.email, 'Invitaciones reenviadas');
    setCooldowns((c) => ({ ...c, ...Object.fromEntries(ready.map((i) => [i.id, Date.now() + 120_000])) }));
    setBulkBusy(false);
    invSel.clear();
  }
  async function bulkMembers(kind: 'quitar' | 'devolver' | 'encargado' | 'no_encargado') {
    const ids = memSel.list;
    if (kind === 'quitar' && !await confirm({ title: `¿Quitar el acceso a ${ids.length}?`, text: `${ids.map(nameOf).join(', ')}. Conservan su cuenta; se lo podés devolver cuando quieras.`, ok: 'Quitar acceso', danger: true })) return;
    if (kind === 'devolver' && db.event.status === 'finalizado') return report({ ok: false, error: 'El evento ya está finalizado: no se devuelven accesos.' }, '');
    setBulkBusy(true);
    if (kind === 'quitar' || kind === 'devolver') {
      if (report(await api.setUsersActive(ids, kind === 'devolver'), kind === 'devolver' ? `Listo: ${ids.length} con acceso de nuevo.` : `Listo: ${ids.length} sin acceso.`)) memSel.clear();
    } else {
      const bar_ = ids.filter((id) => db.roles.some((r) => r.userId === id && r.role === 'barra' && r.active));
      if (!bar_.length) toast('Ninguna de las elegidas trabaja en la barra.', 'bad');
      else if (await runBulk(bar_, (id) => bar.setLead(id, kind === 'encargado'), nameOf, kind === 'encargado' ? 'Ahora son encargados de barra' : 'Ya no son encargados de barra')) memSel.clear();
    }
    setBulkBusy(false);
  }

  useEffect(() => {
    const now = Date.now();
    const next = Object.values(cooldowns).filter((until) => until > now).sort((a, b) => a - b)[0];
    if (!next) return;
    const timer = window.setTimeout(() => {
      setCooldowns((current) => Object.fromEntries(Object.entries(current).filter(([, until]) => until > Date.now())));
    }, next - now + 50);
    return () => window.clearTimeout(timer);
  }, [cooldowns]);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setTouched(true);
    if (emailIssue(f.email)) return document.getElementById('us-email')?.focus();
    setBusy(true);
    const emailNorm = f.email.trim().toLowerCase();
    const res = await api.inviteUser({ ...f, email: emailNorm, parentId: f.role === 'rrpp' ? f.parentId || undefined : undefined });
    setBusy(false);
    if (!res.ok) return void report(res, '');
    setLast({ email: emailNorm, applied: res.value.applied });
    if (res.value.applied) {
      toast(`Acceso asignado. Le mandamos un mail de aviso a ${emailNorm}.`);
    } else {
      toast(`Invitación creada. Le mandamos el mail a ${emailNorm}.`);
    }
    setF({ ...f, name: '', email: '' });
    setTouched(false);
  }

  async function handleResend(inv: (typeof pending)[number]) {
    const now = Date.now();
    const cd = cooldowns[inv.id];
    if (cd && now < cd) {
      const waitSeconds = Math.ceil((cd - now) / 1000);
      toast(`Esperá ${waitSeconds} s antes de volver a reenviar.`);
      return;
    }
    setResendingId(inv.id);
    const res = await api.resendInvitation(inv.id);
    setResendingId(null);
    if (!res.ok) {
      return void report(res, '');
    }
    setCooldowns((prev) => ({ ...prev, [inv.id]: Date.now() + 120_000 }));
    toast(`Le mandamos de nuevo el mail a ${inv.email}.`);
  }

  async function shareSignup(emailTarget?: string) {
    const target = emailTarget ? ` con ${emailTarget}` : ' con tu mismo mail';
    const text = `Registrate en Mala Costumbre${target} para activar tu acceso al panel: ${SIGNUP_URL}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Link copiado al portapapeles'); }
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
            <Field label="Nombre (opcional)" hint="Para reconocerlo en la lista hasta que se registre." clear={() => setF({ ...f, name: '' })}>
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
            <Field label="Responde a" hint="El organizador que ve sus ventas.">
              <select id="us-parent" className="input" value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
                <option value="">Directo a los dueños</option>
                {organizers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={busy}>Dar acceso</Button>
            <span className="text-[13px] text-muted">Le mandamos una invitación por mail. Si la persona ya tiene cuenta, recibirá un aviso de acceso; si no la tiene, se le indicará que debe registrarse con este mismo email.</span>
          </div>
        </form>
        {last && (
          <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] bg-violet/12 px-4 py-3 text-[15px]">
            {last.applied ? (
              <span><b>{last.email}</b> ya tenía una cuenta creada: rol asignado al instante y mail de aviso enviado.</span>
            ) : (
              <>
                <span>Invitación creada y mail enviado a <b>{last.email}</b>. Su acceso se activará apenas se registre con este mismo correo. Si querés, también podés mandarle el link directo:</span>
                <Button size="sm" onClick={() => shareSignup(last.email)}><Icon name="share" size={16} />Mandar link</Button>
              </>
            )}
          </div>
        )}
      </Card>

      {pending.length > 0 && (
        <Card as="section" className="mt-4">
          <CardTitle>Esperando que se registren</CardTitle>
          <SelectAll sel={invSel} noun="invitaciones" />
          <ul className="flex flex-col">
            {pending.map((i) => {
              const inCooldown = !!(cooldowns[i.id] && Date.now() < cooldowns[i.id]);
              const hasAccount = db.profiles.some((p) => p.email.toLowerCase() === i.email.toLowerCase());
              const inviteDate = i.createdAt ? dateFormat.format(new Date(i.createdAt)) : '';
              return (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3.5 last:border-0">
                  {pending.length > 1 && <SelectBox checked={invSel.has(i.id)} onChange={() => invSel.toggle(i.id)} label={`Seleccionar la invitación de ${i.name || i.email}`} />}
                  <div className="mr-auto min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-medium">{i.name || i.email}</span>
                      {hasAccount ? (
                        <Badge tone="vio">Pendiente de primer ingreso</Badge>
                      ) : (
                        <Badge tone="warn">Pendiente de registro</Badge>
                      )}
                      <Badge tone="neutral">{ROLE_LABEL[i.role]}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[13px] text-muted">
                      {i.name ? `${i.email} · ` : ''}
                      {inviteDate ? `Invitado el ${inviteDate} · ` : ''}
                      {hasAccount
                        ? 'La cuenta ya existe. Cuando ingrese al panel, verá sus funciones habilitadas.'
                        : 'Cuando se registre con este email, recibirá automáticamente su acceso.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={resendingId === i.id}
                      disabled={inCooldown || resendingId === i.id}
                      onClick={() => handleResend(i)}
                      title={inCooldown ? 'Esperá un par de minutos para volver a reenviar' : 'Reenviar correo de invitación'}
                    >
                      <Icon name="mail" size={16} />
                      {inCooldown ? 'Reenviado' : 'Reenviar invitación'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => shareSignup(i.email)} title="Compartir enlace de registro manualmente">
                      <Icon name="share" size={16} />
                      Compartir link
                    </Button>
                    <ConfirmButton label="Cancelar invitación" confirm="¿Cancelar invitación?" onConfirm={async () => report(await api.cancelInvitation(i.id), 'Invitación cancelada')} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card as="section" className="mt-4">
        <CardTitle>Personas con acceso</CardTitle>
        {staff.length === 0 ? (
          <EmptyState title="Todavía no hay nadie más">Sumá a tus públicas, a quien controla la puerta y a la barra con el formulario de arriba.</EmptyState>
        ) : (
          <>
            <SelectAll sel={memSel} noun="personas" />
            <ul className="flex flex-col">
              {guestError && hasGuests && <li className="py-2 text-[14px] text-warn-ink" role="alert">No pudimos cargar lo que ve cada invitado: {guestError} <button type="button" className="cursor-pointer underline underline-offset-4" onClick={() => void loadGuests()}>Reintentar</button></li>}
              {staff.map((p) => <Member key={p.id} profileId={p.id} self={p.id === user?.id} organizers={organizers} guest={guestList?.find((g) => g.userId === p.id)} guestReady={!!guestList} onGuestSaved={loadGuests}
                picked={memSel.has(p.id)} onPick={p.id !== user?.id && others.length > 1 ? () => memSel.toggle(p.id) : undefined} />)}
            </ul>
          </>
        )}
      </Card>

      <BulkBar sel={invSel} noun="invitaciones">
        <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulkInvites('reenviar')}>Reenviar</Button>
        <Button size="sm" variant="danger" disabled={bulkBusy} onClick={() => bulkInvites('cancelar')}>Cancelar invitaciones</Button>
      </BulkBar>
      {!invSel.count && <BulkBar sel={memSel} noun="personas">
        <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulkMembers('devolver')}>Dar acceso</Button>
        <Button size="sm" variant="danger" disabled={bulkBusy} onClick={() => bulkMembers('quitar')}>Quitar acceso</Button>
        {memSel.list.some((id) => db.roles.some((r) => r.userId === id && r.role === 'barra' && r.active)) && <>
          <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulkMembers('encargado')}>Hacer encargados</Button>
          <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => bulkMembers('no_encargado')}>Quitar encargado</Button>
        </>}
      </BulkBar>}
      {dialog}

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

function Member({ profileId, self, organizers, picked = false, onPick, guest, guestReady = false, onGuestSaved }: { profileId: string; self: boolean; organizers: { id: string; name: string }[]; picked?: boolean; onPick?: () => void; guest?: GuestAccess; guestReady?: boolean; onGuestSaved?: () => void }) {
  const db = useBaseDB();
  const p = db.profiles.find((x) => x.id === profileId)!;
  const rs = db.roles.filter((r) => r.userId === p.id && r.role !== 'cliente');
  const active = rs.some((r) => r.active);
  const promoter = db.promoters.find((x) => x.userId === p.id);
  const rrpp = rs.find((r) => r.role === 'rrpp');
  const barra = rs.find((r) => r.role === 'barra' && r.active);
  const invitado = rs.find((r) => r.role === 'invitado');
  const [open, setOpen] = useState(false);
  const [leadBusy, setLeadBusy] = useState(false);
  const [accessBusy, setAccessBusy] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  const ended = db.event.status === 'finalizado';
  async function setAccess(v: boolean) {
    if (!v && !await confirm({ title: '¿Quitar acceso?', text: `${p.name} conserva su cuenta; se lo podés devolver cuando quieras.`, ok: 'Quitar acceso', danger: true })) return;
    setAccessBusy(true);
    const r = await api.setUserActive(p.id, v);
    setAccessBusy(false);
    report(r, v ? `${p.name} tiene acceso de nuevo` : `${p.name} ya no tiene acceso`);
  }
  /** "Quitar del equipo": borra su rol en esta fecha (distinto de "Quitar acceso", que lo apaga y se puede devolver). */
  async function removeFromTeam() {
    if (!await confirm({
      title: `¿Quitar a ${p.name} del equipo?`,
      text: <>Se borra su rol en esta fecha{promoter ? ' y su código de venta' : ''}. Conserva su cuenta y sus otras fechas. Si tiene ventas, escaneos o cobros acá, no se puede: usá &quot;Quitar acceso&quot;. Para sumarlo de nuevo, invitalo otra vez.</>,
      ok: 'Quitar del equipo', danger: true,
    })) return;
    setRemoveBusy(true);
    const r = await accounts.removeFromTeam(p.id);
    setRemoveBusy(false);
    report(r, `${p.name} ya no está en el equipo de esta fecha`);
  }
  const link = promoter && typeof location !== 'undefined' ? `${location.origin}/?fecha=${activeEventId}&r=${encodeURIComponent(promoter.slug)}` : '';
  const hasSettings = !!promoter || !self;

  return (
    <li className={`border-b border-line py-3 last:border-0 ${active ? '' : 'opacity-60'} ${picked ? 'bg-chrome/5' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        {onPick && <span className="pt-1"><SelectBox checked={picked} onChange={onPick} label={`Seleccionar a ${p.name}`} /></span>}
        <div className="mr-auto min-w-0">
          <p className="truncate text-[15px] font-medium">{p.name}{self && <span className="ml-1.5 text-[13px] font-normal text-muted">(vos)</span>}</p>
          <p className="truncate text-[13px] text-muted">{p.email}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {rs.map((r) => <Badge key={r.role} tone={r.role === 'owner' ? 'vio' : 'neutral'}>{ROLE_LABEL[r.role]}</Badge>)}
            {promoter && <Badge>Código {promoter.code}</Badge>}
          </div>
          {barra && (
            <div className="mt-2 max-w-sm">
              <Switch checked={!!barra.barLead} busy={leadBusy} label="Encargado de barra" on="Es encargado" off="No es encargado"
                onChange={async (v) => { setLeadBusy(true); const r = await bar.setLead(p.id, v); setLeadBusy(false); report(r, v ? `${p.name} ahora es encargado de barra` : `${p.name} ya no es encargado de barra`); }} />
              <p className="mt-1 text-[13px] text-muted">El encargado retira plata de las cajas y resuelve los pedidos para deshacer ventas. No puede retirar de su propia caja.</p>
            </div>
          )}
          <p className="mt-1 text-[13px] text-muted">
            {active
              ? (rs.every((r) => r.role === 'invitado') ? 'Puede entrar al panel a mirar solo lo que le prendas abajo.'
                : rs.some((r) => r.role === 'puerta' || r.role === 'barra') && !rs.some((r) => ['owner', 'organizador', 'rrpp'].includes(r.role)) ? 'Esta persona ya puede entrar a su app de trabajo (puerta o barra).' : 'Esta persona ya puede ingresar al panel.')
              : 'Esta persona conserva su cuenta, pero no tiene activo este acceso.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasSettings && <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={`ajustes-${p.id}`}>{open ? 'Cerrar' : 'Ajustes'}</Button>}
          <Switch checked={active} busy={accessBusy} disabled={self || (!active && ended)} onChange={(v) => void setAccess(v)}
            label={self ? `Acceso de ${p.name} (vos: no te lo podés quitar)` : !active && ended ? `Acceso de ${p.name} (evento finalizado: no se devuelven accesos)` : `Acceso de ${p.name}`} on="Con acceso" off="Sin acceso" />
        </div>
      </div>
      {invitado && <GuestScopes userId={p.id} name={p.name} active={invitado.active} access={guest} ready={guestReady} onSaved={onGuestSaved} />}
      {dialog}
      {open && hasSettings && (
        <div id={`ajustes-${p.id}`} className="mt-3 flex flex-col gap-3 rounded-[var(--radius-ctl)] bg-surface-2 p-3">
        {promoter && <div className="grid gap-3 sm:grid-cols-2">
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
          </div>
        </div>}
        {!self && (
          <div className={`flex flex-wrap items-start gap-x-6 gap-y-3 ${promoter ? 'border-t border-line pt-3' : ''}`}>
            <div className="flex flex-col items-start gap-1">
              <Button size="sm" variant="danger" loading={removeBusy} onClick={() => void removeFromTeam()}>Quitar del equipo</Button>
              <p className="max-w-sm text-[13px] leading-snug text-muted">Solo en esta fecha. Conserva su cuenta.</p>
            </div>
            <DeleteAccount userId={p.id} name={p.name} email={p.email} />
          </div>
        )}
        </div>
      )}
    </li>
  );
}

/**
 * Qué ve un invitado de esta fecha: 4 bloques (interruptor principal) y, debajo, sus detalles. Todo apagado al invitar.
 * Guarda al tocar el estado completo (queda auditado en la base). Un detalle solo se toca con su bloque prendido;
 * "Cómo se pagó" necesita la plata de la barra, y cada dato personal de los compradores pide confirmar.
 * Lo que manda es la base: el estado se toma de su respuesta después de guardar y cada vez que cambia la lista
 * (datos que llegan tarde, otro dueño u otra pestaña), nunca de una copia vieja.
 */
function GuestScopes({ userId, name, active, access, ready, onSaved }: { userId: string; name: string; active: boolean; access?: GuestAccess; ready: boolean; onSaved?: () => void }) {
  const [state, setState] = useState<GuestState>({ scopes: access?.scopes ?? [], details: access?.details ?? [] });
  const [busy, setBusy] = useState<GuestScope | GuestDetail | null>(null);
  const saving = useRef(false);
  const { confirm, dialog } = useConfirm();
  const serverKey = access ? `${access.scopes.join()}|${access.details.join()}|${access.updatedAt ?? ''}` : '';
  useEffect(() => {
    if (access && !saving.current) setState({ scopes: access.scopes, details: access.details });
  }, [serverKey]);
  async function toggle(key: GuestScope | GuestDetail, on: boolean) {
    const detail = isGuestDetail(key) ? GUEST_DETAIL_INFO[key] : null;
    const label = detail ? `${GUEST_SCOPE_INFO[detail.scope].label} · ${detail.label}` : GUEST_SCOPE_INFO[key as GuestScope].label;
    if (on && detail?.personal && !await confirm({
      title: `¿Mostrarle ${detail.personal} de los compradores?`,
      text: `${name} va a ver ${detail.personal} de cada persona que compró en esta fecha, y va a poder buscar por ese dato. Es un dato personal: prendelo solo si lo necesita.`,
      ok: `Mostrar ${detail.personal}`,
    })) return;
    const next = toggleAccess(state, key, on);
    saving.current = true;
    setBusy(key);
    const r = await guests.setAccess(userId, next);
    saving.current = false;
    setBusy(null);
    if (report(r, on ? `${name} ahora ve: ${label}` : `${name} ya no ve: ${label}`) && r.ok) { setState(r.value); onSaved?.(); }
    else if (access) setState({ scopes: access.scopes, details: access.details });
  }
  const locked = !ready || !active;
  const summary = guestSummary(state);
  return (
    <div className="mt-3 rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2 sm:px-4">
      <p className="pt-1 text-[14px] font-semibold">Qué puede ver de esta fecha</p>
      {!active ? <p className="text-[13px] text-muted">Sin acceso: no ve nada. Si se lo devolvés, arranca con todo apagado.</p>
        : ready && <p className="mt-1 mb-1 rounded-[var(--radius-ctl)] bg-surface px-3 py-2 text-[13px] leading-snug text-muted" aria-live="polite">
            <span className="font-semibold text-ink">Así lo ve {name.split(/\s+/)[0]}:</span> {summary.sees}{summary.hidden ? ` ${summary.hidden}` : ''}
          </p>}
      <ul aria-label={`Qué puede ver ${name}`}>
        {GUEST_SCOPES.map((scope) => {
          const info = GUEST_SCOPE_INFO[scope];
          const on = state.scopes.includes(scope);
          return (
            <li key={scope} className="border-b border-line py-2 last:border-0">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">{info.label}</span>
                  <span className="block text-[13px] leading-snug text-muted">{info.help}</span>
                </span>
                <Switch checked={on} busy={busy === scope} disabled={locked || (busy !== null && busy !== scope)}
                  label={`${info.label}: ${name}`} on="Lo ve" off="No lo ve" onChange={(v) => void toggle(scope, v)} />
              </div>
              <div className="mt-1 ml-1 border-l border-line pl-3 sm:ml-2 sm:pl-4">
                {!on && <p className="pt-1 text-[13px] text-muted">Prendé {info.label} para sumarle detalles.</p>}
                <ul aria-label={`Detalles de ${info.label}: ${name}`}>
                  {detailsOf(scope).map((d) => {
                    const dinfo = GUEST_DETAIL_INFO[d];
                    const blocked = detailBlocked(state, d);
                    const why = on && blocked ? blocked : null;
                    return (
                      <li key={d} className={`flex items-center justify-between gap-3 ${on ? '' : 'opacity-70'}`}>
                        <span className="min-w-0 py-1">
                          <span className="flex flex-wrap items-center gap-x-2 text-[14px] font-medium">{dinfo.label}{dinfo.personal && <span className="text-[12px] font-normal text-warn-ink">Dato personal</span>}</span>
                          <span className={`block text-[13px] leading-snug ${why ? 'text-warn-ink' : 'text-muted'}`}>{why ?? dinfo.help}</span>
                        </span>
                        <Switch size="sm" checked={state.details.includes(d)} busy={busy === d} disabled={locked || !!blocked || (busy !== null && busy !== d)}
                          label={`${dinfo.label} (${info.label}): ${name}${blocked ? `. ${blocked}` : ''}`} on="Lo ve" off="No lo ve" onChange={(v) => void toggle(d, v)} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
      {dialog}
    </div>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Usuarios() {
  return <RefsGate><UsuariosBody /></RefsGate>;
}
