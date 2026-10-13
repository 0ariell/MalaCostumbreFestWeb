import { api, useDB, useSession } from '@/lib/data';
import { cashSummary, organizerHolding, promoterCash } from '@/lib/domain/cash';
import { teamRows } from '@/lib/domain/reports';
import { dateTime, money } from '@/lib/domain/money';
import { Button } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, ListRow, Progress, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { PageHeader, nameOf } from './shared';

export default function Caja() {
  const { can } = useSession();
  if (can('cash.reconcile')) return <OwnerCash />;
  if (can('cash.receive')) return <OrganizerCash />;
  return <PromoterCashView />;
}

function Flow() {
  return (
    <ol className="mt-6 grid gap-x-6 gap-y-2 border-l border-line pl-4 text-sm text-muted sm:grid-cols-3 sm:border-l-0 sm:pl-0">
      {['La pública cobra en efectivo y la entrada se emite al instante.', 'La pública le rinde la plata a su organizador, que la registra.', 'El organizador se la entrega al owner, que la concilia.'].map((t, i) => (
        <li key={i} className="flex gap-2"><b className="num text-ink">{i + 1}.</b>{t}</li>
      ))}
    </ol>
  );
}

function OwnerCash() {
  const db = useDB();
  const s = cashSummary(db);
  const pending = db.cash.filter((c) => c.kind === 'rendicion' && !c.reconciled);
  const byOrg = [...new Set(pending.map((c) => c.organizerId))];
  const barCash = db.barSales.filter((b) => b.extraMethod === 'efectivo').reduce((a, b) => a + b.paidExtra, 0);
  const barQr = db.barSales.filter((b) => b.extraMethod === 'qr_mp').reduce((a, b) => a + b.paidExtra, 0);
  return (
    <>
      <PageHeader title="Control de efectivo" description="Consultá quién tiene el dinero y confirmá las entregas recibidas." />
      <StatGrid>
        <Stat label="En manos de las públicas" value={money(s.inStreet)} tone={s.inStreet > 0 ? 'warn' : undefined} sub="Vendido en efectivo y no rendido" />
        <Stat label="En manos de organizadores" value={money(s.withOrganizers)} sub="Rendido, falta entregarte" />
        <Stat label="Conciliado" value={money(s.reconciled)} tone="ok" sub="Ya está en tu caja" />
        <Stat label="Barra (cobrado aparte)" value={money(barCash + barQr)} sub={`${money(barCash)} efectivo · ${money(barQr)} QR`} />
      </StatGrid>
      <Flow />
      <Card className="mt-4">
        <CardTitle>Entregas pendientes de confirmar</CardTitle>
        {pending.length ? byOrg.map((org) => {
          const list = pending.filter((c) => c.organizerId === org);
          return (
            <div key={org} className="mb-4 last:mb-0">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <b>{nameOf(db, org)}</b>
                <span className="text-sm text-muted">Tiene <b className="num text-ink">{money(list.reduce((a, c) => a + c.amount, 0))}</b> para entregarte</span>
              </div>
              <TableWrap>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id}>
                      <td className="num text-muted">{dateTime(c.at)}</td>
                      <td>{c.promoterId === c.organizerId ? `Ventas propias de ${nameOf(db, c.promoterId)}` : `Rendición de ${nameOf(db, c.promoterId)}`}</td>
                      <td className="num text-right">{money(c.amount)}</td>
                      <td className="text-right"><Button size="sm" onClick={async () => report(await api.reconcileCash(c.id), `Conciliado ${money(c.amount)}`)}>Recibí la plata</Button></td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          );
        }) : <Empty>No hay rendiciones pendientes.</Empty>}
      </Card>
      <Card className="mt-4">
        <CardTitle>Saldo por pública</CardTitle>
        <TableWrap>
          <thead><tr><th>Pública</th><th className="text-right">Vendió en efectivo</th><th className="text-right">Entregó</th><th className="text-right">Debe</th><th>Límite</th></tr></thead>
          <tbody>
            {db.promoters.map((p) => {
              const c = promoterCash(db, p.userId);
              return (
                <tr key={p.userId}>
                  <td>{nameOf(db, p.userId)}</td>
                  <td className="num text-right">{money(c.sold)}</td>
                  <td className="num text-right">{money(c.rendered)}</td>
                  <td className={`num text-right ${c.owed > 0 ? 'text-warn' : 'text-muted'}`}>{money(c.owed)}</td>
                  <td className="w-40"><Progress value={c.owed} max={p.cashLimit} tone={c.owed > p.cashLimit * 0.85 ? 'bad' : 'vio'} /></td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      </Card>
    </>
  );
}

function OrganizerCash() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  const holding = organizerHolding(db, user!.id);
  const history = db.cash.filter((c) => c.kind === 'rendicion' && c.organizerId === user!.id).slice().reverse();
  return (
    <>
      <PageHeader title="Caja de tu equipo" />
      <StatGrid>
        <Stat label="Efectivo en la calle" value={money(team.reduce((a, r) => a + r.owed, 0))} tone="warn" sub="Tus públicas todavía lo tienen" />
        <Stat label="En tu poder" value={money(holding)} sub="Entregáselo al owner" />
        <Stat label="Tu propia caja" value={money(promoterCash(db, user!.id).owed)} sub="Lo que vendiste vos en efectivo" />
      </StatGrid>
      <Flow />
      <Card className="mt-4">
        <CardTitle right={<a className="text-xs text-violet-hi" href="/panel/equipo">Recibir efectivo</a>}>Rendiciones que recibiste</CardTitle>
        {history.length ? history.map((c) => (
          <ListRow key={c.id}>
            <span className="min-w-0 truncate"><span className="num text-xs text-faint">{dateTime(c.at)}</span>&nbsp; {nameOf(db, c.promoterId)}</span>
            <span className="flex items-center gap-2"><span className="num">{money(c.amount)}</span>{c.reconciled ? <Badge tone="ok">Entregado</Badge> : <Badge tone="warn">En tu poder</Badge>}</span>
          </ListRow>
        )) : <Empty>Todavía no recibiste rendiciones.</Empty>}
      </Card>
    </>
  );
}

function PromoterCashView() {
  const db = useDB();
  const { user } = useSession();
  const p = db.promoters.find((x) => x.userId === user!.id);
  const c = promoterCash(db, user!.id);
  const history = db.cash.filter((x) => x.promoterId === user!.id).slice().reverse();
  return (
    <>
      <PageHeader title="Tu caja" />
      <StatGrid>
        <Stat label="Efectivo por entregar" value={money(c.owed)} tone={c.owed > 0 ? 'warn' : undefined}><Progress value={c.owed} max={p?.cashLimit ?? 1} /></Stat>
        <Stat label="Vendiste en efectivo" value={money(c.sold)} />
        <Stat label="Entregaste" value={money(c.rendered)} />
        <Stat label="Límite" value={money(p?.cashLimit ?? 0)} sub="Máximo sin rendir" />
      </StatGrid>
      <Card className="mt-4">
        <CardTitle>Movimientos</CardTitle>
        {history.length ? history.map((x) => (
          <ListRow key={x.id}>
            <span className="min-w-0 truncate"><span className="num text-xs text-faint">{dateTime(x.at)}</span>&nbsp; {x.kind === 'venta' ? 'Venta en efectivo' : x.kind === 'rendicion' ? `Entregaste a ${nameOf(db, x.organizerId)}` : x.note ?? 'Ajuste'}</span>
            <span className={`num ${x.kind === 'venta' ? '' : 'text-muted'}`}>{x.kind === 'venta' ? '+' : '−'}{money(Math.abs(x.amount))}</span>
          </ListRow>
        )) : <Empty>Sin movimientos.</Empty>}
      </Card>
    </>
  );
}
