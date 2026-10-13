import { useState, type FormEvent } from 'react';
import { api, useDB, useSession } from '@/lib/data';
import type { GuestKind } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, Field, Progress, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';

const KIND_LABEL: Record<GuestKind, string> = { free: 'Free hasta 01:30', descuento: '50% hasta 02:00', free_consumicion: 'Free con consumición' };

export default function Listas() {
  const db = useDB();
  const { user, can } = useSession();
  const viewAll = can('guests.view_all');
  const [filter, setFilter] = useState(viewAll ? '' : user!.id);
  const [f, setF] = useState({ name: '', dni: '', kind: 'free' as GuestKind });
  const [busy, setBusy] = useState(false);
  const promoter = db.promoters.find((p) => p.userId === user!.id);
  const mine = db.guests.filter((g) => g.promoterId === user!.id);
  const list = db.guests.filter((g) => (viewAll ? !filter || g.promoterId === filter : g.promoterId === user!.id)).slice().reverse();

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await api.addGuest(f);
    setBusy(false);
    if (report(res, `${f.name} está en tu lista`)) setF({ ...f, name: '', dni: '' });
  }

  return (
    <>
      <PageHeader eyebrow="Operación" title={viewAll ? 'Listas free' : 'Tu lista free'} />
      <StatGrid>
        <Stat label={viewAll ? 'Invitados en listas' : 'Cargados'} value={viewAll ? db.guests.length : `${mine.length} / ${promoter?.guestQuota ?? 0}`}>{!viewAll && <Progress value={mine.length} max={promoter?.guestQuota ?? 1} />}</Stat>
        <Stat label="Ingresaron" value={list.filter((g) => g.checkedInAt).length} />
        <Stat label="Free con horario" value={list.filter((g) => g.validUntil).length} sub="Vencen a la hora indicada" />
      </StatGrid>

      {promoter && (
        <Card className="mt-4">
          <CardTitle>Agregar a tu lista</CardTitle>
          <form onSubmit={add} className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))]">
            <Field label="Nombre y apellido"><input id="gl-name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="DNI"><input id="gl-dni" className="input" required inputMode="numeric" value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value })} /></Field>
            <Field label="Tipo">
              <select id="gl-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as GuestKind })}>
                {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Button type="submit" variant="primary" loading={busy} disabled={mine.length >= (promoter.guestQuota ?? 0)}>Agregar</Button>
          </form>
        </Card>
      )}

      <Card className="mt-4">
        <CardTitle right={viewAll && (
          <select id="gl-filter" className="input w-auto py-1.5" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar por pública">
            <option value="">Todas las públicas</option>
            {db.promoters.map((p) => <option key={p.userId} value={p.userId}>{nameOf(db, p.userId)}</option>)}
          </select>
        )}>Invitados</CardTitle>
        {list.length ? (
          <TableWrap>
            <thead><tr><th>Nombre</th><th>DNI</th><th>Tipo</th>{viewAll && <th>Pública</th>}<th>Estado</th><th /></tr></thead>
            <tbody>
              {list.map((g) => (
                <tr key={g.id}>
                  <td>{g.name}</td><td className="num text-muted">{g.dni}</td>
                  <td><Badge>{g.kind === 'descuento' ? `${g.discountPct}% hasta ${g.validUntil}` : g.validUntil ? `Free hasta ${g.validUntil}` : 'Free con consumición'}</Badge></td>
                  {viewAll && <td className="text-muted">{nameOf(db, g.promoterId)}</td>}
                  <td>{g.checkedInAt ? <Badge tone="ok">Ingresó</Badge> : <Badge>Pendiente</Badge>}</td>
                  <td className="text-right">{!g.checkedInAt && (g.promoterId === user!.id || can('config.edit')) && <Button size="sm" variant="ghost" onClick={async () => report(await api.removeGuest(g.id), `${g.name} salió de la lista`)}>Quitar</Button>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>No hay invitados cargados.</Empty>}
      </Card>
    </>
  );
}
