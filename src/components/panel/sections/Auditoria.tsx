import { useMemo, useState } from 'react';
import { toAudit, useAuditRows } from '@/lib/data/lists';
import { dateTime } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Card, Empty, ListRow } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { LoadError, PageHeader, RefsGate, SectionSkeleton, useBaseDB } from './shared';
import { describeAudit } from '@/lib/domain/auditText';

function AuditoriaBody() {
  const db = useBaseDB();
  // Los últimos 1000 cambios, pedidos a la base (F5.4); se busca y filtra entre esos.
  const rows = useAuditRows(1000);
  const audit = useMemo(() => toAudit(rows.data ?? [], new Map(db.profiles.map((p) => [p.id, p.name]))), [rows.data, db.profiles]);
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const AREA: Record<string, string> = { events: 'Evento', ticket_types: 'Entradas', batches: 'Tandas', bar_products: 'Barra', bar_shifts: 'Barra', bar_sales: 'Barra', bar_stock_counts: 'Barra', commission_rules: 'Comisiones', coupons: 'Cupones', blacklist: 'Bloqueados', event_roles: 'Accesos' };
  const all = audit.map((a) => ({ ...a, text: describeAudit(a, db), area: AREA[a.entity] ?? a.action.split('.')[0]! })).sort((x, y) => (x.at < y.at ? 1 : -1));
  const areas = [...new Set(all.map((a) => a.area))].sort();
  const list = all.filter((a) => (!area || a.area === area) && (!q || `${a.text} ${a.actorName}`.toLowerCase().includes(q.toLowerCase())));
  if (!rows.data) return rows.error ? <LoadError message={rows.error} retry={() => void rows.refetch()} /> : <SectionSkeleton />;
  return (
    <>
      <PageHeader title="Historial de cambios">
        <Button size="sm" onClick={() => downloadCsv('auditoria.csv', [['Fecha', 'Quién', 'Acción', 'Detalle'], ...list.map((a) => [dateTime(a.at), a.actorName, a.area, a.text])])}>Exportar CSV</Button>
      </PageHeader>
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-[2fr_1fr]">
          <input id="au-q" className="input" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select id="au-area" className="input" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Área">
            <option value="">Todas las áreas</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        {list.length ? list.slice(0, 200).map((a) => (
          <ListRow key={a.id}>
            <span className="min-w-0 [overflow-wrap:anywhere]"><span className="num text-xs text-faint">{dateTime(a.at)}</span>&nbsp; {a.text}</span>
            <span className="flex shrink-0 items-center gap-2"><span className="hidden text-[12px] text-faint sm:inline">{a.area}</span><Badge>{a.actorName}</Badge></span>
          </ListRow>
        )) : <Empty>Sin resultados.</Empty>}
        <p className="mt-3 text-xs text-faint">El registro no se puede editar ni borrar: en la base, la tabla solo admite inserciones. Acá se ven los últimos 200 cambios.</p>
      </Card>
    </>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Auditoria() {
  return <RefsGate><AuditoriaBody /></RefsGate>;
}
