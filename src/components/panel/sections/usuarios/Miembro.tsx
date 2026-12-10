import { activeEventId } from '@/config/supabase';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/data';
import { ROLE_LABEL } from '@/lib/domain/permissions';
import { Button } from '@/components/ui/Button';
import { Badge, Field, Switch } from '@/components/ui/primitives';
import { bar } from '@/lib/door/bar';
import { report } from '@/components/ui/toast';
import { useBaseDB } from '../shared';
import { SelectBox } from '../../Bulk';
import { useConfirm } from '@/components/ui/useConfirm';
import { guests } from '@/lib/data/supabase/guests';
import { accounts } from '@/lib/data/supabase/accounts';
import { DeleteAccount } from '../../DeleteAccount';
import { detailBlocked, detailsOf, guestSummary, GUEST_DETAIL_INFO, GUEST_SCOPE_INFO, GUEST_SCOPES, isGuestDetail, toggleAccess, type GuestAccess, type GuestDetail, type GuestScope, type GuestState } from '@/lib/domain/guest';

export function Member({ profileId, self, organizers, picked = false, onPick, guest, guestReady = false, onGuestSaved }: { profileId: string; self: boolean; organizers: { id: string; name: string }[]; picked?: boolean; onPick?: () => void; guest?: GuestAccess; guestReady?: boolean; onGuestSaved?: () => void }) {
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
export function GuestScopes({ userId, name, active, access, ready, onSaved }: { userId: string; name: string; active: boolean; access?: GuestAccess; ready: boolean; onSaved?: () => void }) {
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
