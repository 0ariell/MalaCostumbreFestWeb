import { useEffect, useState, type ReactNode } from 'react';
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
import { PendingTransfers } from './Transferencias';
import { RankingCard, useBoard } from './Ranking';
import { GoalRewards } from './GoalRewards';

export default function Resumen() {
  const { can } = useSession();
  if (can('sales.view_all')) return <OwnerOverview />;
  if (can('sales.view_team')) return <OrganizerOverview />;
  if (can('sales.view_own')) return <PromoterOverview />;
  return <StaffOverview />;
}

function StaffOverview() {
  const { user, can } = useSession();
  return <>
    <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} />
    <div className="flex flex-wrap gap-3">
      {can('door.scan') && <LinkButton href="/staff/puerta" variant="primary">Control de ingreso</LinkButton>}
      {can('bar.charge') && <LinkButton href="/staff/barra" variant="primary">Cobrar en barra</LinkButton>}
      <LinkButton href="/mi-cuenta">Mis entradas</LinkButton>
    </div>
  </>;
}

const daysLeft = (db: DB) => Math.max(0, Math.ceil((new Date(db.event.date).getTime() - Date.now()) / 864e5));

interface Todo { title: ReactNode; detail?: ReactNode; href: string; icon: IconName; tone?: 'warn' | 'vio' }

/** "Para hacer": lo que el owner tiene que resolver hoy. Cada uno es un botón que lleva a hacerlo. */
function ownerTodos(db: DB): Todo[] {
  const todos: Todo[] = [];
  // Plan 14: no hay efectivo de entradas; lo pendiente son las transferencias por confirmar.
  const transfers = db.orders.filter((o) => o.status === 'pendiente' && o.payMethod === 'transferencia');
  if (transfers.length) todos.push({ icon: 'wallet', tone: 'warn', title: `${transfers.length} ${transfers.length === 1 ? 'transferencia' : 'transferencias'} por confirmar`, detail: 'Revisá el banco y confirmá en Ventas', href: '/panel/ventas' });
  // Cobradas sin QR: el cliente pagó y no tiene con qué entrar.
  const withTickets = new Set(db.tickets.map((t) => t.orderId));
  const noTicket = db.orders.filter((o) => o.status === 'pagada' && !withTickets.has(o.id));
  if (noTicket.length) todos.push({ icon: 'alert', tone: 'warn', title: `${noTicket.length} ${noTicket.length === 1 ? 'compra pagada' : 'compras pagadas'} sin entrada`, detail: 'Abrí la compra en Compradores y reenviá o emití el QR', href: '/panel/compradores' });
  for (const t of db.ticketTypes) {
    const b = activeBatch(db, t.id);
    if (b && available(b) <= 10) todos.push({ icon: 'ticket', title: `${t.name}: quedan ${available(b)}`, detail: `Se termina ${b.name}. Revisá precio y cupo`, href: '/panel/entradas' });
  }
  return todos;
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

function TodoList({ todos, empty = 'Todo al día. No hay nada pendiente.' }: { todos: Todo[]; empty?: string }) {
  return (
    <section aria-labelledby="todo">
      <h2 id="todo" className="mb-2.5 text-[13px] font-semibold tracking-wide text-muted uppercase">Para resolver</h2>
      {todos.length ? (
        <ActionList>
          {todos.map((t, i) => <ActionCard key={i} href={t.href} icon={t.icon} tone={t.tone} title={t.title} detail={t.detail} />)}
        </ActionList>
      ) : (
        <p className="rounded-[var(--radius-box)] border border-dashed border-line-strong px-5 py-4 text-[16px] text-muted">{empty}</p>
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
  const mailTodos = useMailTodos();
  const db = useDB();
  const { user } = useSession();
  // Los reportes se recalculan solo cuando cambian los datos, no en cada dibujo.
  const s = eventSummary(db);
  // Lo que ganan las públicas (objetivos + % de mesas y vouchers) lo calcula la base, igual que el ranking.
  // Antes de abrir la venta, las cifras están todas en cero: mostrar ceros no informa nada
  // (NN/g, estados vacíos). Se muestra qué falta para abrirla.
  if (db.event.status === 'borrador' && db.orders.length === 0)
    return (
      <>
        <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta · la venta todavía no abrió`} />
        <div className="flex max-w-3xl flex-col gap-4">
          <SaleControl />
          <p className="text-[16px] text-muted">Las ventas y el aforo aparecen acá apenas se venda la primera entrada.</p>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title={`Hola, ${user!.name.split(' ')[0]}`} description={`Faltan ${daysLeft(db)} días para la fiesta`} />
      <div className="flex flex-col gap-8">
        <SaleControl />
        <PendingTransfers compact />

        <section aria-label="Números">
          <StatGrid>
            <SoldStat db={db} />
            <Stat label="Recaudado" value={money(s.gross)} sub={`${money(s.mp)} Mercado Pago · ${money(s.transfer)} transferencia${s.cash ? ` · ${money(s.cash)} efectivo` : ''}`} href="/panel/ventas" />
            <Stat label="Saldo de barra vendido" value={money(s.barCreditSold)} sub={`${money(s.barCreditUsed)} ya consumido`} href="/panel/barra" />
          </StatGrid>
        </section>

        <TodoList todos={[...mailTodos, ...ownerTodos(db)]} />

        <VibeStats />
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
  const url = promoter ? `${location.origin}/r/${promoter.slug}` : '';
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
        {canShare ? <Button onClick={copy}><Icon name="copy" size={18} />Copiar</Button> : <LinkButton href={`/r/${promoter.slug}`} target="_blank">Ver como cliente</LinkButton>}
      </div>
    </Card>
  );
}
