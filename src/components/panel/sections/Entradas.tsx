import { useState } from 'react';
import { api, useDB } from '@/lib/data';
import { batchesOf, batchState, typesSorted } from '@/lib/domain/batches';
import { dateTime, money } from '@/lib/domain/money';
import type { Batch, TicketKind, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, EmptyState, Field, Stat, StatGrid } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { RemoteChangeNotice, useDraft, useLastChange } from '../useDraft';
import { ConfirmButton } from '../ConfirmButton';
import { MoneyInput } from '@/components/ui/MoneyInput';

export default function Entradas() {
  const db = useDB();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Precios y entradas" description="Cuando una tanda se agota, la venta pasa sola a la siguiente. Los cambios de precio valen para las compras nuevas.">
        {!adding && db.ticketTypes.length > 0 && <Button size="sm" variant="primary" onClick={() => setAdding(true)}>Agregar entrada</Button>}
      </PageHeader>
      <SectorSummary />
      <div className="flex flex-col gap-6">
        {adding && <NewTypeForm onDone={() => setAdding(false)} />}
        {db.ticketTypes.length === 0 && !adding && (
          <EmptyState title="Todavía no hay entradas cargadas" action={<Button variant="primary" onClick={() => setAdding(true)}>Cargar la primera entrada</Button>}>
            Empezá por la General con su primera tanda. Después sumás Entrada + Barra, VIP o Mesa, y más tandas con precios que suben.
          </EmptyState>
        )}
        {typesSorted(db).map((t) => <TypeCard key={t.id} type={t} batches={batchesOf(db, t.id)} />)}
      </div>
    </>
  );
}

/** Plan 14: cupos repartidos por sector (sala común / VIP) contra el tope de cada uno. */
function SectorSummary() {
  const db = useDB();
  const caps = db.settings.sectorCapacity ?? {};
  const people = (sector: string) => db.ticketTypes.filter((t) => t.active !== false && (t.sector ?? 'comun') === sector)
    .reduce((a, t) => a + batchesOf(db, t.id).reduce((x, b) => x + b.quota, 0) * t.peoplePerUnit, 0);
  const rows = [['comun', 'Sala común'], ['vip', 'VIP']] as const;
  return (
    <section aria-label="Lugares por sector" className="mb-8">
      <StatGrid>
        {rows.map(([k, label]) => {
          const used = people(k); const cap = caps[k];
          const over = cap !== undefined && used > cap;
          return (
            <Stat key={k} label={label} tone={over ? 'warn' : undefined} value={<>{used}<span className="text-base font-semibold text-muted">{cap !== undefined ? ` / ${cap}` : ''} lugares</span></>}
              sub={over ? 'Hay más cupos cargados que lugares: la venta frena en el tope.' : undefined} />
          );
        })}
      </StatGrid>
      <p className="mt-2 text-[13px] text-muted">Cuentan personas (una mesa de 10 son 10). Los topes se cambian en <a href="/panel/evento" className="underline underline-offset-4 hover:text-ink">Datos del evento</a>.</p>
    </section>
  );
}

