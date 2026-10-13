import { useEffect, useState, type ReactNode } from 'react';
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
import { Card, CardTitle, ListRow, Progress, Stat, StatGrid } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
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
    { label: 'Online', count: waiting.filter((t) => channelOf.get(t.orderId) === 'online').length, color: '#8b5cf6' },
    { label: 'Efectivo', count: waiting.filter((t) => channelOf.get(t.orderId) !== 'online').length, color: '#5b37b8' },
    { label: 'Listas', count: db.guests.filter((g) => !g.checkedInAt).length, color: '#a78bfa', hollow: true },
  ];
}

interface Todo { text: ReactNode; href: string; cta: string; tone?: 'warn' }

/** "Para hacer": lo que el owner tiene que resolver hoy, con el botón que lleva a hacerlo. */
function ownerTodos(db: DB): Todo[] {
  const todos: Todo[] = [];
  const pending = db.cash.filter((c) => c.kind === 'rendicion' && !c.reconciled);
  if (pending.length) {
    const orgs = new Set(pending.map((c) => c.organizerId)).size;
    todos.push({ text: <><b className="num">{money(pending.reduce((a, c) => a + c.amount, 0))}</b> en efectivo para recibir de {orgs === 1 ? '1 organizador' : `${orgs} organizadores`}</>, href: '/panel/caja', cta: 'Conciliar' });
  }
  const nearLimit = db.promoters.filter((p) => promoterCash(db, p.userId).owed > p.cashLimit * 0.8);
  if (nearLimit.length) todos.push({ text: <><b>{nearLimit.length}</b> {nearLimit.length === 1 ? 'pública está' : 'públicas están'} cerca del tope de efectivo</>, href: '/panel/publicas', cta: 'Ver', tone: 'warn' });
  for (const t of db.ticketTypes) {
    const b = activeBatch(db, t.id);
    if (b && available(b) <= 10) todos.push({ text: <><b>{t.name}</b>: quedan {available(b)} en {b.name}</>, href: '/panel/entradas', cta: 'Revisar' });
  }
  return todos;
}

