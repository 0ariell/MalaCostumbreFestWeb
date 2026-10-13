import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useDB, useSession } from '@/lib/data';
import { eventSummary, promoterRows, salesByDay, teamRows, batchProgress } from '@/lib/domain/reports';
import { organizerCommission, promoterCommission, tierValue } from '@/lib/domain/commissions';
import { promoterCash, organizerHolding, cashSummary } from '@/lib/domain/cash';
import { activeBatch, available } from '@/lib/domain/batches';
import { dateTime, money, pct } from '@/lib/domain/money';
import type { DB } from '@/lib/domain/types';
import { SalesChart } from '@/components/ui/BarChart';
import { CapacityGrid, type Segment } from '@/components/ui/CapacityGrid';
import { Card, CardTitle, ListRow, Progress, Stat, StatGrid, TableWrap, Tag } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { PageHeader } from './shared';

export default function Resumen() {
  const { can } = useSession();
  if (can('sales.view_all')) return <OwnerOverview />;
  if (can('sales.view_team')) return <OrganizerOverview />;
  return <PromoterOverview />;
}

const daysLeft = (db: DB) => Math.max(0, Math.ceil((new Date(db.event.date).getTime() - Date.now()) / 864e5));

/** Segmentos de la grilla de 400: adentro, vendidas por canal y listas free. */
export function capacitySegments(db: DB): Segment[] {
  const channelOf = new Map(db.orders.map((o) => [o.id, o.channel]));
  const live = db.tickets.filter((t) => t.status !== 'anulada');
  const inside = live.filter((t) => t.status === 'usada').length + db.guests.filter((g) => g.checkedInAt).length;
  const waiting = live.filter((t) => t.status === 'valida');
  return [
    { label: 'Adentro', count: inside, color: '#d6ccff' },
    { label: 'Vendidas online', count: waiting.filter((t) => channelOf.get(t.orderId) === 'online').length, color: '#8b5cf6' },
    { label: 'Vendidas en efectivo', count: waiting.filter((t) => channelOf.get(t.orderId) !== 'online').length, color: '#5b37b8' },
    { label: 'Listas free', count: db.guests.filter((g) => !g.checkedInAt).length, color: '#a78bfa', hollow: true },
  ];
}

