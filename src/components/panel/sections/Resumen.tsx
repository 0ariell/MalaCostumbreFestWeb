import { activeEventId } from '@/config/supabase';
import { useEffect, useState, type ReactNode } from 'react';
import { CountUp } from '@/components/ui/CountUp';
import { Star } from '@/components/ui/Star';
import QRCode from 'qrcode';
import { api, useDB, useSession } from '@/lib/data';
import { eventSummary, teamRows } from '@/lib/domain/reports';
import { activeBatch, available } from '@/lib/domain/batches';
import { money, pct } from '@/lib/domain/money';
import type { DB } from '@/lib/domain/types';
import { ActionCard, ActionList, SectionLabel, Card, Progress, Stat, StatGrid } from '@/components/ui/primitives';
import { Button, LinkButton } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { toast } from '@/components/ui/toast';
import { EVENT_CONTENT } from '@/config/event';
import { PageHeader } from './shared';
import { SaleControl, VibeStats } from './VentaControl';
import { ReadinessSummary, useReadiness } from './Estado';
import { featuresOf } from '@/lib/domain/eventFeatures';
import { PendingTransfers } from './Transferencias';
import { RankingCard, useBoard } from './Ranking';
import { GoalRewards } from './GoalRewards';
import { useOutsideSales } from '../useOutsideSales';
import { useQuery } from '@/lib/data/query';
import { ownerDashboard } from '@/lib/data/supabase/dashboard';
import { ErrorState } from '@/components/ui/DataState';

export default function Resumen() {
  const { can } = useSession();
  if (can('sales.view_all')) return <OwnerOverview />;
  if (can('sales.view_team')) return <OrganizerOverview />;
  if (can('sales.view_own')) return <PromoterOverview />;
  return <StaffOverview />;
}

function StaffOverview() {
  const { user, can } = useSession();
  const f = useDB((db) => featuresOf(db.settings), []);
  return <>
    <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} />
    <div className="flex flex-wrap gap-3">
      {f.door && can('door.scan') && <LinkButton href="/staff/puerta" variant="primary">Control de ingreso</LinkButton>}
      {f.bar && can('bar.charge') && <LinkButton href="/staff/barra" variant="primary">Cobrar en barra</LinkButton>}
      <LinkButton href="/mi-cuenta">Mis entradas</LinkButton>
    </div>
  </>;
}

const daysLeft = (db: DB) => Math.max(0, Math.ceil((new Date(db.event.date).getTime() - Date.now()) / 864e5));

interface Todo { key?: string; title: ReactNode; detail?: ReactNode; href: string; icon: IconName; tone?: 'warn' | 'vio' }

/** "Para hacer": lo que el owner tiene que resolver hoy. Cada uno es un botón que lleva a hacerlo. */
function ownerTodos(db: DB): Todo[] {
  const todos: Todo[] = [];
  // Plan 14: no hay efectivo de entradas; lo pendiente son las transferencias por confirmar.
  const transfers = db.orders.filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia');
  if (transfers.length) todos.push({ icon: 'wallet', tone: 'warn', title: `${transfers.length} ${transfers.length === 1 ? 'transferencia' : 'transferencias'} por confirmar`, detail: 'Revisá el banco y confirmá en Ventas', href: '/panel/ventas' });
  // Cobradas sin QR: el cliente pagó y no tiene con qué entrar.
  const withTickets = new Set(db.tickets.map((t) => t.orderId));
  const noTicket = db.orders.filter((o) => o.status === 'pagada' && !withTickets.has(o.id));
  if (noTicket.length) todos.push({ key: 'pagadas_sin_qr', icon: 'alert', tone: 'warn', title: `${noTicket.length} ${noTicket.length === 1 ? 'compra pagada' : 'compras pagadas'} sin entrada`, detail: 'Abrí la compra en Compradores y reenviá o emití el QR', href: '/panel/compradores' });
  // Avisa cuando una tanda se está por terminar. Las mesas no: cada una es única (cupo 1), así que "queda 1" es lo normal.
  for (const t of db.ticketTypes) {
    if (t.kind === 'mesa' || t.archivedAt || t.active === false || t.sellable === false || t.soldOutside) continue;
    const b = activeBatch(db, t.id);
    if (!b || b.quota <= 1) continue;
    const left = available(b);
    if (left <= Math.min(10, Math.max(1, Math.ceil(b.quota * 0.15)))) todos.push({ icon: 'ticket', title: `${t.name}: quedan ${left}`, detail: `Se termina ${b.name}. Revisá precio y cupo`, href: '/panel/entradas' });
  }
  return todos;
}

