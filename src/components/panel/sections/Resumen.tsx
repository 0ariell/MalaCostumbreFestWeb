import { useEffect, useMemo, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { useDB, useSession } from '@/lib/data';
import { eventSummary, salesByDay, teamRows, batchProgress } from '@/lib/domain/reports';
import { activeBatch, available } from '@/lib/domain/batches';
import { dateTime, money, pct } from '@/lib/domain/money';
import type { DB } from '@/lib/domain/types';
import { SalesChart } from '@/components/ui/BarChart';
import { ActionCard, ActionList, SectionLabel, Card, ListRow, Progress, Stat, StatGrid } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { describeAudit } from '@/lib/domain/auditText';
import { ReadinessSummary, useReadiness } from './Estado';
import { SaleControl, VibeStats } from './VentaControl';
import { PendingTransfers } from './Transferencias';
import { GoalTrack, RankingCard, goalLine, milestonesFor, useBoard, useGoals } from './Ranking';

export default function Resumen() {
  const { can } = useSession();
  if (can('sales.view_all')) return <OwnerOverview />;
  if (can('sales.view_team')) return <OrganizerOverview />;
  return <PromoterOverview />;
}

const daysLeft = (db: DB) => Math.max(0, Math.ceil((new Date(db.event.date).getTime() - Date.now()) / 864e5));

interface Todo { title: ReactNode; detail?: ReactNode; href: string; icon: IconName; tone?: 'warn' | 'vio' }

/** "Para hacer": lo que el owner tiene que resolver hoy. Cada uno es un botón que lleva a hacerlo. */
function ownerTodos(db: DB): Todo[] {
  const todos: Todo[] = [];
  // Plan 14: no hay efectivo de entradas; lo pendiente son las transferencias por confirmar.
  const transfers = db.orders.filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia');
  if (transfers.length) todos.push({ icon: 'wallet', tone: 'warn', title: `${transfers.length} ${transfers.length === 1 ? 'transferencia' : 'transferencias'} por confirmar`, detail: 'Revisá el banco y confirmá en Ventas', href: '/panel/ventas' });
  for (const t of db.ticketTypes) {
    if (t.active === false) continue; // apagadas o eliminadas: no se venden, no hay nada que avisar
    const b = activeBatch(db, t.id);
    if (b && available(b) <= 10) todos.push({ icon: 'receipt', title: `${t.name}: quedan ${available(b)}`, detail: `Se termina ${b.name}. Revisá precio y cupo`, href: '/panel/entradas' });
  }
  return todos;
}

function TodoList({ todos, empty = 'Todo al día. No hay nada pendiente.' }: { todos: Todo[]; empty?: string }) {
  return (
    <section aria-labelledby="todo">
      <h2 id="todo" className="mb-2.5 text-[13px] font-semibold tracking-wide text-muted uppercase">Para resolver</h2>
      {todos.length ? (
        <ActionList>
          {todos.map((t, i) => <ActionCard key={i} href={t.href} icon={t.icon} tone={t.tone} title={t.title} detail={t.detail} />)}
        </ActionList>
      ) : (
        <p className="rounded-[var(--radius-box)] border border-dashed border-line-strong px-5 py-4 text-[15px] text-muted">{empty}</p>
      )}
    </section>
  );
}

/** Vendidas sobre el aforo, con cuántas ya entraron. */
function SoldStat({ db }: { db: DB }) {
  const s = eventSummary(db);
  const live = db.tickets.filter((t) => t.status !== 'anulada');
  const inside = live.filter((t) => t.status === 'usada').length;
  return (
    <Stat label="Entradas vendidas" href="/panel/ventas" value={<>{s.people}<span className="text-base font-semibold text-muted"> / {s.capacity} · {pct(s.people, s.capacity)}%</span></>}
      sub={live.length ? `${inside} adentro · ${live.length - inside} por entrar` : 'Todavía nadie'}>
      <Progress value={s.people} max={s.capacity} tone="chrome" label={`${s.people} de ${s.capacity} vendidas`} />
    </Stat>
  );
}

function OwnerOverview() {
  const db = useDB();
  const { user } = useSession();
  // Los reportes se recalculan solo cuando cambian los datos, no en cada dibujo.
  const { s, days } = useMemo(() => ({ s: eventSummary(db), days: salesByDay(db).slice(-14) }), [db]);
  const { board } = useBoard();
  // Lo que ganan las públicas (objetivos + % de mesas y vouchers) lo calcula la base, igual que el ranking.
  const promoters = board ? board.rows.reduce((a, r) => a + (r.earned ?? 0), 0) : null;
  const net = promoters === null ? null : s.gross - s.mpFees - promoters;
  const top = board?.rows.slice(0, 5) ?? [];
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
          <p className="text-[15px] text-muted">Las ventas y el aforo aparecen acá apenas se venda la primera entrada.</p>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta`} />
      <div className="flex flex-col gap-8">
        <SaleControl />
        <PendingTransfers />

        <section aria-label="Números">
          <StatGrid>
            <SoldStat db={db} />
            <Stat label="Recaudado" value={money(s.gross)} sub={`${money(s.mp)} Mercado Pago · ${money(s.transfer)} transferencia`} href="/panel/ventas" />
            <Stat label="Queda después de gastos" value={net === null ? '…' : money(net)} sub="Sin MP ni lo que ganan las públicas" />
            <Stat label="Saldo de barra vendido" value={money(s.barCreditSold)} sub={`${money(s.barCreditUsed)} ya consumido`} href="/panel/barra" />
          </StatGrid>
          <details className="group mt-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-muted hover:text-ink">
              <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />Cómo se calcula lo que queda
            </summary>
            <div className="mt-1 rounded-[var(--radius-box)] border border-line bg-surface px-5 py-1">
              <ListRow><span>Mercado Pago</span><span className="num">{money(s.mp)}</span></ListRow>
              <ListRow><span>Transferencias</span><span className="num">{money(s.transfer)}</span></ListRow>
              <ListRow><span className="text-muted">Comisión de Mercado Pago ({db.settings.mpFeePct}%)</span><span className="num text-muted">{s.mpFees ? `−${money(s.mpFees)}` : money(0)}</span></ListRow>
              <ListRow><span className="text-muted">Lo que ganan las públicas (objetivos y mesas)</span><span className="num text-muted">{promoters === null ? '…' : `−${money(promoters)}`}</span></ListRow>
              <ListRow><b>Queda después de gastos</b><b className="num">{net === null ? '…' : money(net)}</b></ListRow>
            </div>
          </details>
        </section>

        <TodoList todos={ownerTodos(db)} />

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <section aria-labelledby="tandas">
            <SectionLabel id="tandas" right={<a href="/panel/entradas">Editar</a>}>Tandas</SectionLabel>
            <div className="rounded-[var(--radius-box)] border border-line bg-surface px-5">
              {batchProgress(db).map(({ type, batches }) => {
                const a = activeBatch(db, type.id);
                const sold = batches.reduce((x, b) => x + b.sold, 0), quota = batches.reduce((x, b) => x + b.quota, 0);
                return (
                  <div key={type.id} className="border-b border-line py-3.5 last:border-b-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-medium">{type.name}</span>
                      <span className="num shrink-0 text-sm text-muted">{sold} / {quota}</span>
                    </div>
                    <div className="mt-2"><Progress value={sold} max={quota} /></div>
                    <p className="mt-1.5 text-[13px] text-muted">{a ? `${a.name} · ${money(a.price)} · quedan ${available(a)}` : 'Agotado'}</p>
                  </div>
                );
              })}
            </div>
          </section>
          <section aria-labelledby="dias">
            <SectionLabel id="dias" right={<a href="/panel/ventas">Ver ventas</a>}>Últimos 14 días</SectionLabel>
            <div className="rounded-[var(--radius-box)] border border-line bg-surface p-5"><SalesChart data={days} /></div>
          </section>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
          <section aria-labelledby="top">
            <SectionLabel id="top" right={<a href="/panel/publicas">Ver todas</a>}>Públicas que más venden</SectionLabel>
            <div className="rounded-[var(--radius-box)] border border-line bg-surface px-5">
              {top.length ? top.map((r, i) => (
                <ListRow key={r.promoterId}>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="num w-5 shrink-0 text-sm text-faint">{i + 1}</span>
                    <span className="min-w-0 truncate">{r.name}</span>
                  </span>
                  <span className="num font-semibold">{r.entries}</span>
                </ListRow>
              )) : <p className="py-4 text-[15px] text-muted">Todavía ninguna pública vendió.</p>}
            </div>
          </section>
          <section aria-labelledby="mov">
            <SectionLabel id="mov" right={<a href="/panel/auditoria">Ver todo</a>}>Últimos movimientos</SectionLabel>
            <div className="rounded-[var(--radius-box)] border border-line bg-surface px-5">
              {db.audit.length ? db.audit.slice(0, 4).map((a) => (
                <div key={a.id} className="border-b border-line py-3 last:border-b-0">
                  <p className="text-[15px] [overflow-wrap:anywhere]">{describeAudit(a, db)}</p>
                  <p className="mt-0.5 text-[13px] text-muted">{a.actorName} · <span className="num">{dateTime(a.at)}</span></p>
                </div>
              )) : <p className="py-4 text-[15px] text-muted">Sin cambios todavía.</p>}
            </div>
          </section>
          <VibeStats />
        </div>
      </div>
    </>
  );
}

function OrganizerOverview() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  const sold = team.reduce((a, r) => a + r.people, 0), inside = team.reduce((a, r) => a + r.checkedIn, 0);
  return (
    <PromoterOverview team={
      <section aria-labelledby="equipo" className="mt-6">
        <SectionLabel id="equipo" right={<a href="/panel/equipo">Ver equipo</a>}>Tu equipo</SectionLabel>
        <StatGrid>
          <Stat label="Vendidas por el equipo" value={sold} sub={`${team.length} ${team.length === 1 ? 'pública' : 'públicas'}`} href="/panel/equipo" />
          <Stat label="Ya ingresaron" value={inside} />
        </StatGrid>
      </section>
    } />
  );
}

function PromoterOverview({ team }: { team?: ReactNode }) {
  const { user } = useSession();
  const { board, error, reload } = useBoard();
  const { goals } = useGoals();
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
      {team}
      {me && (() => {
        const ms = milestonesFor(goals, me);
        return ms.length > 0 && (
          <section aria-labelledby="recorrido" className="mt-8">
            <SectionLabel id="recorrido">Tus objetivos</SectionLabel>
            <div className="rounded-[var(--radius-box)] border border-line bg-surface px-4 pt-4 pb-3 sm:px-5">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="num text-[28px] leading-none font-extrabold [font-stretch:110%]">{me.entries}<span className="ml-1.5 text-[15px] font-semibold text-muted">{me.entries === 1 ? 'entrada' : 'entradas'}</span></span>
                <span className={`text-[15px] ${ms.find((m) => m.count > me.entries && m.count - me.entries <= 2) ? 'font-semibold text-warn-ink' : 'text-muted'}`}>{goalLine(me.entries, ms, 'vos')}</span>
              </p>
              <div className="mt-4"><GoalTrack entries={me.entries} milestones={ms} labels name="Vos" /></div>
            </div>
          </section>
        );
      })()}
      {me && (
        <div className="mt-6">
          <StatGrid>
            <Stat label="Entradas vendidas" value={me.entries} sub={`${me.checkedIn} ya ingresaron`} href="/panel/ventas" />
            <Stat label="Mesas y vouchers" value={me.vipUnits} sub={me.vipCommission ? `${money(me.vipCommission)} de comisión` : 'Ganás un % de cada uno'} />
            <Stat label="Llevás ganado" value={money(me.earned ?? 0)} sub={`Objetivos ${money(me.goalReward ?? 0)} + mesas/vouchers ${money(me.vipCommission ?? 0)}`} tone="ok" />
            <Stat label="Te deben" value={money(me.owed ?? 0)} sub={me.paid ? `Ya te pagaron ${money(me.paid)}` : 'Se liquida con los dueños'} />
          </StatGrid>
        </div>
      )}
      <div className="mt-6"><RankingCard board={board} error={error} reload={reload} showMoney="own" /></div>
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
      {/* Una sola acción principal: compartir el link. Armar una compra puntual y verla como cliente quedan en segundo plano. */}
      <div className="flex flex-col gap-2 sm:w-60">
        <Button variant="primary" onClick={share}><Icon name="share" size={18} />{canShare ? 'Compartir mi link' : 'Copiar mi link'}</Button>
        <div className="grid grid-cols-2 gap-2">
          <LinkButton href="/panel/links">Armar compra</LinkButton>
          {canShare ? <Button onClick={copy}><Icon name="copy" size={18} />Copiar</Button> : <LinkButton href={`/r/${promoter.slug}`} target="_blank">Ver la web</LinkButton>}
        </div>
      </div>
    </Card>
  );
}
