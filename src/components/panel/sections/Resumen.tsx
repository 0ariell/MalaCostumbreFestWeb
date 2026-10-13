import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useDB, useSession } from '@/lib/data';
import { eventSummary, promoterRows, salesByDay, teamRows, batchProgress } from '@/lib/domain/reports';
import { organizerCommission, promoterCommission, tierValue } from '@/lib/domain/commissions';
import { promoterCash, organizerHolding } from '@/lib/domain/cash';
import { activeBatch, available } from '@/lib/domain/batches';
import { dateTime, money, pct } from '@/lib/domain/money';
import { SalesChart } from '@/components/ui/BarChart';
import { Badge, Card, CardTitle, ListRow, Progress, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { PageHeader } from './shared';

export default function Resumen() {
  const { can } = useSession();
  if (can('sales.view_all')) return <OwnerOverview />;
  if (can('sales.view_team')) return <OrganizerOverview />;
  return <PromoterOverview />;
}

function OwnerOverview() {
  const db = useDB();
  const s = eventSummary(db);
  const rows = promoterRows(db).slice(0, 6);
  const days = salesByDay(db);
  const recent = db.audit.slice(0, 7);
  return (
    <>
      <PageHeader eyebrow="Panel del owner · en vivo" title="Resumen">
        <Badge tone="ok" dot>{db.event.status === 'en_venta' ? 'En venta' : db.event.status}</Badge>
      </PageHeader>
      <StatGrid>
        <Stat label="Entradas vendidas" value={<>{s.people}<span className="text-sm text-faint"> / {s.capacity}</span></>}><Progress value={s.people} max={s.capacity} /></Stat>
        <Stat label="Recaudado bruto" value={money(s.gross)} sub={`${money(s.online)} online · ${money(s.cash)} efectivo`} />
        <Stat label="Neto estimado" value={money(s.net)} sub={`Menos MP ${db.settings.mpFeePct}% y comisiones`} />
        <Stat label="Crédito de barra" value={money(s.barCreditSold)} sub={`${money(s.barCreditUsed)} consumido`} />
        <Stat label="Adentro ahora" value={s.inside} sub={`${s.guests} en listas free · ${s.guestsIn} ingresaron`} />
      </StatGrid>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[2fr_1fr]">
        <Card><CardTitle>Entradas por día</CardTitle><SalesChart data={days} /></Card>
        <Card>
          <CardTitle>De dónde viene la plata</CardTitle>
          {[
            ['Públicas · online', s.online - db.orders.filter((o) => o.status === 'pagada' && !o.promoterId && o.channel === 'online').reduce((a, o) => a + o.total, 0)],
            ['Públicas · efectivo', s.cash],
            ['Directo (sin pública)', s.direct],
          ].map(([l, v]) => (
            <div key={l as string} className="mb-3">
              <div className="mb-1.5 flex justify-between gap-2 text-sm"><span>{l}</span><span className="num">{money(v as number)} <span className="text-faint">{pct(v as number, s.gross)}%</span></span></div>
              <Progress value={v as number} max={s.gross} />
            </div>
          ))}
          <ListRow><span className="text-muted">Mercado Pago (est.)</span><span className="num">−{money(s.mpFees)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones públicas</span><span className="num">−{money(s.rrppCommissions)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones organizadores</span><span className="num">−{money(s.organizerCommissions)}</span></ListRow>
          <ListRow><b>Neto estimado</b><b className="num">{money(s.net)}</b></ListRow>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle right={<a href="/panel/entradas" className="text-xs text-violet-hi">Editar</a>}>Tandas</CardTitle>
          <div className="flex flex-col gap-4">
            {batchProgress(db).map(({ type, batches }) => {
              const active = activeBatch(db, type.id);
              return (
                <div key={type.id}>
                  <div className="mb-1.5 flex justify-between gap-2 text-sm"><b>{type.name}</b><span className="text-faint">{active ? `Activa: ${active.name} · quedan ${available(active)}` : 'Agotado'}</span></div>
                  <div className="grid grid-cols-3 gap-2">
                    {batches.map((b) => (
                      <div key={b.id} className={b.id === active?.id ? '' : 'opacity-60'}>
                        <Progress value={b.sold} max={b.quota} />
                        <div className="num mt-1 text-[11px] text-faint">{b.sold}/{b.quota} · {money(b.price)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card>
          <CardTitle right={<a href="/panel/publicas" className="text-xs text-violet-hi">Ver todas</a>}>Ranking de públicas</CardTitle>
          <TableWrap>
            <thead><tr><th>#</th><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Recaudación</th><th className="text-right">Debe rendir</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.userId}><td className="num text-faint">{i + 1}</td><td>{r.name}</td><td className="num text-right">{r.people}</td><td className="num text-right">{money(r.revenue)}</td><td className={`num text-right ${r.owed > 0 ? 'text-warn' : 'text-muted'}`}>{money(r.owed)}</td></tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle right={<a href="/panel/auditoria" className="text-xs text-violet-hi">Auditoría completa</a>}>Actividad reciente</CardTitle>
        {recent.map((a) => (
          <ListRow key={a.id}><span className="min-w-0 truncate"><span className="num text-xs text-faint">{dateTime(a.at)}</span>&nbsp; {a.detail}</span><Badge>{a.actorName}</Badge></ListRow>
        ))}
      </Card>
    </>
  );
}

function OrganizerOverview() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  const com = organizerCommission(db, user!.id);
  const own = promoterRows(db).find((r) => r.userId === user!.id);
  const tot = team.reduce((a, r) => ({ people: a.people + r.people, revenue: a.revenue + r.revenue, owed: a.owed + r.owed }), { people: 0, revenue: 0, owed: 0 });
  return (
    <>
      <PageHeader eyebrow="Organizador de públicas" title={`Hola, ${user!.name.split(' ')[0]}`}>
        <LinkButton href="/panel/equipo" variant="secondary" size="sm">Gestionar equipo</LinkButton>
      </PageHeader>
      <StatGrid>
        <Stat label="Vendidas por tu equipo" value={tot.people + (own?.people ?? 0)} sub={`${team.length} públicas + vos`} />
        <Stat label="Recaudación del equipo" value={money(tot.revenue + (own?.revenue ?? 0))} />
        <Stat label="Efectivo en la calle" value={money(tot.owed)} tone={tot.owed > 0 ? 'warn' : undefined} sub="Lo que tus públicas no te rindieron" />
        <Stat label="Efectivo en tu poder" value={money(organizerHolding(db, user!.id))} sub="Pendiente de entregar al owner" />
        <Stat label="Tu comisión estimada" value={money(com.commission + (own ? promoterCommission(db, user!.id).commission : 0))} sub="Override del equipo + tus ventas" />
      </StatGrid>
      <Card className="mt-4">
        <CardTitle>Tu equipo</CardTitle>
        <TableWrap>
          <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Online</th><th className="text-right">Efectivo</th><th className="text-right">Debe rendir</th><th className="text-right">Frees</th></tr></thead>
          <tbody>
            {team.map((r) => (
              <tr key={r.userId}><td>{r.name} <span className="num text-xs text-faint">{r.slug.toUpperCase()}</span></td><td className="num text-right">{r.people}</td><td className="num text-right">{money(r.online)}</td><td className="num text-right">{money(r.cash)}</td><td className={`num text-right ${r.owed > 0 ? 'text-warn' : 'text-muted'}`}>{money(r.owed)}</td><td className="num text-right">{r.guests}/{r.guestQuota}</td></tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
      <div className="mt-4"><PromoterBlocks /></div>
    </>
  );
}

function PromoterOverview() {
  const db = useDB();
  const { user } = useSession();
  const rows = promoterRows(db);
  const me = rows.find((r) => r.userId === user!.id);
  const pos = rows.findIndex((r) => r.userId === user!.id) + 1;
  if (!me) return <Card><p className="text-muted">Tu usuario no tiene un código de pública asignado.</p></Card>;
  return (
    <>
      <PageHeader eyebrow="Panel de pública" title={`Hola, ${user!.name.split(' ')[0]}`}>
        <LinkButton href="/panel/vender" variant="primary" size="sm">Vender en efectivo</LinkButton>
      </PageHeader>
      <StatGrid>
        <Stat label="Entradas vendidas" value={me.people} sub={`${me.checkedIn} ya ingresaron`} />
        <Stat label="Recaudación generada" value={money(me.revenue)} sub={`${money(me.online)} online · ${money(me.cash)} efectivo`} />
        <Stat label="Comisión estimada" value={money(me.commission)} />
        <Stat label="Ranking" value={<>#{pos}<span className="text-sm text-faint"> de {rows.length}</span></>} sub={pos === 1 ? 'Vas primera ✦' : `A ${rows[pos - 2]!.people - me.people + 1} de pasar a ${rows[pos - 2]!.name.split(' ')[0]}`} />
      </StatGrid>
      <div className="mt-4"><PromoterBlocks /></div>
    </>
  );
}

/** Link, caja, escalón de comisión y ranking: lo que ve una pública (y el organizador sobre sí mismo). */
function PromoterBlocks() {
  const db = useDB();
  const { user } = useSession();
  const promoter = db.promoters.find((p) => p.userId === user!.id);
  const [qr, setQr] = useState('');
  const url = promoter ? `${location.origin}/r/${promoter.slug}` : '';
  useEffect(() => {
    if (url) QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#130a24', light: '#ffffff' } }).then(setQr);
  }, [url]);
  if (!promoter) return null;
  const cash = promoterCash(db, user!.id);
  const com = promoterCommission(db, user!.id);
  const rule = db.rules.find((r) => r.active && r.beneficiary === 'rrpp' && !r.ticketTypeId && !r.batchId && !r.promoterId);
  const nextTier = rule?.tiers.slice().sort((a, b) => a.from - b.from).find((t) => t.from > com.people);
  const rows = promoterRows(db);

  async function copy() {
    try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { toast(url); }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card>
        <CardTitle>Tu link para compartir</CardTitle>
        <div className="flex items-center gap-4">
          <div className="size-28 shrink-0 rounded-lg bg-white p-1.5 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR de tu link" role="img" />
          <div className="min-w-0">
            <code className="num block truncate text-sm">{url.replace(/^https?:\/\//, '')}</code>
            <p className="mt-1 text-xs text-muted">Código: <b className="num text-ink">{promoter.code}</b></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={copy}>Copiar link</Button>
              <LinkButton size="sm" variant="ghost" href={`/r/${promoter.slug}`} target="_blank">Ver como cliente</LinkButton>
            </div>
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle>Tu caja de efectivo</CardTitle>
        <div className="num text-2xl font-semibold">{money(cash.owed)} <span className="text-sm text-faint">/ tope {money(promoter.cashLimit)}</span></div>
        <div className="my-2"><Progress value={cash.owed} max={promoter.cashLimit} tone={cash.owed > promoter.cashLimit * 0.85 ? 'bad' : cash.owed > promoter.cashLimit * 0.6 ? 'warn' : 'vio'} /></div>
        <p className="text-xs text-muted">Vendiste {money(cash.sold)} en efectivo y rendiste {money(cash.rendered)}. Si llegás al tope no podés vender más en efectivo hasta rendir.</p>
      </Card>
      <Card>
        <CardTitle>Tu comisión</CardTitle>
        {rule ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              {rule.tiers.slice().sort((a, b) => a.from - b.from).map((t) => (
                <Badge key={t.from} tone={tierValue(rule, com.people) === t.value && com.people >= t.from ? 'vio' : 'neutral'}>{t.value}% desde {t.from}</Badge>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">
              {nextTier ? <>Te faltan <b className="text-ink">{nextTier.from - com.people}</b> entradas para pasar al {nextTier.value}% sobre todo lo vendido.</> : 'Estás en el escalón más alto.'}
            </p>
            <p className="num mt-2 text-xl font-semibold">{money(com.commission)}</p>
          </>
        ) : <p className="text-sm text-muted">Todavía no hay una regla de comisión definida.</p>}
      </Card>
      <Card className="xl:col-span-3">
        <CardTitle>Ranking de públicas</CardTitle>
        {rows.map((r, i) => (
          <ListRow key={r.userId} className={r.userId === user!.id ? '-mx-2 rounded-lg bg-violet/10 px-2' : ''}>
            <span className="min-w-0 truncate"><b className="num text-faint">{i + 1}</b>&nbsp; {r.name}</span>
            <span className="flex items-center gap-3"><span className="num">{r.people}</span><span className="w-24"><Progress value={r.people} max={rows[0]!.people} /></span></span>
          </ListRow>
        ))}
      </Card>
    </div>
  );
}