function OwnerOverview() {
  const db = useDB();
  const s = eventSummary(db);
  const cash = cashSummary(db);
  const rows = promoterRows(db).slice(0, 6);
  const active = db.ticketTypes.map((t) => activeBatch(db, t.id)).filter(Boolean);
  return (
    <>
      <PageHeader
        title="Resumen"
        description={<>Faltan {daysLeft(db)} días · {active.length ? `Tanda actual: ${[...new Set(active.map((b) => b!.name))].join(', ')}` : 'Todo agotado'}</>}
      />

      <section aria-labelledby="aforo" className="mb-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="aforo" className="text-[15px] font-semibold">Aforo de {db.event.venue}: <span className="num">{s.people}</span> de <span className="num">{s.capacity}</span> vendidas</h2>
          <span className="text-sm text-muted">{pct(s.people, s.capacity)}% · {Math.max(0, s.capacity - s.people - s.guests)} lugares libres</span>
        </div>
        <CapacityGrid total={db.event.capacity} segments={capacitySegments(db)} />
      </section>

      <StatGrid>
        <Stat label="Recaudado" value={money(s.gross)} sub={`${money(s.online)} online · ${money(s.cash)} efectivo`} />
        <Stat label="Neto estimado" value={money(s.net)} sub={`Después de MP (${db.settings.mpFeePct}%) y comisiones`} />
        <Stat label="Efectivo sin rendir" value={money(cash.inStreet)} tone={cash.inStreet > 0 ? 'warn' : undefined} sub={<a className="underline hover:text-ink" href="/panel/caja">Ver caja</a>} />
        <Stat label="Saldo de barra vendido" value={money(s.barCreditSold)} sub={`${money(s.barCreditUsed)} ya consumido`} />
      </StatGrid>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
        <section>
          <CardTitle>Entradas vendidas por día</CardTitle>
          <SalesChart data={salesByDay(db)} />
        </section>
        <section>
          <CardTitle>Cómo se llega al neto</CardTitle>
          <ListRow><span>Online</span><span className="num">{money(s.online)}</span></ListRow>
          <ListRow><span>Efectivo de públicas</span><span className="num">{money(s.cash)}</span></ListRow>
          <ListRow><span className="text-muted">Mercado Pago (estimado)</span><span className="num text-muted">−{money(s.mpFees)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones de públicas</span><span className="num text-muted">−{money(s.rrppCommissions)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones de organizadores</span><span className="num text-muted">−{money(s.organizerCommissions)}</span></ListRow>
          <ListRow className="border-t border-line-strong"><b>Neto estimado</b><b className="num text-lg">{money(s.net)}</b></ListRow>
          <p className="mt-2 text-xs text-faint">{pct(s.direct, s.gross)}% de lo vendido llegó sin pública.</p>
        </section>
      </div>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle right={<a href="/panel/entradas" className="hover:text-ink">Editar precios</a>}>Tandas</CardTitle>
          <TableWrap>
            <thead><tr><th>Entrada</th><th>Tanda actual</th><th className="text-right">Vendidas</th><th className="text-right">Quedan</th></tr></thead>
            <tbody>
              {batchProgress(db).map(({ type, batches }) => {
                const a = activeBatch(db, type.id);
                const sold = batches.reduce((x, b) => x + b.sold, 0), quota = batches.reduce((x, b) => x + b.quota, 0);
                return (
                  <tr key={type.id}>
                    <td className="font-medium">{type.name}</td>
                    <td>{a ? <Tag active>{a.name} · {money(a.price)}</Tag> : <span className="text-[#fca5a5]">Agotado</span>}</td>
                    <td className="num text-right">{sold}<span className="text-faint">/{quota}</span></td>
                    <td className="num text-right">{a ? available(a) : 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        </Card>
        <Card>
          <CardTitle right={<a href="/panel/publicas" className="hover:text-ink">Ver todas</a>}>Públicas que más venden</CardTitle>
          <TableWrap>
            <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Recaudación</th><th className="text-right">Debe rendir</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId}><td>{r.name}</td><td className="num text-right">{r.people}</td><td className="num text-right">{money(r.revenue)}</td><td className={`num text-right ${r.owed > 0 ? 'text-warn' : 'text-faint'}`}>{r.owed > 0 ? money(r.owed) : 'Al día'}</td></tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>

      <section className="mt-8">
        <CardTitle right={<a href="/panel/auditoria" className="hover:text-ink">Auditoría completa</a>}>Últimos movimientos</CardTitle>
        {db.audit.slice(0, 7).map((a) => (
          <ListRow key={a.id}>
            <span className="min-w-0 truncate">{a.detail}</span>
            <span className="text-xs text-faint">{a.actorName} · <span className="num">{dateTime(a.at)}</span></span>
          </ListRow>
        ))}
      </section>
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
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Tu equipo: ${team.length} públicas · faltan ${daysLeft(db)} días`}>
        <LinkButton href="/panel/equipo" variant="secondary" size="sm">Gestionar equipo</LinkButton>
      </PageHeader>
      <StatGrid>
        <Stat label="Vendidas por el equipo" value={tot.people + (own?.people ?? 0)} sub="Incluye las tuyas" />
        <Stat label="Recaudación del equipo" value={money(tot.revenue + (own?.revenue ?? 0))} />
        <Stat label="Efectivo sin rendirte" value={money(tot.owed)} tone={tot.owed > 0 ? 'warn' : undefined} />
        <Stat label="Efectivo en tu poder" value={money(organizerHolding(db, user!.id))} sub="Para entregar al owner" />
        <Stat label="Tu comisión estimada" value={money(com.commission + (own ? promoterCommission(db, user!.id).commission : 0))} />
      </StatGrid>
      <Card className="mt-8">
        <CardTitle>Tu equipo</CardTitle>
        <TableWrap>
          <thead><tr><th>Pública</th><th className="text-right">Vendidas</th><th className="text-right">Online</th><th className="text-right">Efectivo</th><th className="text-right">Debe rendir</th><th className="text-right">Lista free</th></tr></thead>
          <tbody>
            {team.map((r) => (
              <tr key={r.userId}><td>{r.name} <span className="code text-faint">{r.slug.toUpperCase()}</span></td><td className="num text-right">{r.people}</td><td className="num text-right">{money(r.online)}</td><td className="num text-right">{money(r.cash)}</td><td className={`num text-right ${r.owed > 0 ? 'text-warn' : 'text-faint'}`}>{r.owed > 0 ? money(r.owed) : 'Al día'}</td><td className="num text-right">{r.guests}/{r.guestQuota}</td></tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
      <div className="mt-8"><PromoterBlocks /></div>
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
  const ahead = rows[pos - 2];
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={pos === 1 ? 'Vas primera en el ranking.' : `Vas ${pos}ª. Te faltan ${ahead!.people - me.people + 1} para pasar a ${ahead!.name.split(' ')[0]}.`}>
        <LinkButton href="/panel/vender" variant="primary" size="sm">Vender en efectivo</LinkButton>
      </PageHeader>
      <StatGrid>
        <Stat label="Entradas vendidas" value={me.people} sub={`${me.checkedIn} ya ingresaron`} />
        <Stat label="Recaudación que generaste" value={money(me.revenue)} sub={`${money(me.online)} online · ${money(me.cash)} efectivo`} />
        <Stat label="Tu comisión estimada" value={money(me.commission)} />
        <Stat label="Lista free" value={`${me.guests}/${me.guestQuota}`} sub={<a className="underline hover:text-ink" href="/panel/listas">Cargar invitados</a>} />
      </StatGrid>
      <div className="mt-8"><PromoterBlocks /></div>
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
    if (url) QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#120a1f', light: '#ffffff' } }).then(setQr);
  }, [url]);
  if (!promoter) return null;
  const cash = promoterCash(db, user!.id);
  const com = promoterCommission(db, user!.id);
  const rule = db.rules.find((r) => r.active && r.beneficiary === 'rrpp' && !r.ticketTypeId && !r.batchId && !r.promoterId);
  const tiers = rule?.tiers.slice().sort((a, b) => a.from - b.from) ?? [];
  const nextTier = tiers.find((t) => t.from > com.people);
  const current = rule ? tierValue(rule, com.people) : 0;
  const rows = promoterRows(db);

  async function copy() {
    try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { toast(url); }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardTitle>Tu link</CardTitle>
          <div className="flex items-center gap-5">
            <div className="size-28 shrink-0 rounded-[var(--radius-ctl)] bg-white p-1.5 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR de tu link" role="img" />
            <div className="min-w-0">
              <p className="code truncate text-ink">{url.replace(/^https?:\/\//, '')}</p>
              <p className="mt-1 text-sm text-muted">Si te compran sin el link, que escriban tu código <b className="code text-ink">{promoter.code}</b></p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={copy}>Copiar link</Button>
                <LinkButton size="sm" variant="ghost" href={`/r/${promoter.slug}`} target="_blank">Ver como cliente</LinkButton>
              </div>
            </div>
          </div>
        </Card>
        <div className="grid gap-6 sm:grid-cols-2">
          <section>
            <CardTitle>Tu efectivo</CardTitle>
            <p className="num text-2xl font-semibold">{money(cash.owed)} <span className="text-sm font-normal text-faint">de {money(promoter.cashLimit)}</span></p>
            <div className="my-2.5"><Progress value={cash.owed} max={promoter.cashLimit} tone={cash.owed > promoter.cashLimit * 0.85 ? 'bad' : cash.owed > promoter.cashLimit * 0.6 ? 'warn' : 'vio'} /></div>
            <p className="text-sm text-muted">Vendiste {money(cash.sold)} y rendiste {money(cash.rendered)}. Al llegar al tope no podés vender más en efectivo hasta rendir.</p>
          </section>
          <section>
            <CardTitle>Tu comisión</CardTitle>
            {rule ? (
              <>
                <ol className="flex items-end gap-1" aria-label="Escalones">
                  {tiers.map((t) => (
                    <li key={t.from} className={`flex-1 border-t-2 pt-1.5 text-center ${current === t.value && com.people >= t.from ? 'border-chrome text-ink' : com.people >= t.from ? 'border-violet text-muted' : 'border-line-strong text-faint'}`}>
                      <b className="num block text-lg">{t.value}%</b>
                      <span className="text-xs">desde {t.from}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-sm text-muted">{nextTier ? <>Con <b className="text-ink">{nextTier.from - com.people}</b> entradas más pasás al {nextTier.value}% sobre todo lo vendido.</> : 'Estás en el escalón más alto.'}</p>
              </>
            ) : <p className="text-sm text-muted">Todavía no hay una regla de comisión.</p>}
          </section>
        </div>
      </div>
      <Card>
        <CardTitle>Ranking de públicas</CardTitle>
        <ol>
          {rows.map((r, i) => (
            <li key={r.userId} className={`grid grid-cols-[1.75rem_1fr_auto_5rem] items-center gap-3 border-b border-line py-2 last:border-b-0 ${r.userId === user!.id ? 'font-semibold text-ink' : 'text-muted'}`}>
              <span className="num text-faint">{i + 1}</span>
              <span className="truncate">{r.name}{r.userId === user!.id && ' (vos)'}</span>
              <span className="num">{r.people}</span>
              <Progress value={r.people} max={rows[0]!.people} />
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