/**
 * Junta las alarmas de la base con lo que el panel calcula solo, sin repetir lo mismo dos veces:
 * si la base ya avisa de mails o de compras pagadas sin QR, se deja su versión (es la que llega al celular).
 */
function mergeTodos(health: Todo[], mailTodos: Todo[], local: Todo[]): Todo[] {
  const has = (prefix: string) => health.some((t) => t.key?.startsWith(prefix));
  return [
    ...health,
    ...(has('mails:') ? [] : mailTodos),
    ...(has('pagadas_sin_qr:') ? local.filter((t) => t.key !== 'pagadas_sin_qr') : local),
  ];
}

/** Mails que no salieron: se consulta al proveedor una vez al abrir el resumen. */
function useMailTodos(): Todo[] {
  const [failed, setFailed] = useState(0);
  const [unknown, setUnknown] = useState(false);
  useEffect(() => { let on = true; void api.mailStatus().then((r) => { if (!on) return; if (r.ok) { setFailed(r.value.failed); setUnknown(false); } else setUnknown(true); }); return () => { on = false; }; }, []);
  // Si no se pudo consultar, no se muestra "todo al día": puede haber mails sin salir.
  if (unknown) return [{ icon: 'mail', tone: 'warn', title: 'No pudimos revisar los mails', detail: 'Mirá en Puesta en marcha si están saliendo', href: '/panel/estado' }];
  return failed ? [{ icon: 'mail', tone: 'warn', title: `${failed} ${failed === 1 ? 'mail no salió' : 'mails no salieron'}`, detail: 'Revisá el motivo en Puesta en marcha y reenvialos', href: '/panel/estado' }] : [];
}

/**
 * Alarmas de la base (owner_health): las mismas que llegan al celular. Se consultan al abrir y cada 2 minutos
 * mientras la pantalla está a la vista. Si la consulta falla no se muestra nada: los avisos al celular siguen.
 */
