import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/DataState';
import { Badge, EmptyState, Field, ListBox, Modal, SectionLabel, Stat, StatGrid, TableWrap } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { toast } from '@/components/ui/toast';
import { bar } from '@/lib/door/bar';
import { barFlags, CASH_TOLERANCE, nightTotals, parseControl, stockLevel, type Control, type ControlRequest, type ControlShift, type Flag } from '@/lib/domain/barControl';
import { money, time } from '@/lib/domain/money';
import { StockCount } from '@/components/staff/bar/StockCount';
import { PageHeader, SectionSkeleton } from './shared';
import { BarMarginSection } from './BarMarginSection';
import { useLiveRefresh } from '@/lib/realtime/changes';

/** Todo lo que cambia el control de la barra. */
const BAR_TABLES = ['bar_sales', 'bar_shifts', 'bar_closings', 'bar_withdrawals', 'bar_void_requests', 'bar_stock_counts', 'bar_products', 'bar_product_costs', 'wallet_txns'];
const signed = (n: number) => (n === 0 ? '$0' : n > 0 ? `+${money(n)}` : money(n));
const itemsText = (items: { name: string; quantity: number }[]) => items.map((i) => `${i.quantity}× ${i.name}`).join(', ') || 'Sin detalle';
function ago(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

/** Cómo se ve la diferencia de un cierre: justa, dentro del vuelto, o plata que falta / sobra. */
function diffBadge(s: ControlShift) {
  const d = s.difference ?? 0;
  if (d === 0) return <Badge tone="ok">Justa</Badge>;
  if (Math.abs(d) <= CASH_TOLERANCE) return <Badge>{d < 0 ? `Faltan ${money(-d)}` : `Sobran ${money(d)}`}</Badge>;
  return <Badge tone={d < 0 ? 'bad' : 'warn'}>{d < 0 ? `Faltan ${money(-d)}` : `Sobran ${money(d)}`}</Badge>;
}

/**
 * Control de barra (dueños): una fila por caja con lo que cobró, lo que anuló y si la plata cerró, y un bloque "Para revisar"
 * con las diferencias raras. Los pedidos para deshacer ventas se resuelven acá o desde la app de barra.
 */
export default function ControlBarra() {
  const [raw, setRaw] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ControlRequest | null>(null);
  const [closing, setClosing] = useState<ControlShift | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [counting, setCounting] = useState(false);

  const load = useCallback(async () => {
    const r = await bar.control();
    if (r.ok) { setRaw(r.value); setError(''); setUpdatedAt(Date.now()); } else setError(r.error);
    setNow(Date.now());
  }, []);
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(BAR_TABLES, () => { void load(); }, 20_000);

  const control: Control | null = useMemo(() => (raw ? parseControl(raw) : null), [raw]);
  const flags = useMemo(() => (control ? barFlags(control, now) : []), [control, now]);
  const totals = useMemo(() => (control ? nightTotals(control) : null), [control]);
  const pending = control?.requests.filter((r) => r.status === 'pendiente') ?? [];
  const resolved = control?.requests.filter((r) => r.status !== 'pendiente') ?? [];

  const toggle = (id: string, force?: boolean) => setOpenIds((s) => { const n = new Set(s); if (force ?? !n.has(id)) n.add(id); else n.delete(id); return n; });
  function goTo(flag: Flag) {
    if (!flag.shiftId) { document.getElementById('control-pedidos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    toggle(flag.shiftId, true);
    requestAnimationFrame(() => document.getElementById(`caja-${flag.shiftId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  async function decide(r: ControlRequest, approve: boolean, note?: string) {
    setBusy(r.id);
    const res = await bar.decide(r.id, approve, note);
    setBusy(null);
    if (!res.ok) return toast(res.error, 'bad');
    toast(approve ? 'Aprobado: la venta se deshizo.' : 'Rechazado: la venta queda cobrada.');
    setRejecting(null);
    await load();
  }

  if (error && !raw) return <><PageHeader title="Control de barra" /><ErrorState title="No pudimos cargar el control de barra." message={error} retry={() => void load()} /></>;
  if (!control || !totals) return <><PageHeader title="Control de barra" /><SectionSkeleton /></>;

  // Durante la noche (abierto y sin cierre), lo que se está acabando va arriba de la tabla.
  const running = control.stock.filter((p) => p.should !== null && p.closing === null && stockLevel({ left: p.should, base: (p.opening ?? 0) + p.restocks }) !== 'ok');
  const missingValue = control.stock.reduce((a, p) => a + (p.missing && p.missing > 0 ? p.missing * p.price : 0), 0);
  const ordered = [...control.shifts].sort((a, b) => Number(a.closed) - Number(b.closed) || b.openedAt.localeCompare(a.openedAt));

  return (
    <>
      <PageHeader title="Control de barra">
        <span className="text-[13px] text-muted">{updatedAt ? `Actualizado ${ago(new Date(updatedAt).toISOString(), now)}` : ''}</span>
        <Button size="sm" variant="ghost" onClick={() => void load()}>Actualizar</Button>
      </PageHeader>

      {error && <p role="alert" className="mb-4 rounded-[var(--radius-ctl)] bg-warn/14 px-4 py-2.5 text-[14px] font-semibold text-warn-ink">No pudimos actualizar ({error}). Lo que ves es de {ago(new Date(updatedAt).toISOString(), now)}.</p>}

      <StatGrid>
        <Stat label="Cajas abiertas" value={totals.open} sub={totals.closed ? `${totals.closed} ya cerradas` : 'Todavía no se cerró ninguna'} />
        <Stat label="Plata en cajas abiertas" value={money(totals.cashInOpen)} sub="Lo que debería haber ahora" />
        <Stat label="Diferencia de cierres" value={totals.closed ? signed(totals.difference) : '—'} tone={totals.missing < 0 ? 'warn' : totals.closed ? 'ok' : undefined} sub={totals.missing < 0 ? `Faltaron ${money(-totals.missing)} en total` : totals.closed ? 'Las cajas cerradas cierran bien' : 'Se ve cuando se cierre la primera'} />
        <Stat label="Pedidos por resolver" value={totals.pending} tone={totals.pending ? 'warn' : undefined} sub={totals.pending ? 'Ventas que quieren deshacer' : 'Nada esperando'} />
      </StatGrid>

      <section aria-labelledby="control-flags" className="mt-8">
        <SectionLabel id="control-flags">Para revisar{flags.length ? ` · ${flags.length}` : ''}</SectionLabel>
        {flags.length === 0 ? (
          <ListBox><p className="py-5 text-[15px] text-muted">Sin alertas por ahora. {control.shifts.length ? 'Las cajas se comparan entre sí: si alguna se aparta mucho, aparece acá.' : 'Aparecen cuando se abran cajas y se cierren con diferencias.'}</p></ListBox>
        ) : (
          <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
            {flags.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => goTo(f)} className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
                  <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${f.level === 'alta' ? 'bg-bad' : 'bg-warn'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{f.title}</span>
                    <span className="mt-0.5 block text-sm text-muted">{f.detail}</span>
                  </span>
                  <span className={`shrink-0 text-[12px] font-semibold uppercase ${f.level === 'alta' ? 'text-bad-ink' : 'text-warn-ink'}`}>{f.level === 'alta' ? 'Importante' : 'Mirar'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="control-pedidos" aria-labelledby="control-requests" className="mt-8 scroll-mt-24">
        <SectionLabel id="control-requests" right={resolved.length ? <button type="button" className="cursor-pointer underline underline-offset-4" onClick={() => setShowResolved(!showResolved)}>{showResolved ? 'Ocultar resueltos' : `Ver resueltos (${resolved.length})`}</button> : undefined}>Pedidos para deshacer ventas{pending.length ? ` · ${pending.length}` : ''}</SectionLabel>
        {pending.length === 0 && !showResolved && <ListBox><p className="py-5 text-[15px] text-muted">No hay pedidos esperando. Cuando un barman quiera deshacer una venta pasados los 5 minutos, aparece acá y en la app del encargado.</p></ListBox>}
        {pending.length > 0 && (
          <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-col gap-2.5 px-4 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="text-[15px] font-semibold">{r.who}<span className="font-normal text-muted">{r.station ? ` · ${r.station}` : ''}</span></p>
                  <span className="text-[13px] text-muted">{ago(r.requestedAt, now)}</span>
                </div>
                <p className="text-[15px]">{itemsText(r.items)} · <b className="num">{money(r.total)}</b><span className="text-muted"> · vendida a las {time(r.saleAt)}</span></p>
                <p className="rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2 text-[15px]">“{r.reason}”</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" loading={busy === r.id} disabled={!!busy} onClick={() => void decide(r, true)}>Aprobar y deshacer la venta</Button>
                  <Button variant="ghost" disabled={!!busy} onClick={() => setRejecting(r)}>Rechazar</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {showResolved && (
          <ul className="mt-3 flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
            {resolved.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 text-[14px]">
                  <p><b className="font-semibold">{r.who}</b> · {itemsText(r.items)} · <span className="num">{money(r.total)}</span></p>
                  <p className="text-muted">“{r.reason}”{r.note ? ` · ${r.decidedBy ?? 'Encargado'}: ${r.note}` : ''}</p>
                </div>
                <Badge tone={r.status === 'aprobada' ? 'neutral' : 'warn'}>{r.status === 'aprobada' ? 'Aprobada' : 'Rechazada'}{r.decidedBy ? ` por ${r.decidedBy}` : ''}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="control-shifts" className="mt-8">
        <SectionLabel id="control-shifts">Cajas de la noche{ordered.length ? ` · ${ordered.length}` : ''}</SectionLabel>
        {ordered.length === 0 ? (
          <EmptyState title="Todavía no se abrió ninguna caja">Cada barman abre la suya desde la app de barra, con el cambio que le dieron.</EmptyState>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-box)] border border-line bg-surface">
            {ordered.map((s) => <ShiftRow key={s.id} s={s} c={control} now={now} open={openIds.has(s.id)} onToggle={() => toggle(s.id)} onClose={() => setClosing(s)} onSaved={load} />)}
          </ul>
        )}
      </section>

      <BarMarginSection refresh={updatedAt} />

      <section aria-labelledby="control-stock" className="mt-8">
        <SectionLabel id="control-stock" right={<button type="button" className="cursor-pointer underline underline-offset-4" onClick={() => setCounting(true)}>Contar inventario</button>}>
          Inventario{missingValue > 0 ? ` · faltan ${money(missingValue)}` : ''}
        </SectionLabel>
        {control.stock.length === 0 ? (
          <EmptyState title="No hay productos que se cuenten" action={<a href="/panel/barra" className="font-semibold text-chrome underline underline-offset-4">Elegir productos en Barra: carta y ventas</a>}>
            Marcá cuáles (botellas, cervezas) y contalas al abrir y al cerrar: así se detecta un trago cobrado de menos.
          </EmptyState>
        ) : (
          <>
          {running.length > 0 && (
            <p role="status" className="mb-3 rounded-[var(--radius-ctl)] bg-warn/12 px-4 py-2.5 text-[15px]">
              <b>Se están acabando:</b> {running.map((p, i) => <span key={p.id}>{i ? ', ' : ' '}{p.name} <span className="num font-semibold">({stockLevel({ left: p.should!, base: (p.opening ?? 0) + p.restocks }) === 'agotado' ? 'agotado' : `quedan ${p.should}`})</span></span>)}.
              <span className="text-muted"> Avisale al depósito o cargá lo que entró.</span>
            </p>
          )}
          <ListBox className="!px-0 sm:!px-0">
            <TableWrap>
              <thead><tr><th>Producto</th><th className="text-right">Al abrir</th><th className="text-right">Entraron</th><th className="text-right">Rotas</th><th className="text-right">Vendidas</th><th className="text-right">Quedan</th><th className="text-right">Al cerrar</th><th className="text-right">Diferencia</th></tr></thead>
              <tbody>
                {control.stock.map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium">{p.name}{p.units > 1 && <span className="ml-1.5 text-[13px] font-normal text-muted">gasta {p.units}</span>}</td>
                    <td className="num text-right">{p.opening ?? '—'}</td>
                    <td className="num text-right">{p.opening === null ? '—' : p.restocks}</td>
                    <td className="num text-right">{p.opening === null ? '—' : p.shrink}</td>
                    <td className="num text-right">{p.opening === null ? '—' : p.sold}</td>
                    <td className="num text-right">{p.should === null ? '—' : p.closing === null ? <StockLeftCell left={p.should} base={(p.opening ?? 0) + p.restocks} /> : p.should}</td>
                    <td className="num text-right">{p.closing ?? '—'}</td>
                    <td className="text-right">{p.missing === null ? <span className="text-muted">—</span> : p.missing === 0 ? <Badge tone="ok">Justo</Badge> : <Badge tone={p.missing > 0 ? 'bad' : 'warn'}>{p.missing > 0 ? `Faltan ${p.missing} · ${money(p.missing * p.price)}` : `Sobran ${-p.missing}`}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </ListBox>
          </>
        )}
      </section>

      <StockCount open={counting} onClose={() => setCounting(false)} onSaved={() => void load()} />
      <RejectModal request={rejecting} onClose={() => setRejecting(null)} onSubmit={(note) => rejecting ? decide(rejecting, false, note) : Promise.resolve()} />
      <CloseModal shift={closing} onClose={() => setClosing(null)} onDone={load} />
    </>
  );
}

function ShiftRow({ s, c, now, open, onToggle, onClose, onSaved }: { s: ControlShift; c: Control; now: number; open: boolean; onToggle: () => void; onClose: () => void; onSaved: () => Promise<void> }) {
  const voids = c.voids.filter((v) => v.shiftId === s.id);
  const withdrawals = c.withdrawals.filter((w) => w.shiftId === s.id);
  return (
    <li id={`caja-${s.id}`} className="scroll-mt-24 border-b border-line last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[72px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2">
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{s.name}<span className="font-normal text-muted"> · {s.station}</span></span>
          <span className="block text-[13px] text-muted">
            {s.closed ? `${time(s.openedAt)} a ${s.closedAt ? time(s.closedAt) : '—'}` : `Abrió ${ago(s.openedAt, now)}`} · {s.sales} {s.sales === 1 ? 'venta' : 'ventas'} · {money(s.total)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {s.closed ? diffBadge(s) : <Badge tone="vio">Abierta</Badge>}
          {!s.closed && <span className="num text-[13px] text-muted">Debería tener {money(s.expected)}</span>}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-5 border-t border-line bg-surface-2/50 px-4 py-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Fig label="Fondo con el que abrió" value={money(s.float)} />
            <Fig label="Efectivo cobrado" value={money(s.cash)} />
            <Fig label="Transferencias" value={money(s.digital)} />
            <Fig label="Con saldo y beneficios" value={money(s.wallet)} />
            <Fig label="Retiros" value={money(s.withdrawn)} />
            <Fig label="Ventas deshechas" value={`${s.voids}${s.voids ? ` · ${money(s.voidsTotal)}` : ''}`} />
            <Fig label={s.closed ? 'Debía haber' : 'Debería tener ahora'} value={money(s.expected)} strong />
            {s.closed && <Fig label="Contó" value={money(s.counted ?? 0)} strong />}
            {s.closed && <Fig label="Diferencia" value={signed(s.difference ?? 0)} strong tone={(s.difference ?? 0) === 0 ? 'ok' : Math.abs(s.difference ?? 0) <= CASH_TOLERANCE ? undefined : 'bad'} />}
          </dl>

          {s.closed && s.byLead && <p className="text-[14px] text-muted">La cerró {s.closedBy ?? 'el encargado'} (no la misma persona).</p>}
          {s.closeNote && <p className="rounded-[var(--radius-ctl)] bg-surface px-3 py-2 text-[14px]"><span className="text-muted">Nota al cerrar: </span>{s.closeNote}</p>}

          {voids.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-[13px] font-semibold text-muted">Ventas deshechas</h3>
              <ul className="divide-y divide-line rounded-[var(--radius-ctl)] border border-line bg-surface">
                {voids.map((v, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 px-3 py-2.5 text-[14px]">
                    <span className="min-w-0"><span className="num font-semibold">{time(v.at)}</span> · {v.reason ? `“${v.reason}”` : 'Sin motivo'}{v.withRequest && <span className="ml-1.5"><Badge tone="warn">Fuera de tiempo, aprobada</Badge></span>}</span>
                    <b className="num shrink-0">{money(v.total)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {withdrawals.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-[13px] font-semibold text-muted">Retiros de plata</h3>
              <ul className="divide-y divide-line rounded-[var(--radius-ctl)] border border-line bg-surface">
                {withdrawals.map((w, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 px-3 py-2.5 text-[14px]">
                    <span className="min-w-0"><span className="num font-semibold">{time(w.at)}</span> · retiró {w.by}{w.note ? <span className="text-muted"> · {w.note}</span> : null}</span>
                    <b className="num shrink-0">{money(w.amount)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {s.closed ? <ReviewNote s={s} onSaved={onSaved} /> : <div><Button variant="secondary" onClick={onClose}>Cerrar esta caja a mano</Button></div>}
        </div>
      )}
    </li>
  );
}

function Fig({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'ok' | 'bad' }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`num ${strong ? 'text-[20px] font-bold [font-stretch:110%]' : 'text-[16px] font-semibold'} ${tone === 'bad' ? 'text-bad-ink' : tone === 'ok' ? 'text-ok-ink' : ''}`}>{value}</dd>
    </div>
  );
}

/** Lo que el dueño averiguó sobre una caja cerrada. No cambia los números, queda al lado de ellos. */
function ReviewNote({ s, onSaved }: { s: ControlShift; onSaved: () => Promise<void> }) {
  const [note, setNote] = useState(s.reviewNote ?? '');
  const [busy, setBusy] = useState(false);
  const saved = useRef(s.reviewNote ?? '');
  async function save() {
    setBusy(true);
    const r = await bar.review(s.id, note);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    saved.current = note.trim();
    toast('Nota guardada.');
    await onSaved();
  }
  return (
    <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label="Tu nota sobre esta caja" hint="Por ejemplo, qué averiguaste de la diferencia." className="flex-1"><input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
      <Button type="submit" variant="secondary" loading={busy} disabled={note.trim() === saved.current}>Guardar nota</Button>
    </form>
  );
}

function RejectModal({ request, onClose, onSubmit }: { request: ControlRequest | null; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (request) setNote(''); }, [request]);
  return (
    <Modal open={!!request} onClose={onClose} title="Rechazar el pedido">
      {request && (
        <form className="flex flex-col gap-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(note); } finally { setBusy(false); } }}>
          <p className="text-[15px] text-muted">La venta de {request.who} queda cobrada. Podés dejarle una nota para que sepa por qué.</p>
          <Field label="Nota (opcional)"><input autoFocus className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Rechazar pedido</Button></div>
        </form>
      )}
    </Modal>
  );
}

function CloseModal({ shift, onClose, onDone }: { shift: ControlShift | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [counted, setCounted] = useState(0);
  const [note, setNote] = useState('');
  const [zeroOk, setZeroOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (shift) { setCounted(0); setNote(''); setZeroOk(false); } }, [shift]);
  async function submit() {
    if (!shift) return;
    setBusy(true);
    const r = await bar.closeOther(shift.id, counted, note);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    toast(r.value.difference === 0 ? 'Caja cerrada: estaba justa.' : r.value.difference < 0 ? `Caja cerrada: faltaban ${money(-r.value.difference)}.` : `Caja cerrada: sobraban ${money(r.value.difference)}.`);
    onClose();
    await onDone();
  }
  return (
    <Modal open={!!shift} onClose={onClose} title={shift ? `Cerrar la caja de ${shift.name}` : ''}>
      {shift && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <p className="text-[15px] text-muted">Para cuando se fue sin cerrarla. Contá <b className="text-ink">toda</b> la plata de la caja y cargala. Debería tener {money(shift.expected)}; la diferencia queda registrada como cerrada por vos.</p>
          <Field label="Plata contada"><MoneyInput className="input" value={counted} onChange={(e) => { setCounted(Number(e.target.value)); setZeroOk(false); }} /></Field>
          {counted === 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] bg-warn/14 px-3 py-2 text-[14px] font-semibold text-warn-ink">
              <input type="checkbox" className="size-5 shrink-0" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} />
              <span>Conté y no hay plata ($0).</span>
            </label>
          )}
          <Field label="Nota (opcional)"><input className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" loading={busy} disabled={counted === 0 && !zeroOk}>Cerrar caja</Button></div>
        </form>
      )}
    </Modal>
  );
}

/** "Quedan" en vivo: en amarillo si se está acabando, en rojo si se terminó. */
function StockLeftCell({ left, base }: { left: number; base: number }) {
  const level = stockLevel({ left, base });
  if (level === 'ok') return <>{left}</>;
  return <Badge tone={level === 'agotado' ? 'bad' : 'warn'}>{level === 'agotado' ? 'Agotado' : `Quedan ${left}`}</Badge>;
}