function TodoList({ todos }: { todos: Todo[] }) {
  return (
    <section aria-labelledby="todo" className="mb-8">
      <h2 id="todo" className="mb-2 text-[15px] font-semibold">Para hacer</h2>
      {todos.length ? (
        <ul className="divide-y divide-line rounded-[var(--radius-box)] border border-line-strong bg-surface">
          {todos.map((t, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className={`min-w-0 text-[15px] ${t.tone === 'warn' ? 'text-[#fcd38a]' : ''}`}>{t.text}</span>
              <LinkButton href={t.href} size="sm" variant="secondary" className="shrink-0">{t.cta}</LinkButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[var(--radius-box)] border border-line px-4 py-3 text-muted">Todo al día. No hay nada pendiente.</p>
      )}
    </section>
  );
}

function OwnerOverview() {
  const db = useDB();
  const s = eventSummary(db);
  const cash = cashSummary(db);
  const rows = promoterRows(db).slice(0, 5);
  return (
    <>
      <PageHeader title="Inicio" description={`Faltan ${daysLeft(db)} días para la fiesta`} />
      <TodoList todos={ownerTodos(db)} />

      <section aria-labelledby="aforo" className="mb-8">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="aforo" className="text-[15px] font-semibold">Aforo: <span className="num">{s.people}</span> de <span className="num">{s.capacity}</span> vendidas</h2>
          <span className="text-sm text-muted">{pct(s.people, s.capacity)}%</span>
        </div>
        <CapacityGrid total={db.event.capacity} segments={capacitySegments(db)} />
      </section>

      <StatGrid>
        <Stat label="Recaudado" value={money(s.gross)} />
        <Stat label="Neto estimado" value={money(s.net)} />
        <Stat label="Efectivo sin rendir" value={money(cash.inStreet)} tone={cash.inStreet > 0 ? 'warn' : undefined} />
        <Stat label="Saldo de barra" value={money(s.barCreditSold)} />
      </StatGrid>
      <details className="group mt-1 border-b border-line">
        <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm text-muted hover:text-ink">
          Cómo se calcula el neto
          <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />
        </summary>
        <div className="pb-4">
          <ListRow><span>Online</span><span className="num">{money(s.online)}</span></ListRow>
          <ListRow><span>Efectivo de públicas</span><span className="num">{money(s.cash)}</span></ListRow>
          <ListRow><span className="text-muted">Mercado Pago (estimado {db.settings.mpFeePct}%)</span><span className="num text-muted">−{money(s.mpFees)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones de públicas</span><span className="num text-muted">−{money(s.rrppCommissions)}</span></ListRow>
          <ListRow><span className="text-muted">Comisiones de organizadores</span><span className="num text-muted">−{money(s.organizerCommissions)}</span></ListRow>
          <ListRow className="border-t border-line-strong"><b>Neto estimado</b><b className="num">{money(s.net)}</b></ListRow>
        </div>
      </details>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section>
          <CardTitle>Entradas vendidas por día</CardTitle>
          <SalesChart data={salesByDay(db)} />
        </section>
        <section>
          <CardTitle right={<a href="/panel/entradas" className="hover:text-ink">Editar</a>}>Tandas</CardTitle>
          {batchProgress(db).map(({ type, batches }) => {
            const a = activeBatch(db, type.id);
            const sold = batches.reduce((x, b) => x + b.sold, 0), quota = batches.reduce((x, b) => x + b.quota, 0);
            return (
              <div key={type.id} className="border-b border-line py-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{type.name}</span>
                  <span className="num text-sm text-muted">{sold}/{quota}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="flex-1"><Progress value={sold} max={quota} /></div>
                  <span className="text-xs whitespace-nowrap text-muted">{a ? `${a.name} · ${money(a.price)}` : 'Agotado'}</span>
                </div>
              </div>
            );
          })}
        </section>
      </div>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-2">
        <section>
          <CardTitle right={<a href="/panel/publicas" className="hover:text-ink">Ver todas</a>}>Públicas que más venden</CardTitle>
          {rows.map((r, i) => (
            <ListRow key={r.userId}>
              <span className="min-w-0 truncate"><span className="num mr-2 text-faint">{i + 1}</span>{r.name}</span>
              <span className="text-right">
                <span className="num block">{r.people} vendidas</span>
                {r.owed > 0 && <span className="num block text-xs text-warn">debe {money(r.owed)}</span>}
              </span>
            </ListRow>
          ))}
        </section>
        <section>
        <CardTitle right={<a href="/panel/auditoria" className="hover:text-ink">Ver todo</a>}>Últimos movimientos</CardTitle>
        {db.audit.slice(0, 5).map((a) => (
          <div key={a.id} className="border-b border-line py-2.5 last:border-b-0">
            <p className="text-[15px]">{a.detail}</p>
            <p className="text-xs text-faint">{a.actorName} · <span className="num">{dateTime(a.at)}</span></p>
          </div>
        ))}
        </section>
      </div>
    </>
  );
}

function OrganizerOverview() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  const com = organizerCommission(db, user!.id);
  const own = promoterRows(db).find((r) => r.userId === user!.id);
  const tot = team.reduce((a, r) => ({ people: a.people + r.people, owed: a.owed + r.owed }), { people: 0, owed: 0 });
  const todos: Todo[] = team
    .filter((r) => r.owed > 0)
    .sort((a, b) => b.owed - a.owed)
    .slice(0, 4)
    .map((r) => ({ text: <><b>{r.name}</b> te tiene que rendir <b className="num">{money(r.owed)}</b></>, href: '/panel/equipo', cta: 'Recibir' }));
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`${team.length} públicas en tu equipo · faltan ${daysLeft(db)} días`} />
      <TodoList todos={todos} />
      <StatGrid>
        <Stat label="Vendidas por el equipo" value={tot.people + (own?.people ?? 0)} />
        <Stat label="Efectivo sin rendirte" value={money(tot.owed)} tone={tot.owed > 0 ? 'warn' : undefined} />
        <Stat label="En tu poder" value={money(organizerHolding(db, user!.id))} sub="Para entregar al owner" />
        <Stat label="Tu comisión" value={money(com.commission + (own ? promoterCommission(db, user!.id).commission : 0))} />
      </StatGrid>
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
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={pos === 1 ? 'Vas primera en el ranking.' : `Vas ${pos}ª: te faltan ${ahead!.people - me.people + 1} para pasar a ${ahead!.name.split(' ')[0]}.`} />
      <ShareCard />
      <div className="mt-6">
        <StatGrid>
          <Stat label="Vendidas" value={me.people} sub={`${me.checkedIn} ya entraron`} />
          <Stat label="Tu comisión" value={money(me.commission)} />
          <Stat label="Lista free" value={`${me.guests}/${me.guestQuota}`} />
        </StatGrid>
      </div>
      <div className="mt-8"><PromoterBlocks share={false} /></div>
    </>
  );
}

/** Lo primero que hace una pública: compartir su link. En el celular abre WhatsApp/IG con un toque. */
function ShareCard() {
  const db = useDB();
  const { user } = useSession();
  const promoter = db.promoters.find((p) => p.userId === user!.id);
  const [qr, setQr] = useState('');
  const url = promoter ? `${location.origin}/r/${promoter.slug}` : '';
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  useEffect(() => {
    if (url) QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#120a1f', light: '#ffffff' } }).then(setQr);
  }, [url]);
  if (!promoter) return null;

  async function share() {
    try {
      if (canShare) await navigator.share({ title: 'Mala Costumbre · 20/11', text: 'Sacá tu entrada para Mala Costumbre · Vie 20/11 en Sucht', url });
      else { await navigator.clipboard.writeText(url); toast('Link copiado'); }
    } catch { /* el usuario canceló */ }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { toast(url); }
  }

  return (
    <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="size-24 shrink-0 self-center rounded-[var(--radius-ctl)] bg-white p-1.5 sm:self-auto [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR de tu link" role="img" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Tu link para vender</p>
        <p className="code mt-0.5 truncate text-muted">{url.replace(/^https?:\/\//, '')}</p>
        <p className="mt-1 text-sm text-muted">Código para el checkout: <b className="code text-ink">{promoter.code}</b></p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-col">
        <Button variant="primary" onClick={share}><Icon name="share" size={18} />{canShare ? 'Compartir' : 'Copiar link'}</Button>
        {canShare ? <Button onClick={copy}><Icon name="copy" size={18} />Copiar</Button> : <LinkButton href={`/r/${promoter.slug}`} target="_blank">Ver como cliente</LinkButton>}
      </div>
    </Card>
  );
}

/** Efectivo, escalón de comisión y ranking (y el link, para el organizador). */
function PromoterBlocks({ share = true }: { share?: boolean }) {
  const db = useDB();
  const { user } = useSession();
  const promoter = db.promoters.find((p) => p.userId === user!.id);
  if (!promoter) return null;
  const cash = promoterCash(db, user!.id);
  const com = promoterCommission(db, user!.id);
  const rule = db.rules.find((r) => r.active && r.beneficiary === 'rrpp' && !r.ticketTypeId && !r.batchId && !r.promoterId);
  const tiers = rule?.tiers.slice().sort((a, b) => a.from - b.from) ?? [];
  const nextTier = tiers.find((t) => t.from > com.people);
  const current = rule ? tierValue(rule, com.people) : 0;
  const rows = promoterRows(db);
  const myPos = rows.findIndex((r) => r.userId === user!.id);
  const visible = rows.filter((_, i) => i < 5 || i === myPos);

  return (
    <div className="flex flex-col gap-8">
      {share && <ShareCard />}
      <div className="grid gap-8 sm:grid-cols-2">
        <section>
          <CardTitle>Tu efectivo</CardTitle>
          <p className="num text-2xl font-semibold">{money(cash.owed)} <span className="text-sm font-normal text-faint">de {money(promoter.cashLimit)}</span></p>
          <div className="my-2.5"><Progress value={cash.owed} max={promoter.cashLimit} tone={cash.owed > promoter.cashLimit * 0.85 ? 'bad' : cash.owed > promoter.cashLimit * 0.6 ? 'warn' : 'vio'} /></div>
          <p className="text-sm text-muted">Es lo que vendiste en efectivo y todavía no rendiste. Al llegar al tope, rendí para seguir vendiendo.</p>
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
              <p className="mt-3 text-sm text-muted">{nextTier ? <>Con <b className="text-ink">{nextTier.from - com.people}</b> entradas más pasás al {nextTier.value}% de todo lo vendido.</> : 'Estás en el escalón más alto.'}</p>
            </>
          ) : <p className="text-sm text-muted">Todavía no hay una regla de comisión.</p>}
        </section>
      </div>
      <section>
        <CardTitle>Ranking</CardTitle>
        <ol>
          {visible.map((r) => {
            const i = rows.indexOf(r);
            const me = r.userId === user!.id;
            return (
              <li key={r.userId} className={`grid grid-cols-[1.5rem_minmax(0,1fr)_auto_4rem] items-center gap-3 border-b border-line py-2 last:border-b-0 ${me ? 'font-semibold text-ink' : 'text-muted'} ${i === 5 && myPos > 5 ? 'border-t border-dashed border-t-line-strong' : ''}`}>
                <span className="num text-faint">{i + 1}</span>
                <span className="truncate">{r.name}{me && ' (vos)'}</span>
                <span className="num">{r.people}</span>
                <Progress value={r.people} max={rows[0]!.people} />
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
