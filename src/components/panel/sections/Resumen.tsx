import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { ActionCard, Card, CardTitle, ListRow, Progress, Stat, StatGrid } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { ReadinessSummary, useReadiness } from './Estado';
import { SaleControl, VibeStats } from './VentaControl';
import { PendingTransfers } from './Transferencias';
import { RankingCard, useBoard } from './Ranking';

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

interface Todo { title: ReactNode; detail?: ReactNode; href: string; icon: IconName; tone?: 'warn' | 'vio' }

/** "Para hacer": lo que el owner tiene que resolver hoy. Cada uno es un botón que lleva a hacerlo. */
function ownerTodos(db: DB): Todo[] {
  const todos: Todo[] = [];
  // Plan 14: no hay efectivo de entradas; lo pendiente son las transferencias por confirmar.
  const transfers = db.orders.filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia');
  if (transfers.length) todos.push({ icon: 'wallet', tone: 'warn', title: `${transfers.length} ${transfers.length === 1 ? 'transferencia' : 'transferencias'} por confirmar`, detail: 'Revisá el banco y confirmá en Ventas', href: '/panel/ventas' });
  for (const t of db.ticketTypes) {
    const b = activeBatch(db, t.id);
    if (b && available(b) <= 10) todos.push({ icon: 'receipt', title: `${t.name}: quedan ${available(b)}`, detail: `Se termina ${b.name}. Revisá precio y cupo`, href: '/panel/entradas' });
  }
  return todos;
}

function TodoList({ todos, empty = 'Todo al día. No hay nada pendiente.' }: { todos: Todo[]; empty?: string }) {
  return (
    <section aria-labelledby="todo">
      <h2 id="todo" className="mb-3 text-base font-semibold">Para hacer</h2>
      {todos.length ? (
        <div className="flex flex-col gap-2">
          {todos.map((t, i) => <ActionCard key={i} href={t.href} icon={t.icon} tone={t.tone} title={t.title} detail={t.detail} />)}
        </div>
      ) : (
        <p className="card px-5 py-4 text-[15px] text-muted">{empty}</p>
      )}
    </section>
  );
}

/** Número héroe: responde "¿cómo venimos?" de un vistazo. */
function SoldHero({ db }: { db: DB }) {
  const s = eventSummary(db);
  const segs = capacitySegments(db);
  return (
    <a href="/panel/ventas" className="card block p-5 transition-colors hover:border-line-strong sm:p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[15px] text-muted">Entradas vendidas</p>
          <p className="num mt-1 leading-none font-bold [font-stretch:112%]"><span className="text-[52px]">{s.people}</span><span className="text-2xl text-muted"> / {s.capacity}</span></p>
        </div>
        <p className="num pb-1 text-lg font-semibold text-chrome">{pct(s.people, s.capacity)}%</p>
      </div>
      <div className="mt-4 md:hidden"><Progress value={s.people} max={s.capacity} tone="chrome" thick /></div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted md:hidden">
        {segs.filter((x) => x.count).map((x) => <li key={x.label}><span className="num font-semibold text-ink">{x.count}</span> {x.label.toLowerCase()}</li>)}
      </ul>
      <div className="mt-5 hidden md:block"><CapacityGrid total={db.event.capacity} segments={segs} /></div>
    </a>
  );
}

