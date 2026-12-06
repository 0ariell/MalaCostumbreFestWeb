import { useSession } from '@/lib/data';
import { teamRows } from '@/lib/domain/reports';
import { Badge, Card, CardTitle, Empty } from '@/components/ui/primitives';
import { PageHeader, RefsGate, useBaseDB } from './shared';
import { useBoard } from './Ranking';
import { LinkButton } from '@/components/ui/Button';

/** Organizador: cuánto vendió cada pública de su equipo. Las sumas al equipo las hacen los dueños. */
function EquipoBody() {
  const db = useBaseDB();
  const { user } = useSession();
  // Las ventas salen del ranking del servidor: el organizador no puede leer las entradas de su equipo.
  const { board } = useBoard();
  const stat = (id: string) => board?.rows.find((b) => b.promoterId === id);
  const team = teamRows(db, user!.id).map((r) => ({ ...r, people: (stat(r.userId)?.entries ?? 0) + (stat(r.userId)?.vipUnits ?? 0), checkedIn: stat(r.userId)?.checkedIn ?? 0 }));
  return (
    <>
      <PageHeader title="Mi equipo de públicas"><LinkButton href="/panel/ventas-equipo">Ver ventas del equipo</LinkButton></PageHeader>
      <Card>
        <CardTitle>Rendimiento de las públicas</CardTitle>
        {team.length ? (
          <ul>
            {team.map((r) => (
              <li key={r.userId} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.name}</span>
                  <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted"><span className="num">{r.slug.toUpperCase()}</span>{!r.active && <Badge tone="bad">Inactiva</Badge>}</span>
                </span>
                <span className="shrink-0 text-right">
                  <b className="num block text-lg">{r.people}</b>
                  <span className="text-[13px] text-muted">{r.people === 1 ? 'vendida' : 'vendidas'} · {r.checkedIn} adentro</span>
                </span>
              </li>
            ))}
          </ul>
        ) : <Empty>Todavía no tenés públicas en tu equipo.</Empty>}
        <p className="mt-3 text-sm text-muted">Para sumar a alguien, pasale el nombre y el mail a los dueños: lo invitan desde “Accesos del equipo” y queda a tu cargo.</p>
      </Card>
    </>
  );
}

/** Espera los datos básicos compartidos de la fecha (F5.4), sin "toda la base". */
export default function Equipo() {
  return <RefsGate><EquipoBody /></RefsGate>;
}