function useHealthTodos(): Todo[] {
  const [rows, setRows] = useState<{ key: string; titulo: string; detalle: string; url: string }[]>([]);
  useEffect(() => {
    let on = true;
    const load = () => { if (document.visibilityState !== 'visible') return; void api.ownerHealth().then((r) => { if (on && r.ok && Array.isArray(r.value) && r.value.length) setRows((prev) => (JSON.stringify(prev) === JSON.stringify(r.value) ? prev : r.value)); else if (on && r.ok) setRows((prev) => (prev.length ? [] : prev)); }); };
    load();
    const id = setInterval(load, 120_000);
    document.addEventListener('visibilitychange', load);
    return () => { on = false; clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, []);
  return rows.map((p) => ({ key: p.key, icon: 'alert' as IconName, tone: 'warn' as const, title: p.titulo.replace(/^\W+\s*/u, ''), detail: p.detalle, href: p.url || '/panel' }));
}

function TodoList({ todos, empty = 'Todo al día. No hay nada pendiente.' }: { todos: Todo[]; empty?: string }) {
  return (
    <section aria-labelledby="todo" className="overview-todos">
      <SectionLabel id="todo" right={todos.length ? <span className="overview-count">{todos.length} pendientes</span> : undefined}>Para resolver</SectionLabel>
      {todos.length ? (
        <ActionList>
          {todos.map((t, i) => <ActionCard key={i} href={t.href} icon={t.icon} tone={t.tone} title={t.title} detail={t.detail} />)}
        </ActionList>
      ) : (
        <div className="overview-clear"><Icon name="check" size={22} /><p>{empty}</p></div>
      )}
    </section>
  );
}

function OwnerOverview() {
  const mailTodos = useMailTodos();
  const healthTodos = useHealthTodos();
  const db = useDB();
  const { user, can } = useSession();
  // Los reportes se recalculan solo cuando cambian los datos, no en cada dibujo.
  // Los números los calcula la base (F5.3). Si falla, se calculan acá como antes, con lo que ya está cargado.
  const dash = useQuery('inicio', (signal) => ownerDashboard(signal), { tables: ['orders', 'tickets', 'outside_sales', 'wallets', 'checkins'], fallbackMs: 30_000 });
  const fallback = !dash.data && !!dash.error;
  const outside = useOutsideSales(fallback);
  const local = eventSummary(db, outside.rows);
  const s = dash.data ?? local;
  const f = featuresOf(db.settings);
  const liveCount = dash.data ? dash.data.people : db.tickets.filter((t) => t.status !== 'anulada').length;
  const inside = dash.data ? dash.data.inside : db.tickets.filter((t) => t.status === 'usada').length;
  const ready = !!dash.data || (fallback && outside.ready && !outside.error);
  // Lo que ganan las públicas (objetivos + % de mesas y vouchers) lo calcula la base, igual que el ranking.
  // Antes de abrir la venta, las cifras están todas en cero: mostrar ceros no informa nada
  // (NN/g, estados vacíos). Se muestra qué falta para abrirla.
  if (db.event.status === 'borrador' && db.orders.length === 0)
    return (
      <>
        <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta · la venta todavía no abrió`} />
        <div className="flex max-w-3xl flex-col gap-4">
          <SaleControl />
          <DraftReadiness />
          <p className="text-[16px] text-muted">Las ventas y el aforo aparecen acá apenas se venda la primera entrada.</p>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description="Toda la noche, en un solo lugar.">
        <div className="overview-countdown"><Icon name="calendar" size={18} /><span><strong>{daysLeft(db)} días</strong><small>para la fiesta</small></span></div>
      </PageHeader>
      <div className="overview-flow">
        <SaleControl />
        {db.event.status === 'borrador' && <DraftReadiness />}
        <PendingTransfers compact />
        {fallback && outside.error && <ErrorState title="No pudimos sumar los cobros por fuera." message={outside.error} retry={() => void outside.reload()} />}

        <section aria-label="Números" className={`overview-metrics${f.bar ? '' : ' no-bar'}`}>
          <a className="overview-revenue" href="/panel/ventas">
            <Star size={180} className="overview-revenue-star" />
            <div className="overview-metric-label"><span>Recaudado</span><Icon name="chevron" size={20} /></div>
            <p className="overview-amount num">{ready ? <CountUp id="recaudado" value={s.gross} format={(n) => money(Math.round(n))} /> : <span aria-label="Comprobando el total">…</span>}</p>
            <p className="overview-metric-note">{s.outsideGross ? `Incluye ${money(s.outsideGross)} de ventas por fuera` : 'De las compras pagadas'}</p>
            {ready && <div className="overview-payment-methods"><span>Mercado Pago<strong>{money(s.mp)}</strong></span><span>Transferencia<strong>{money(s.transfer)}</strong></span>{s.cash > 0 && <span>Efectivo<strong>{money(s.cash)}</strong></span>}{s.other > 0 && <span>Otro<strong>{money(s.other)}</strong></span>}</div>}
          </a>
          <a href="/panel/ventas" className="overview-capacity">
            <div className="overview-metric-label"><span>Entradas vendidas</span><Icon name="ticket" size={20} /></div>
            <p className="overview-amount num">{ready ? <><CountUp id="aforo" value={s.people} /><span> / {s.capacity}</span></> : <span aria-label="Comprobando las entradas">…</span>}</p>
            <div className="overview-occupancy"><span>Aforo vendido</span><strong>{pct(s.people, s.capacity)}%</strong></div>
            <Progress value={s.people} max={s.capacity} tone="chrome" label={`${s.people} de ${s.capacity} vendidas`} thick />
            <p className="overview-metric-note">{inside} adentro · {liveCount - inside} por entrar</p>
          </a>
          {f.bar && <a href="/panel/barra" className="overview-bar">
            <div className="overview-metric-label"><span>Saldo de barra vendido</span><Icon name="glass" size={20} /></div>
            <p className="overview-amount num">{ready ? <CountUp id="saldo-barra" value={s.barCreditSold} format={(n) => money(Math.round(n))} /> : <span aria-label="Comprobando el saldo">…</span>}</p>
            <p className="overview-metric-note">{money(s.barCreditUsed)} ya consumido</p>
            <span className="overview-card-link">Ver carta y ventas <Icon name="chevron" size={16} /></span>
          </a>}
        </section>

        <div className="overview-workgrid">
          <TodoList todos={mergeTodos(healthTodos, mailTodos, ownerTodos(db))} />
          <div className="overview-side">
            <section aria-labelledby="quick-actions"><SectionLabel id="quick-actions">A mano</SectionLabel><div className="overview-shortcuts">
              {can('config.edit') && <><a href="/panel/entradas"><Icon name="ticket" size={20} /><span>Precios y entradas<small>Tandas, cupos y disponibilidad</small></span><Icon name="chevron" size={16} /></a>{(f.door || f.bar) && <a href="/panel/escaneos"><Icon name="scan" size={20} /><span>Escaneos de QR<small>{f.door && f.bar ? 'El movimiento de puerta y barra' : f.door ? 'El movimiento de la puerta' : 'El movimiento de la barra'}</small></span><Icon name="chevron" size={16} /></a>}</>}
              {can('users.manage') && <a href="/panel/usuarios"><Icon name="users" size={20} /><span>Accesos del equipo<small>Cada persona, con su permiso</small></span><Icon name="chevron" size={16} /></a>}
            </div></section>
            <VibeStats />
          </div>
        </div>
      </div>
    </>
  );
}

function OrganizerOverview() {
  const db = useDB();
  const { user } = useSession();
  const team = teamRows(db, user!.id);
  // Las ventas salen del ranking del servidor: el organizador no puede leer las entradas de su equipo.
  const { board } = useBoard();
  const mine = new Set(team.map((r) => r.userId));
  const rows = (board?.rows ?? []).filter((b) => mine.has(b.promoterId));
  const sold = rows.reduce((a, r) => a + r.entries + r.vipUnits, 0), inside = rows.reduce((a, r) => a + r.checkedIn, 0);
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

export function PromoterOverview({ team, personal = false }: { team?: ReactNode; personal?: boolean }) {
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
      <PageHeader title={personal ? 'Mi actividad como pública' : `Hola, ${user!.name.split(' ')[0]}`} description={desc} />
      <ShareCard />
      <GoalRewards board={board} />
      {team}
      {me && (
        <div className="mt-6">
          <StatGrid>
            <Stat label="Entradas vendidas" value={me.entries} sub={me.nextGoal ? `Te faltan ${me.nextGoal - (board?.basis === 'ingresadas' ? me.checkedIn : me.entries)} para el próximo objetivo` : 'Llegaste a todos los objetivos'} href="/panel/mis-ventas" />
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
  const url = promoter ? `${location.origin}/?fecha=${activeEventId}&r=${encodeURIComponent(promoter.slug)}` : '';
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  useEffect(() => {
    let active = true;
    if (!promoter || !promoter.canSell) { setQr(''); return; }
    if (url) {
      QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#120a1f', light: '#ffffff' } }).then((svg) => { if (active) setQr(svg); });
    }
    return () => { active = false; };
  }, [promoter?.userId, promoter?.canSell, promoter?.slug]);

  async function share() {
    try {
      if (!promoter || !promoter.canSell) return;
      if (canShare) await navigator.share({ title: `${db.event.name} · ${EVENT_CONTENT.dateLabel}`, text: `Sacá tu entrada para ${db.event.name} · ${EVENT_CONTENT.dateLabel} en ${db.event.venue}`, url });
      else { await navigator.clipboard.writeText(url); toast('Link copiado'); }
    } catch { /* el usuario canceló */ }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); toast('Link copiado'); } catch { toast(url); }
  }

  if (!promoter) return null;

  if (!promoter.canSell) {
    return (
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-bad-ink">Tus ventas están deshabilitadas</p>
          <p className="mt-0.5 text-sm text-muted">Por ahora no tenés permiso para generar o compartir links de venta. Cuando los dueños habiliten tus ventas, vas a poder volver a utilizarlos.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="size-24 shrink-0 self-center rounded-[var(--radius-ctl)] bg-white p-1.5 sm:self-auto [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR de tu link" role="img" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Tu link para vender</p>
        <p className="code mt-0.5 truncate text-muted">{url.replace(/^https?:\/\//, '')}</p>
        <p className="mt-1 text-sm text-muted">Código para el pago: <b className="code text-ink">{promoter.code}</b></p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-col">
        <LinkButton href="/panel/links" variant="primary">Armar compra por link</LinkButton>
        <Button variant="primary" onClick={share}><Icon name="share" size={18} />{canShare ? 'Compartir' : 'Copiar link'}</Button>
        {canShare ? <Button onClick={copy}><Icon name="copy" size={18} />Copiar</Button> : <LinkButton href={`/?fecha=${activeEventId}&r=${encodeURIComponent(promoter.slug)}`} target="_blank">Ver como cliente</LinkButton>}
      </div>
    </Card>
  );
}

/** Fecha en preparación: la puesta en marcha, con el próximo paso y la lista completa a un toque. */
function DraftReadiness() {
  const r = useReadiness();
  return <ReadinessSummary r={r} link />;
}