function OwnerOverview() {
  const db = useDB();
  const { user } = useSession();
  // Los reportes se recalculan solo cuando cambian los datos, no en cada dibujo.
  const { s, cash, rows, days } = useMemo(() => ({ s: eventSummary(db), cash: cashSummary(db), rows: promoterRows(db).slice(0, 5), days: salesByDay(db).slice(-14) }), [db]);
  const ready = useReadiness();
  // Antes de abrir la venta, las cifras están todas en cero: mostrar ceros no informa nada
  // (NN/g, estados vacíos). Se muestra qué falta para abrirla.
  if (db.event.status === 'borrador' && db.orders.length === 0)
    return (
      <>
        <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta · la venta todavía no abrió`} />
        <div className="flex max-w-3xl flex-col gap-4">
          <SaleControl />
          <ReadinessSummary r={ready} link />
          <p className="text-[15px] text-muted">Las ventas, la caja y el aforo aparecen acá apenas se venda la primera entrada.</p>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta`} />
      <div className="flex flex-col gap-8">
        <SaleControl />
        <PendingTransfers />
        <SoldHero db={db} />
        <TodoList todos={ownerTodos(db)} />
        <VibeStats />

        <section aria-label="Plata">
          <StatGrid>
            <Stat label="Recaudado" value={money(s.gross)} sub={`${money(s.online)} online`} href="/panel/ventas" />
            <Stat label="Dinero que queda después de gastos" value={money(s.net)} sub="Después de MP y comisiones" />
            <Stat label="Transferencias por confirmar" value={db.orders.filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia').length} href="/panel/ventas" />
            <Stat label="Crédito disponible para consumos" value={money(s.barCreditSold)} sub={`${money(s.barCreditUsed)} usado`} href="/panel/barra" />
          </StatGrid>
          <details className="group mt-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] text-muted hover:text-ink">
              <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />Ver cómo se calcula el dinero disponible
            </summary>
            <div className="card mt-2 px-5 py-2">
              <ListRow><span>Online</span><span className="num">{money(s.online)}</span></ListRow>
              <ListRow><span>Efectivo de públicas</span><span className="num">{money(s.cash)}</span></ListRow>
              <ListRow><span className="text-muted">Mercado Pago ({db.settings.mpFeePct}%)</span><span className="num text-muted">−{money(s.mpFees)}</span></ListRow>
              <ListRow><span className="text-muted">Comisiones de públicas</span><span className="num text-muted">−{money(s.rrppCommissions)}</span></ListRow>
              <ListRow><span className="text-muted">Comisiones de organizadores</span><span className="num text-muted">−{money(s.organizerCommissions)}</span></ListRow>
              <ListRow><b>Dinero que queda después de gastos</b><b className="num">{money(s.net)}</b></ListRow>
            </div>
          </details>
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card as="section">
            <CardTitle right={<a href="/panel/ventas">Ver ventas</a>}>Últimos 14 días</CardTitle>
            <SalesChart data={days} />
          </Card>
          <Card as="section">
            <CardTitle right={<a href="/panel/entradas">Editar</a>}>Tandas</CardTitle>
            {batchProgress(db).map(({ type, batches }) => {
              const a = activeBatch(db, type.id);
              const sold = batches.reduce((x, b) => x + b.sold, 0), quota = batches.reduce((x, b) => x + b.quota, 0);
              return (
                <div key={type.id} className="border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{type.name}</span>
                    <span className="num text-sm text-muted">{sold}/{quota}</span>
                  </div>
                  <div className="mt-2"><Progress value={sold} max={quota} /></div>
                  <p className="mt-1.5 text-[13px] text-muted">{a ? `${a.name} · ${money(a.price)} · quedan ${available(a)}` : 'Agotado'}</p>
                </div>
              );
            })}
          </Card>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card as="section">
            <CardTitle right={<a href="/panel/publicas">Ver todas</a>}>Públicas que más venden</CardTitle>
            {rows.map((r, i) => (
              <ListRow key={r.userId}>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 text-sm font-semibold">{i + 1}</span>
                  <span className="min-w-0 truncate">{r.name}</span>
                </span>
                <span className="text-right">
                  <span className="num block font-semibold">{r.people}</span>
                  {r.owed > 0 && <span className="num block text-[13px] text-warn">debe {money(r.owed)}</span>}
                </span>
              </ListRow>
            ))}
          </Card>
          <Card as="section">
            <CardTitle right={<a href="/panel/auditoria">Ver todo</a>}>Últimos movimientos</CardTitle>
            {db.audit.slice(0, 4).map((a) => (
              <div key={a.id} className="border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
                <p className="text-[15px]">{a.detail}</p>
                <p className="mt-0.5 text-[13px] text-muted">{a.actorName} · <span className="num">{dateTime(a.at)}</span></p>
              </div>
            ))}
          </Card>
        </div>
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
    .map((r) => ({ icon: 'wallet' as IconName, title: <>{r.name} te debe <span className="num">{money(r.owed)}</span></>, detail: 'Tocá para registrar lo que te rinda', href: '/panel/equipo' }));
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`${team.length} públicas en tu equipo · faltan ${daysLeft(db)} días`} />
      <TodoList todos={todos} empty="Tu equipo está al día con el efectivo." />
      <div className="mt-8" />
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
  const { user } = useSession();
  const { board, error, reload } = useBoard();
  const rows = board?.rows ?? [];
  const pos = rows.findIndex((r) => r.me);
  const me = rows[pos];
  const ahead = pos > 0 ? rows[pos - 1] : undefined;
  const desc = !me ? 'Compartí tu link: cada venta queda a tu nombre.'
    : pos === 0 ? 'Vas primero en el ranking.'
    : `Vas ${pos + 1}º: te faltan ${ahead!.entries - me.entries + 1} para pasar a ${ahead!.name.split(' ')[0]}.`;
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={desc} />
      <ShareCard />
      {me && (
        <div className="mt-6">
          <StatGrid>
            <Stat label="Entradas vendidas" value={me.entries} sub={me.nextGoal ? `Te faltan ${me.nextGoal - me.entries} para el próximo objetivo` : 'Llegaste a todos los objetivos'} href="/panel/ventas" />
            <Stat label="Mesas y vouchers" value={me.vipUnits} sub={me.vipCommission ? `${money(me.vipCommission)} de comisión` : 'Ganás un % de cada uno'} />
            <Stat label="Llevás ganado" value={money(me.earned ?? 0)} sub={`Objetivos ${money(me.goalReward ?? 0)} + mesas/vouchers ${money(me.vipCommission ?? 0)}`} tone="ok" />
            <Stat label="Te deben" value={money(me.owed ?? 0)} sub={me.paid ? `Ya te pagaron ${money(me.paid)}` : 'Se liquida con los dueños'} />
          </StatGrid>
        </div>
      )}
      <div className="mt-6"><RankingCard board={board} error={error} reload={reload} showMoney /></div>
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
    <div className="flex flex-col gap-4">
      {share && <ShareCard />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card as="section">
          <CardTitle>Tu efectivo</CardTitle>
          <p className="num text-2xl font-semibold">{money(cash.owed)} <span className="text-sm font-normal text-faint">de {money(promoter.cashLimit)}</span></p>
          <div className="my-2.5"><Progress value={cash.owed} max={promoter.cashLimit} tone={cash.owed > promoter.cashLimit * 0.85 ? 'bad' : cash.owed > promoter.cashLimit * 0.6 ? 'warn' : 'vio'} /></div>
          <p className="text-sm text-muted">Es lo que vendiste en efectivo y todavía no rendiste. Al llegar al tope, rendí para seguir vendiendo.</p>
        </Card>
        <Card as="section">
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
        </Card>
      </div>
      <Card as="section">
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
      </Card>
    </div>
  );
}
