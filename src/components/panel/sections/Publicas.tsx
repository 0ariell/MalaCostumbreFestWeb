import { useDB } from '@/lib/data';
import { promoterRows } from '@/lib/domain/reports';
import { organizerCommission } from '@/lib/domain/commissions';
import { money } from '@/lib/domain/money';
import { downloadCsv } from '@/lib/csv';
import { Badge, Card, CardTitle, TableWrap } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { PageHeader } from './shared';

export default function Publicas() {
  const db = useDB();
  const rows = promoterRows(db);
  const orgs = db.roles.filter((r) => r.role === 'organizador');

  function exportLiquidacion() {
    downloadCsv('liquidacion-publicas.csv', [
      ['Pública', 'Código', 'Organizador', 'Vendidas', 'Ingresaron', 'Recaudación', 'Online', 'Efectivo', 'Comisión', 'Debe rendir'],
      ...rows.map((r) => [r.name, r.slug.toUpperCase(), r.organizerName ?? '—', r.people, r.checkedIn, r.revenue, r.online, r.cash, r.commission, r.owed]),
    ]);
  }

  return (
    <>
      <PageHeader eyebrow="Gente" title="Públicas">
        <Button size="sm" onClick={exportLiquidacion}>Exportar liquidación</Button>
      </PageHeader>
      <Card>
        <TableWrap>
          <thead><tr><th>#</th><th>Pública</th><th>Organizador</th><th className="text-right">Vendidas</th><th className="text-right">Ingresaron</th><th className="text-right">Recaudación</th><th className="text-right">Comisión</th><th className="text-right">Debe rendir</th><th className="text-right">Frees</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.userId}>
                <td className="num text-faint">{i + 1}</td>
                <td>{r.name} <span className="num text-xs text-faint">{r.slug.toUpperCase()}</span> {!r.active && <Badge tone="bad">Inactiva</Badge>}</td>
                <td className="text-muted">{r.organizerName ?? <Badge tone="vio">Organizador</Badge>}</td>
                <td className="num text-right">{r.people}</td>
                <td className="num text-right text-muted">{r.checkedIn}</td>
                <td className="num text-right">{money(r.revenue)}</td>
                <td className="num text-right">{money(r.commission)}</td>
                <td className={`num text-right ${r.owed > 0 ? 'text-warn' : 'text-muted'}`}>{money(r.owed)}</td>
                <td className="num text-right">{r.guests}/{r.guestQuota}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
      <Card className="mt-4">
        <CardTitle>Organizadores</CardTitle>
        <TableWrap>
          <thead><tr><th>Organizador</th><th className="text-right">Públicas</th><th className="text-right">Vendidas del equipo</th><th className="text-right">Comisión (override)</th></tr></thead>
          <tbody>
            {orgs.map((o) => {
              const c = organizerCommission(db, o.userId);
              return (
                <tr key={o.userId}>
                  <td>{db.profiles.find((p) => p.id === o.userId)?.name}</td>
                  <td className="num text-right">{db.roles.filter((r) => r.parentId === o.userId).length}</td>
                  <td className="num text-right">{c.people}</td>
                  <td className="num text-right">{money(c.commission)}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        <p className="mt-3 text-xs text-faint">Las reglas de comisión se editan en Plata → Comisiones. Los montos se recalculan solos.</p>
      </Card>
    </>
  );
}
