import { useState } from 'react';
import { useDB } from '@/lib/data';
import { dateTime } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Card, Empty, ListRow } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { PageHeader } from './shared';

export default function Auditoria() {
  const db = useDB();
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const areas = [...new Set(db.audit.map((a) => a.action.split('.')[0]!))].sort();
  const list = db.audit.filter((a) => (!area || a.action.startsWith(area + '.')) && (!q || `${a.detail} ${a.actorName}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader eyebrow="Control" title="Auditoría">
        <Button size="sm" onClick={() => downloadCsv('auditoria.csv', [['Fecha', 'Quién', 'Acción', 'Detalle'], ...list.map((a) => [dateTime(a.at), a.actorName, a.action, a.detail])])}>Exportar CSV</Button>
      </PageHeader>
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-[2fr_1fr]">
          <input id="au-q" className="input" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          <select id="au-area" className="input" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Área">
            <option value="">Todas las áreas</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        {list.length ? list.slice(0, 200).map((a) => (
          <ListRow key={a.id}>
            <span className="min-w-0"><span className="num text-xs text-faint">{dateTime(a.at)}</span>&nbsp; {a.detail}</span>
            <span className="flex shrink-0 items-center gap-2"><span className="num hidden text-[11px] text-faint sm:inline">{a.action}</span><Badge>{a.actorName}</Badge></span>
          </ListRow>
        )) : <Empty>Sin resultados.</Empty>}
        <p className="mt-3 text-xs text-faint">El registro no se puede editar ni borrar desde el sistema: en la base, la tabla solo admite inserciones.</p>
      </Card>
    </>
  );
}
