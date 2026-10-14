import { useDB, useSession } from '@/lib/data';
import { teamRows } from '@/lib/domain/reports';
import { Badge, Card, CardTitle, Empty, TableWrap } from '@/components/ui/primitives';
import { PageHeader } from './shared';

/** Organizador: cuánto vendió cada pública de su equipo. Las sumas al equipo las hacen los dueños. */
export default function Equipo() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  return (
    <>
      <PageHeader title="Mi equipo" />
      <Card>
        <CardTitle>Públicas de tu equipo</CardTitle>
        {team.length ? (
          <TableWrap>
            <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Ingresaron</th></tr></thead>
            <tbody>
              {team.map((r) => (
                <tr key={r.userId}>
                  <td>{r.name} <span className="num text-xs text-faint">{r.slug.toUpperCase()}</span> {!r.active && <Badge tone="bad">Inactiva</Badge>}</td>
                  <td className="num text-right">{r.people}</td>
                  <td className="num text-right text-muted">{r.checkedIn}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : <Empty>Todavía no tenés públicas en tu equipo.</Empty>}
        <p className="mt-3 text-sm text-muted">Para sumar a alguien, pasale el nombre y el mail a los dueños: lo invitan desde “Accesos del equipo” y queda a tu cargo.</p>
      </Card>
    </>
  );
}
