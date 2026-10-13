import { useState, type FormEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import { PERMISSIONS, ROLE_LABEL, ROLE_PERMISSIONS } from '@/lib/domain/permissions';
import type { Role } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Field, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';

const STAFF: Role[] = ['owner', 'organizador', 'rrpp', 'puerta', 'barra'];

export default function Usuarios() {
  const db = useDB();
  const { user } = useSession();
  const [f, setF] = useState({ name: '', email: '', role: 'rrpp' as Role, parentId: '' });
  const [busy, setBusy] = useState(false);
  const staff = db.profiles.filter((p) => db.roles.some((r) => r.userId === p.id && r.role !== 'cliente'));
  const organizers = db.roles.filter((r) => r.role === 'organizador').map((r) => db.profiles.find((p) => p.id === r.userId)!);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api.inviteUser({ ...f, parentId: f.role === 'rrpp' ? f.parentId || undefined : undefined });
    setBusy(false);
    if (report(res, `Invitación enviada a ${f.email}`)) setF({ ...f, name: '', email: '' });
  }

  return (
    <>
      <PageHeader eyebrow="Control" title="Usuarios y roles" />
      <Card>
        <CardTitle>Invitar a alguien del equipo</CardTitle>
        <form onSubmit={submit} className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))]">
          <Field label="Nombre"><input id="us-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Mail"><input id="us-email" className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Rol">
            <select id="us-role" className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {STAFF.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          {f.role === 'rrpp' && (
            <Field label="Responde a">
              <select id="us-parent" className="input" value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })}>
                <option value="">Sin organizador</option>
                {organizers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          )}
          <Button type="submit" variant="primary" loading={busy}>Invitar</Button>
        </form>
      </Card>

      <Card className="mt-4">
        <CardTitle>Equipo</CardTitle>
        <TableWrap>
          <thead><tr><th>Nombre</th><th>Mail</th><th>Roles</th><th>Responde a</th><th /></tr></thead>
          <tbody>
            {staff.map((p) => {
              const rs = db.roles.filter((r) => r.userId === p.id && r.role !== 'cliente');
              const active = rs.some((r) => r.active);
              const parent = rs.find((r) => r.parentId)?.parentId;
              return (
                <tr key={p.id} className={active ? '' : 'opacity-50'}>
                  <td>{p.name}</td>
                  <td className="text-muted">{p.email}</td>
                  <td><span className="flex flex-wrap gap-1">{rs.map((r) => <Badge key={r.role} tone={r.role === 'owner' ? 'vio' : 'neutral'}>{ROLE_LABEL[r.role]}</Badge>)}</span></td>
                  <td className="text-muted">{parent ? db.profiles.find((x) => x.id === parent)?.name : '—'}</td>
                  <td className="text-right">{p.id !== user!.id && <Button size="sm" variant="ghost" onClick={async () => report(await api.setUserActive(p.id, !active), active ? `${p.name} ya no tiene acceso` : `${p.name} tiene acceso de nuevo`)}>{active ? 'Quitar acceso' : 'Reactivar'}</Button>}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </Card>

      <Card className="mt-4">
        <CardTitle>Qué puede hacer cada rol</CardTitle>
        <TableWrap>
          <thead><tr><th>Permiso</th>{STAFF.map((r) => <th key={r} className="text-center">{ROLE_LABEL[r]}</th>)}</tr></thead>
          <tbody>
            {(Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((k) => k !== 'tickets.own').map((k) => (
              <tr key={k}>
                <td>{PERMISSIONS[k]}</td>
                {STAFF.map((r) => <td key={r} className="text-center">{ROLE_PERMISSIONS[r].includes(k) ? <span className="text-ok" aria-label="Sí">●</span> : <span className="text-faint" aria-label="No">·</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </TableWrap>
        <p className="mt-3 text-xs text-faint">En producción estos permisos los aplica la base de datos (Row Level Security), no solo la pantalla.</p>
      </Card>
    </>
  );
}