function TypeCard({ type, batches }: { type: TicketType; batches: Batch[] }) {
  const db = useDB();
  const d = useDraft({
    name: type.name, description: type.description, barCredit: type.barCredit, maxPerOrder: type.maxPerOrder,
    sector: type.sector ?? 'comun', vip: !!type.vip, active: type.active !== false, sellable: type.sellable !== false,
    groupPass: type.groupPass !== false, detail: type.detail ?? '', peoplePerUnit: type.peoplePerUnit, commissionPct: type.commissionPct ?? null as number | null,
  });
  const nothingSold = batches.every((b) => b.sold + b.reserved === 0);
  const last = useLastChange(type.id);
  const [busy, setBusy] = useState(false);
  const f = d.draft;
  const setF = (x: typeof f) => d.set(x);
  const dirty = d.dirty;
  async function save() {
    setBusy(true);
    const ok = report(await api.updateTicketType(type.id, d.changes()), 'Tipo de entrada actualizado');
    setBusy(false);
    if (ok) d.saved();
  }
  const live = batches.find((b) => batchState(db, b) === 'activa');
  const sold = batches.reduce((a, b) => a + b.sold, 0);
  return (
    <Card as="section" className="p-0">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-4">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-bold [font-stretch:108%]">
          {type.name}
          {f.sector === 'vip' && <Badge tone="vio">VIP</Badge>}
          {!f.active && <Badge>Oculta</Badge>}
          {!f.sellable && <Badge>Solo se regala</Badge>}
        </h2>
        <p className="num text-sm text-muted">{live ? `${live.name} · ${live.free ? 'gratis' : money(live.price)} · ` : ''}{sold} vendidas</p>
      </header>
      <div className="px-5 pb-4">
        {d.remote && <div className="mt-4"><RemoteChangeNotice who={last?.who} onDiscard={d.discard} /></div>}
        {/* Lo que más se toca (precio y cupo de cada tanda) va primero; los datos de la entrada, plegados. */}
        <div aria-hidden className={`${BATCH_GRID} hidden border-b border-line pt-3 pb-2 text-xs font-medium text-muted md:grid`}>
          <span>Tanda</span><span>Estado</span><span>Precio</span><span>Disponibles</span><span className="text-right">Vendidas</span><span className="text-right">Recaudado</span><span />
        </div>
        <ul>{batches.map((b) => <BatchRow key={b.id} batch={b} state={batchState(db, b)} />)}</ul>
        <NewBatch type={type} count={batches.length} lastPrice={batches.at(-1)?.price ?? 0} />

        <details className="group mt-4 border-t border-line pt-1" open={dirty || undefined}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[15px] font-medium text-muted hover:text-ink">
            <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />Datos de la entrada{dirty && <span className="text-warn-ink"> · sin guardar</span>}
          </summary>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <Field label="Nombre"><input id={`tt-name-${type.id}`} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Sector">
              <select id={`tt-sector-${type.id}`} className="input" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value as 'comun' | 'vip' })}>
                <option value="comun">Sala común</option><option value="vip">VIP</option>
              </select>
            </Field>
            <Field label="Descripción en la web" className="sm:col-span-2"><input id={`tt-desc-${type.id}`} className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Detalle corto (opcional)" hint="Ej. Sillón · 2 mesas y lugar privado" className="sm:col-span-2"><input id={`tt-detail-${type.id}`} className="input" value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} /></Field>
            <Field label="Saldo de barra incluido"><MoneyInput id={`tt-credit-${type.id}`} className="input num" value={f.barCredit} onChange={(e) => setF({ ...f, barCredit: Number(e.target.value) })} /></Field>
            <Field label="Máximo por compra"><input id={`tt-max-${type.id}`} className="input num" type="number" min={1} value={f.maxPerOrder} onChange={(e) => setF({ ...f, maxPerOrder: Number(e.target.value) })} /></Field>
            <Field label="Personas por unidad" hint={nothingSold ? 'Mesa de 10 = 10' : 'No se cambia con ventas hechas'}><input id={`tt-ppu-${type.id}`} className="input num" type="number" min={1} value={f.peoplePerUnit} disabled={!nothingSold} onChange={(e) => setF({ ...f, peoplePerUnit: Math.max(1, Number(e.target.value) || 1) })} /></Field>
            <Field label="Comisión de la pública (%)" hint="Mesas y vouchers: 10. Vacío = cuenta para los objetivos.">
              <input id={`tt-pct-${type.id}`} className="input num" type="number" min={0} max={100} step={0.5} value={f.commissionPct ?? ''} onChange={(e) => setF({ ...f, commissionPct: e.target.value === '' ? null : Number(e.target.value) })} />
            </Field>
          </div>
          <div className="mt-3 grid gap-x-5 sm:grid-cols-2">
            {([['active', 'Visible en la web'], ['sellable', 'Se vende (si no, solo se regala)'], ['vip', 'Acceso VIP'], ['groupPass', 'Un QR para todo el grupo']] as const).map(([k, label]) => (
              <label key={k} className="flex min-h-11 items-center gap-2.5 text-[15px]">
                <input type="checkbox" className="size-5 accent-violet" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{label}
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {dirty && <><Button variant="primary" loading={busy} onClick={save}>Guardar cambios</Button><Button variant="ghost" onClick={d.discard}>Descartar</Button></>}
            {nothingSold && (
              <span className="ml-auto"><ConfirmButton label="Borrar entrada" confirm={`¿Borrar ${type.name} y sus tandas?`} onConfirm={async () => report(await api.deleteTicketType(type.id), `${type.name} borrada`)} /></span>
            )}
          </div>
          {last && <p className="mt-2 text-[13px] text-muted">Último cambio: {last.who} · {dateTime(last.at)}</p>}
        </details>
      </div>
    </Card>
  );
}

const BATCH_GRID = 'md:grid-cols-[minmax(0,1.2fr)_6.5rem_8.5rem_7rem_6.5rem_7.5rem_7rem] md:gap-x-3';

function BatchRow({ batch, state }: { batch: Batch; state: ReturnType<typeof batchState> }) {
  const d = useDraft({
    price: batch.price, quota: batch.quota, serviceFee: batch.serviceFee, free: !!batch.free,
    barCredit: batch.barCredit ?? null as number | null, entryUntil: batch.entryUntil ?? '', maxPerDni: batch.maxPerDni ?? null as number | null,
  });
  const last = useLastChange(batch.id);
  const [busy, setBusy] = useState(false);
  const { price, quota } = d.draft;
  const x = d.draft;
  const dirty = d.dirty;
  async function save() {
    setBusy(true);
    const ch = d.changes() as Record<string, unknown>;
    if ('entryUntil' in ch) ch.entryUntil = ch.entryUntil || null;
    if (ch.entryUntil && !/^[0-2]\d:[0-5]\d$/.test(String(ch.entryUntil))) { setBusy(false); report({ ok: false, error: 'La hora límite va como 02:30.' }, ''); return; }
    const ok = report(await api.updateBatch(batch.id, ch as Partial<Batch>), `${batch.name} actualizada`);
    setBusy(false);
    if (ok) d.saved();
  }
  const tone = state === 'activa' ? 'ok' : state === 'agotada' ? 'bad' : 'neutral';
  const badge = <Badge tone={tone}>{state === 'activa' ? 'Activa' : state === 'agotada' ? 'Agotada' : state === 'proxima' ? 'Próxima' : 'Cerrada'}</Badge>;
  return (
    <li className={`${BATCH_GRID} grid grid-cols-2 items-end gap-x-3 gap-y-2 border-b border-line py-3 md:items-center`}>
      <div className="col-span-2 flex min-w-0 items-center justify-between gap-2 md:col-span-1">
        <span className="min-w-0 font-medium">{batch.name}{d.remote && <span className="block text-[12px] font-normal text-warn-ink">{last?.who && last.who !== 'Vos' ? `${last.who.split(' ')[0]} la cambió` : 'Cambió en otro dispositivo'} · <button type="button" className="cursor-pointer underline" onClick={d.discard}>ver</button></span>}</span>
        <span className="md:hidden">{badge}</span>
      </div>
      <span className="hidden md:block">{badge}</span>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted md:sr-only">Precio ($)</span>
        {x.free ? <span className="input flex items-center py-1.5 text-muted">Gratis</span>
          : <MoneyInput aria-label={`Precio ${batch.name}`} id={`bp-${batch.id}`} className="input num w-full py-1.5" value={price} onChange={(e) => d.set({ price: Number(e.target.value) })} />}
      </label>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted md:sr-only">Disponibles</span>
        <input aria-label={`Cantidad disponible ${batch.name}`} id={`bq-${batch.id}`} className="input num w-full py-1.5" type="number" inputMode="numeric" min={batch.sold} value={quota} onChange={(e) => d.set({ quota: Number(e.target.value) })} />
      </label>
      <p className="num text-sm md:text-right"><span className="text-muted md:hidden">Vendidas </span>{batch.sold}{batch.reserved > 0 && <span className="text-xs text-faint"> (+{batch.reserved} reservadas)</span>}</p>
      <p className="num text-right text-sm text-muted"><span className="md:hidden">Recaudado </span>{batch.free ? '—' : money(batch.sold * batch.price)}</p>
      <div className="col-span-2 flex justify-end gap-2 md:col-span-1">
        {dirty ? <><Button size="sm" variant="ghost" onClick={d.discard}>Descartar</Button><Button size="sm" variant="primary" loading={busy} onClick={save}>Guardar</Button></>
          : batch.sold + batch.reserved === 0 && <ConfirmButton label="Borrar" confirm="¿Borrar?" onConfirm={async () => report(await api.deleteBatch(batch.id), `${batch.name} borrada`)} />}
      </div>
      <details className="col-span-2 md:col-span-7">
        <summary className="flex min-h-9 cursor-pointer list-none items-center text-[13px] text-muted hover:text-ink">
          Más opciones{[x.free && 'gratis', x.barCredit ? `consumición ${money(x.barCredit)}` : '', x.entryUntil && `entra hasta ${x.entryUntil}`, x.serviceFee ? `servicio ${money(x.serviceFee)}` : ''].filter(Boolean).map((t) => ` · ${t}`).join('')}
        </summary>
        <div className="mt-2 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))]">
          <label className="flex min-h-11 items-center gap-2 text-[15px]"><input type="checkbox" className="size-5 accent-violet" checked={x.free} onChange={(e) => d.set({ free: e.target.checked, maxPerDni: e.target.checked ? x.maxPerDni ?? 1 : x.maxPerDni })} />Gratis (sin pago)</label>
          <Field label="Consumición por unidad" hint="Vacío = la del tipo de entrada"><MoneyInput id={`bc-${batch.id}`} className="input num" value={x.barCredit ?? ''} onChange={(e) => d.set({ barCredit: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          <Field label="Entra hasta (hora)" hint="Ej. 02:30 · vacío = sin límite"><input id={`bu-${batch.id}`} className="input num" placeholder="02:30" value={x.entryUntil} onChange={(e) => d.set({ entryUntil: e.target.value.trim() })} /></Field>
          <Field label="Tope por persona (DNI)" hint="Vacío = sin tope"><input id={`bd-${batch.id}`} className="input num" type="number" min={1} value={x.maxPerDni ?? ''} onChange={(e) => d.set({ maxPerDni: e.target.value ? Math.max(1, Number(e.target.value)) : null })} /></Field>
          {!x.free && <Field label="Costo de servicio (lo paga el cliente)" hint="0 = lo absorben ustedes"><MoneyInput id={`bf-${batch.id}`} className="input num" value={x.serviceFee} onChange={(e) => d.set({ serviceFee: Number(e.target.value) })} /></Field>}
        </div>
      </details>
    </li>
  );
}

const KINDS: { value: TicketKind; label: string; hint: string }[] = [
  { value: 'general', label: 'General', hint: 'Una persona, sin extras.' },
  { value: 'barra', label: 'Con saldo de barra', hint: 'Incluye plata para consumir con el mismo QR.' },
  { value: 'vip', label: 'VIP', hint: 'Una persona, con beneficios que describís abajo.' },
  { value: 'mesa', label: 'Mesa', hint: 'Una compra = varias personas, cada una con su QR.' },
];

const defaultName = (k: TicketKind) => KINDS.find((o) => o.value === k)!.label.replace('Con saldo de barra', 'Entrada + Barra');
const DEFAULT_NAMES = KINDS.map((k) => defaultName(k.value));

/** Alta de un tipo de entrada con su primera tanda: sin tanda no se puede vender. */
function NewTypeForm({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<TicketKind>('general');
  const [f, setF] = useState({ name: 'General', description: '', peoplePerUnit: 1, barCredit: 0, maxPerOrder: 10, batchName: 'Preventa 1', price: 0, quota: 100, serviceFee: 0 });
  const [busy, setBusy] = useState(false);
  const num = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: Number(e.target.value) });
  function pick(k: TicketKind) {
    setKind(k);
    setF((x) => ({
      ...x,
      // Si el nombre es uno de los sugeridos, se cambia con el tipo; si lo escribieron ellos, se respeta.
      name: !x.name || DEFAULT_NAMES.includes(x.name) ? defaultName(k) : x.name,
      peoplePerUnit: k === 'mesa' ? 6 : 1,
      maxPerOrder: k === 'mesa' ? 1 : 10,
      quota: k === 'mesa' ? 10 : x.quota,
    }));
  }
  async function create() {
    setBusy(true);
    const res = await api.createTicketType(
      { name: f.name.trim(), kind, description: f.description.trim(), peoplePerUnit: f.peoplePerUnit, barCredit: kind === 'barra' || kind === 'mesa' ? f.barCredit : 0, maxPerOrder: f.maxPerOrder },
      { name: f.batchName.trim() || 'Preventa 1', price: f.price, quota: f.quota, serviceFee: f.serviceFee },
    );
    setBusy(false);
    if (report(res, `${f.name} creada con su primera tanda`)) onDone();
  }
  const people = f.quota * (kind === 'mesa' ? f.peoplePerUnit : 1);
  return (
    <Card as="section" className="border-chrome/50">
      <h2 className="text-lg font-semibold">Nueva entrada</h2>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium">¿Qué tipo de entrada es?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <label key={k.value} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-[var(--radius-ctl)] border px-3 py-2.5 ${kind === k.value ? 'border-chrome bg-chrome/8' : 'border-line-strong'}`}>
              <input type="radio" name="kind" className="mt-1 accent-violet" checked={kind === k.value} onChange={() => pick(k.value)} />
              <span><span className="block text-[15px] font-medium">{k.label}</span><span className="block text-[13px] text-muted">{k.hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Nombre en la web"><input id="nt-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="General" /></Field>
        <Field label="Máximo por compra" hint={kind === 'mesa' ? 'Mesas por compra' : 'Entradas por compra'}><input id="nt-max" className="input num" type="number" inputMode="numeric" min={1} value={f.maxPerOrder} onChange={num('maxPerOrder')} /></Field>
        {kind === 'mesa' && <Field label="Personas por mesa"><input id="nt-people" className="input num" type="number" inputMode="numeric" min={2} value={f.peoplePerUnit} onChange={num('peoplePerUnit')} /></Field>}
        {(kind === 'barra' || kind === 'mesa') && <Field label={kind === 'mesa' ? 'Saldo de barra de la mesa ($)' : 'Saldo de barra incluido ($)'}><MoneyInput id="nt-credit" className="input num" value={f.barCredit} onChange={num('barCredit')} /></Field>}
      </div>
      <Field label="Descripción (opcional)" hint="Una línea que se ve en la web, por ejemplo qué incluye." className="mt-3"><input id="nt-desc" className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>

      <h3 className="mt-6 text-[15px] font-semibold">Primera tanda</h3>
      <p className="text-[13px] text-muted">Cuando se agota, la venta pasa sola a la tanda siguiente. Las demás las agregás después.</p>
      <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))]">
        <Field label="Nombre"><input id="nt-bname" className="input" value={f.batchName} onChange={(e) => setF({ ...f, batchName: e.target.value })} /></Field>
        <Field label="Precio ($)"><MoneyInput id="nt-price" className="input num" value={f.price || ''} onChange={num('price')} placeholder="15.000" /></Field>
        <Field label={kind === 'mesa' ? 'Mesas disponibles' : 'Cupo'}><input id="nt-quota" className="input num" type="number" inputMode="numeric" min={1} value={f.quota} onChange={num('quota')} /></Field>
        <Field label="Cargo de servicio ($)" hint="0 = lo absorben ustedes"><MoneyInput id="nt-fee" className="input num" value={f.serviceFee} onChange={num('serviceFee')} /></Field>
      </div>
      <p className="mt-4 rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3 text-[15px]">
        En la web: <b>{f.name || 'Sin nombre'}</b> · {f.price > 0 ? <b className="num">{money(f.price + f.serviceFee)}</b> : 'sin precio'}{f.serviceFee > 0 && <span className="text-muted"> (incluye {money(f.serviceFee)} de servicio)</span>} · {people} {people === 1 ? 'persona' : 'personas'} en {f.batchName || 'la tanda'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" loading={busy} onClick={create}>Crear entrada</Button>
        <Button variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </Card>
  );
}

/** Agregar la siguiente tanda; sugiere un precio un poco más alto que la anterior. */
function NewBatch({ type, count, lastPrice }: { type: TicketType; count: number; lastPrice: number }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', price: 0, quota: 100, serviceFee: 0 });
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <Button size="sm" className="mt-3" onClick={() => { setF({ name: count ? `Tanda ${count + 1}` : 'Preventa 1', price: lastPrice ? Math.round((lastPrice * 1.2) / 500) * 500 : 0, quota: 100, serviceFee: 0 }); setOpen(true); }}>
        Agregar tanda
      </Button>
    );
  async function save() {
    setBusy(true);
    const res = await api.createBatch(type.id, { name: f.name.trim() || `Tanda ${count + 1}`, price: f.price, quota: f.quota, serviceFee: f.serviceFee });
    setBusy(false);
    if (report(res, `${f.name} agregada a ${type.name}`)) setOpen(false);
  }
  return (
    <div className="mt-3 rounded-[var(--radius-ctl)] border border-line-strong p-4">
      <p className="mb-3 text-[15px] font-semibold">Nueva tanda de {type.name}</p>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr))]">
        <Field label="Nombre"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Precio ($)" hint={lastPrice ? `La anterior: ${money(lastPrice)}` : undefined}><input className="input num" type="number" inputMode="numeric" min={1} step={500} value={f.price || ''} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
        <Field label="Cupo"><input className="input num" type="number" inputMode="numeric" min={1} value={f.quota} onChange={(e) => setF({ ...f, quota: Number(e.target.value) })} /></Field>
        <Field label="Cargo de servicio ($)"><input className="input num" type="number" inputMode="numeric" min={0} step={100} value={f.serviceFee} onChange={(e) => setF({ ...f, serviceFee: Number(e.target.value) })} /></Field>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="primary" loading={busy} onClick={save}>Guardar tanda</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </div>
  );
}
