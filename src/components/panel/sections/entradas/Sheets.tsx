import { useState, type ReactNode } from 'react';
import { api } from '@/lib/data';
import { remoteStore } from '@/lib/data/supabase/store';
import { dateTime, money } from '@/lib/domain/money';
import type { Batch, TicketKind, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Choice, Field, Modal, Stepper, ToggleRow } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { TICKET_CARD_ICONS, TicketCardIcon } from '@/components/ui/TicketCardIcon';
import { report } from '@/components/ui/toast';
import { RemoteChangeNotice, useDraft, useLastChange } from '../../useDraft';

/** Lo único que se usa del envío de un formulario. */
type Submit = { preventDefault(): void };

/** Tipos de entrada, con las palabras que usa el dueño. "Con saldo" queda solo para entradas viejas. */
export const KINDS: { value: TicketKind; label: string; hint: string }[] = [
  { value: 'general', label: 'General', hint: 'Cada unidad es una entrada.' },
  { value: 'vip', label: 'Voucher', hint: 'Una compra con beneficios; admite seña.' },
  { value: 'mesa', label: 'Mesa', hint: 'Única, con su nombre; entra un grupo.' },
];

const HHMM = /^[0-2]\d:[0-5]\d$/;

/**
 * Cerrar una hoja con cambios sin guardar pide confirmar, sin abrir otra ventana encima:
 * el pie de la hoja pasa a preguntar "¿Descartar los cambios?".
 */
function useGuardedClose(dirty: boolean, onDone: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    asking,
    request: () => { if (dirty) setAsking(true); else onDone(); },
    keep: () => setAsking(false),
  };
}

function SheetFooter({ asking, keep, discard, busy, saveLabel, disabled, extra }: { asking: boolean; keep: () => void; discard: () => void; busy: boolean; saveLabel: string; disabled?: boolean; extra?: ReactNode }) {
  return (
    <div className="tt-sheet-footer">
      {asking ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-[15px] font-semibold">¿Descartar los cambios?</p>
          <Button type="button" variant="ghost" onClick={keep}>Seguir editando</Button>
          <Button type="button" variant="danger" onClick={discard}>Descartar</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {extra}
          <Button type="submit" variant="primary" loading={busy} disabled={disabled} className="ml-auto min-w-32">{saveLabel}</Button>
        </div>
      )}
    </div>
  );
}

/** Lo poco usado, plegado: es el único desplegable de cada hoja. Se abre solo si ya tiene algo cargado. */
function Advanced({ children, summary, open }: { children: ReactNode; summary: string; open?: boolean }) {
  return (
    <details className="tt-advanced group" open={open}>
      <summary>
        <span className="min-w-0">
          <span className="block font-semibold text-ink">Avanzado</span>
          <span className="block truncate text-[13px] text-muted">{summary}</span>
        </span>
        <Icon name="chevron" size={16} className="shrink-0 transition-transform group-open:rotate-90" />
      </summary>
      <div className="grid gap-4 pt-4">{children}</div>
    </details>
  );
}

function PriceInput({ id, free, price, onPrice, onFree, label }: { id?: string; free: boolean; price: number; onPrice: (n: number) => void; onFree: (v: boolean) => void; label: string }) {
  return (
    <div className="flex gap-1.5">
      {free ? <span className="input flex min-w-0 flex-1 items-center text-muted">Sin cobro</span>
        : <MoneyInput id={id} aria-label={label} className="input num min-w-0 flex-1" value={price || ''} placeholder="15.000" onChange={(e) => onPrice(Number(e.target.value))} />}
      <button type="button" aria-pressed={free} onClick={() => onFree(!free)}
        className={`min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] px-4 text-[14px] font-semibold ${free ? 'bg-chrome text-on-chrome' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>Gratis</button>
    </div>
  );
}

// ─── Editar entrada ──────────────────────────────────────────────────────────

export function TypeSheet({ type, batches, onDone }: { type: TicketType; batches: Batch[]; onDone: () => void }) {
  const d = useDraft({
    name: type.name, kind: type.kind, barCredit: type.barCredit, maxPerOrder: type.maxPerOrder,
    sector: type.sector ?? 'comun', vip: !!type.vip, sellable: type.sellable !== false,
    groupPass: type.groupPass !== false, detail: type.detail ?? '', cardIcon: type.cardIcon ?? '', peoplePerUnit: type.peoplePerUnit, commissionPct: type.commissionPct ?? null as number | null,
    allowDeposit: !!type.allowDeposit,
  });
  const f = d.draft;
  const last = useLastChange(type.id);
  const [busy, setBusy] = useState(false);
  const close = useGuardedClose(d.dirty, onDone);
  const nothingSold = batches.every((b) => b.sold + b.reserved === 0);
  const groupKind = f.kind === 'mesa' || f.kind === 'vip' || f.peoplePerUnit > 1;
  async function save(e: Submit) {
    e.preventDefault();
    if (!d.dirty) { onDone(); return; }
    if (!f.name.trim()) { report({ ok: false, error: 'El nombre de la entrada es obligatorio.' }, ''); return; }
    if (!Number.isInteger(f.maxPerOrder) || f.maxPerOrder < 1) { report({ ok: false, error: 'El máximo por compra debe ser al menos 1.' }, ''); return; }
    if (!Number.isInteger(f.peoplePerUnit) || f.peoplePerUnit < 1) { report({ ok: false, error: 'Las personas por unidad deben ser al menos 1.' }, ''); return; }
    setBusy(true);
    const changes = d.changes();
    if (changes.name !== undefined) changes.name = changes.name.trim();
    const ok = report(await api.updateTicketType(type.id, { ...changes, ...(changes.cardIcon === '' ? { cardIcon: null } : {}) }), `${f.name.trim()} guardada`);
    setBusy(false);
    if (ok) { d.saved(); onDone(); }
  }
  const people = <Field label="Personas por unidad" hint={nothingSold ? 'Una mesa de 10 son 10.' : 'No se cambia con ventas hechas.'}>
    <Stepper id={`tt-ppu-${type.id}`} label="personas por unidad" min={1} max={100} value={f.peoplePerUnit} disabled={!nothingSold} onChange={(peoplePerUnit) => d.set({ peoplePerUnit })} />
  </Field>;
  const advSummary = [f.sector === 'vip' ? 'Sector VIP' : 'Sala común', f.vip && 'sello VIP', f.barCredit > 0 && `consumo ${money(f.barCredit)}`, f.commissionPct != null && `comisión ${f.commissionPct} %`, f.allowDeposit && 'con seña'].filter(Boolean).join(', ');
  return (
    <Modal open onClose={close.request} title={`Editar ${type.name}`}>
      <form className="flex flex-col gap-5" onSubmit={(e) => void save(e)}>
        {d.remote && <RemoteChangeNotice who={last?.who} onDiscard={d.discard} />}
        <Field label="Nombre en la web"><input id={`tt-name-${type.id}`} className="input" value={f.name} onChange={(e) => d.set({ name: e.target.value })} /></Field>
        <Choice name={`tt-kind-${type.id}`} label="Tipo" value={f.kind} onChange={(kind) => d.set({ kind })}
          options={[...(f.kind === 'barra' ? [{ value: 'barra' as TicketKind, label: 'Con saldo', detail: 'Tipo viejo' }] : []), ...KINDS.map((k) => ({ value: k.value, label: k.label, detail: k.hint }))]} />
        <div className="grid gap-4 sm:grid-cols-2">
          {groupKind && people}
          <Field label="Máximo por compra" hint="Sumando todas las compras del mismo DNI.">
            <Stepper id={`tt-max-${type.id}`} label="máximo por compra" min={1} max={100} value={f.maxPerOrder} onChange={(maxPerOrder) => d.set({ maxPerOrder })} />
          </Field>
        </div>
        <ToggleRow label="Se vende" detail={f.sellable ? 'Aparece para comprar y en los links de venta.' : 'Solo se regala desde Beneficios.'} checked={f.sellable} onChange={(sellable) => d.set({ sellable })} />

        <Advanced summary={advSummary} open={f.allowDeposit || f.commissionPct != null}>
          {!groupKind && people}
          <Choice name={`tt-sector-${type.id}`} label="Sector" value={f.sector} onChange={(sector) => d.set({ sector })}
            hint="Cuenta para el tope de lugares de ese sector y la web la muestra en esa sección."
            options={[{ value: 'comun', label: 'Sala común' }, { value: 'vip', label: 'VIP' }]} />
          <ToggleRow label="Sello VIP en la puerta" detail="Al escanear su QR, la puerta muestra el sello VIP para dejarlo pasar al sector." checked={f.vip} onChange={(vip) => d.set({ vip })} />
          <ToggleRow label="Un QR para todo el grupo" detail="Una compra de varias personas entra con un solo QR." checked={f.groupPass} onChange={(groupPass) => d.set({ groupPass })} />
          {(f.kind === 'mesa' || f.kind === 'vip') && (
            <Choice name={`tt-pay-${type.id}`} label="Forma de pago" value={f.allowDeposit ? 'sena' : 'completo'} onChange={(v) => d.set({ allowDeposit: v === 'sena' })}
              options={[
                { value: 'completo', label: 'Pago completo', detail: 'Se cobra todo al comprar.' },
                { value: 'sena', label: 'Con seña', detail: 'En los links de venta se puede cobrar una parte y el resto después.' },
              ]}
              hint={!f.allowDeposit && type.allowDeposit ? 'Los links con seña que ya mandaron dejan de servir: el comprador tiene que pedir uno nuevo.' : undefined} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Consumo por defecto" hint="Lo usan las tandas que no tienen uno propio."><MoneyInput id={`tt-credit-${type.id}`} className="input num" value={f.barCredit} onChange={(e) => d.set({ barCredit: Number(e.target.value) })} /></Field>
            <Field label="Comisión de la pública (%)" hint="Mesas y vouchers: 10. Vacío: cuenta solo para objetivos.">
              <input id={`tt-pct-${type.id}`} className="input num" inputMode="decimal" type="number" min={0} max={100} step={0.5} value={f.commissionPct ?? ''} onChange={(e) => d.set({ commissionPct: e.target.value === '' ? null : Number(e.target.value) })} />
            </Field>
          </div>
          {f.sector === 'vip' && <>
            <Field label="Detalle en la tarjeta VIP (opcional)" hint="Ej. Sillón · 2 mesas y lugar privado. Las personas y el consumo se muestran solos." clear={() => d.set({ detail: '' })}><input id={`tt-detail-${type.id}`} className="input" value={f.detail} onChange={(e) => d.set({ detail: e.target.value })} /></Field>
            <Field label="Ícono de la tarjeta VIP" hint="Se muestra en la esquina de la mesa o voucher.">
              <div className="flex items-center gap-3">
                <select id={`tt-icon-${type.id}`} className="input min-w-0 flex-1" value={f.cardIcon} onChange={(e) => d.set({ cardIcon: e.target.value })}>
                  <option value="">Sin ícono</option>
                  {TICKET_CARD_ICONS.map((icon) => <option key={icon.value} value={icon.value}>{icon.label}</option>)}
                </select>
                <TicketCardIcon name={f.cardIcon} size="sm" />
              </div>
            </Field>
          </>}
        </Advanced>
        {last && <p className="text-[13px] text-muted">Último cambio: {last.who} · {dateTime(last.at)}</p>}
        <SheetFooter asking={close.asking} keep={close.keep} discard={onDone} busy={busy} saveLabel="Guardar" disabled={!d.dirty}
          extra={<Button type="button" variant="ghost" onClick={close.request}>Cancelar</Button>} />
      </form>
    </Modal>
  );
}

// ─── Editar o agregar una tanda ──────────────────────────────────────────────

export function BatchSheet({ type, batches, batch, onDone }: { type: TicketType; batches: Batch[]; batch?: Batch; onDone: () => void }) {
  const isNew = !batch;
  const count = batches.length;
  const table = type.kind === 'mesa';
  const last = batches.at(-1);
  const lastPrice = last && !last.free ? last.price : 0;
  const position = batch ? batches.findIndex((b) => b.id === batch.id) + 1 : count + 1;
  const d = useDraft(batch ? {
    name: batch.name, description: batch.description ?? '', price: batch.price, quota: batch.quota, serviceFee: batch.serviceFee, free: !!batch.free,
    barCredit: batch.barCredit ?? null as number | null, entryUntil: batch.entryUntil ?? '', maxPerDni: batch.maxPerDni ?? null as number | null,
  } : {
    name: count === 0 ? type.name : `Tanda ${count + 1}`, description: '', price: lastPrice ? Math.round((lastPrice * 1.2) / 500) * 500 : 0, quota: table ? 1 : 100, serviceFee: 0, free: false,
    barCredit: null as number | null, entryUntil: '', maxPerDni: null as number | null,
  });
  // Al pasar de una tanda a dos, la que ya existía deja de llamarse como la entrada y toma su propio nombre.
  const splitting = isNew && count === 1 && batches[0]!.name === type.name;
  const [current, setCurrent] = useState('Tanda 1');
  const x = d.draft;
  const lastChange = useLastChange(batch?.id);
  const [busy, setBusy] = useState(false);
  const close = useGuardedClose(d.dirty, onDone);
  const minQuota = batch ? batch.sold + batch.reserved : 1;
  // El modo se guarda aparte: "Uno propio" sin monto todavía no debe verse como "Sin consumo".
  const [barMode, setBarMode] = useState<'inherit' | 'none' | 'custom'>(x.barCredit === null ? 'inherit' : x.barCredit === 0 ? 'none' : 'custom');
  const showName = count > 1 || (isNew && count > 0);
  async function save(e: Submit) {
    e.preventDefault();
    if (!isNew && !d.dirty) { onDone(); return; }
    const name = x.name.trim();
    if (!name) { report({ ok: false, error: 'El nombre de la tanda es obligatorio.' }, ''); return; }
    if (!x.free && (!Number.isFinite(x.price) || x.price <= 0)) { report({ ok: false, error: 'Ingresá un precio mayor a 0 o activá Gratis.' }, ''); return; }
    if (!Number.isInteger(x.quota) || x.quota < minQuota) { report({ ok: false, error: `El cupo debe ser al menos ${minQuota}.` }, ''); return; }
    if (x.entryUntil && !HHMM.test(x.entryUntil)) { report({ ok: false, error: 'La hora límite va como 02:30.' }, ''); return; }
    if (splitting && !current.trim()) { report({ ok: false, error: 'Ponele un nombre a la tanda que ya existe.' }, ''); return; }
    setBusy(true);
    if (batch) {
      const ch = d.changes() as Record<string, unknown>;
      if ('entryUntil' in ch) ch.entryUntil = ch.entryUntil || null;
      if ('name' in ch) ch.name = name;
      const ok = report(await api.updateBatch(batch.id, ch as Partial<Batch>), `${name} guardada`);
      setBusy(false);
      if (ok) { d.saved(); onDone(); }
      return;
    }
    if (splitting && current.trim() !== batches[0]!.name) {
      const r = await api.updateBatch(batches[0]!.id, { name: current.trim() });
      if (!report(r, '')) { setBusy(false); return; }
    }
    const res = await api.createBatch(type.id, { name, description: x.description.trim(), price: x.price, quota: x.quota, serviceFee: x.free ? 0 : x.serviceFee, free: x.free, ...(x.free && x.maxPerDni ? { maxPerDni: x.maxPerDni } : {}) });
    let ok = report(res, count ? `${name} agregada a ${type.name}` : `${type.name} ya tiene precio`);
    // La tanda nueva se crea con lo básico; consumo y hora límite se guardan enseguida, en la misma tanda.
    const extra: Partial<Batch> = {};
    if (x.barCredit !== null) extra.barCredit = x.barCredit;
    if (x.entryUntil) extra.entryUntil = x.entryUntil;
    if (ok && Object.keys(extra).length) {
      const created = remoteStore.get().batches.filter((b) => b.ticketTypeId === type.id && b.name === name).at(-1);
      if (created) ok = report(await api.updateBatch(created.id, extra), '') || ok;
    }
    setBusy(false);
    if (ok) onDone();
  }
  const advSummary = [
    barMode === 'inherit' ? (type.barCredit > 0 ? `consumo de la entrada (${money(type.barCredit)})` : 'sin consumo') : barMode === 'none' ? 'sin consumo' : `consumo ${money(x.barCredit ?? 0)}`,
    x.entryUntil && `entra hasta las ${x.entryUntil}`,
    !x.free && x.serviceFee > 0 && `cargo ${money(x.serviceFee)}`,
  ].filter(Boolean).join(', ');
  const title = isNew ? (count === 0 ? `Precio de ${type.name}` : `Nueva tanda de ${type.name}`) : count > 1 ? `Editar ${batch!.name}` : `Precio de ${type.name}`;
  return (
    <Modal open onClose={close.request} title={title}>
      <form className="flex flex-col gap-5" onSubmit={(e) => void save(e)}>
        {d.remote && <RemoteChangeNotice who={lastChange?.who} onDiscard={d.discard} />}
        {splitting && <Field label="Nombre de la tanda que ya existe" hint={`Se vende primero. Hoy en la web dice “${type.name}”.`}><input className="input" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>}
        {showName && <Field label={splitting ? 'Nombre de la nueva' : `Nombre de la tanda ${position}`}><input id={`bn-${batch?.id ?? 'new'}`} className="input" value={x.name} onChange={(e) => d.set({ name: e.target.value })} /></Field>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Precio" hint={isNew && lastPrice ? `La anterior: ${money(lastPrice)}` : undefined}>
            <PriceInput id={`bp-${batch?.id ?? 'new'}`} label={`Precio de ${x.name || type.name}`} free={x.free} price={x.price} onPrice={(price) => d.set({ price })} onFree={(free) => d.set({ free, ...(free && isNew ? { maxPerDni: 1 } : {}) })} />
          </Field>
          <Field label={table ? 'Cuántas mesas hay' : 'Cupo'} hint={table && minQuota <= 1 ? 'Varias iguales con el mismo nombre. El máximo por persona se cambia en Editar entrada.' : minQuota > 1 ? `Mínimo ${minQuota}: lo ya vendido o reservado.` : 'Cuántas se venden en esta tanda.'}>
            <Stepper id={`bq-${batch?.id ?? 'new'}`} label="cupo" min={minQuota} value={x.quota} onChange={(quota) => d.set({ quota })} />
          </Field>
        </div>
        <Field label="Descripción en la web (opcional)" clear={x.description ? () => d.set({ description: '' }) : undefined}><input className="input" value={x.description} onChange={(e) => d.set({ description: e.target.value })} placeholder="Ej. Ingreso hasta las 02:30" /></Field>

        <Advanced summary={advSummary} open={barMode === 'custom'}>
          <Choice name={`bc-mode-${batch?.id ?? 'new'}`} label="Consumo de esta tanda" value={barMode} columns={3} onChange={(mode) => { setBarMode(mode); d.set({ barCredit: mode === 'inherit' ? null : mode === 'none' ? 0 : (x.barCredit && x.barCredit > 0 ? x.barCredit : type.barCredit || 0) }); }}
            options={[{ value: 'inherit', label: 'El de la entrada', detail: type.barCredit > 0 ? money(type.barCredit) : 'Sin consumo' }, { value: 'none', label: 'Sin consumo' }, { value: 'custom', label: 'Uno propio' }]} />
          {barMode === 'custom' && <Field label="Consumo propio por unidad"><MoneyInput id={`bc-${batch?.id ?? 'new'}`} aria-label="Consumo propio por unidad" className="input num" value={x.barCredit && x.barCredit > 0 ? x.barCredit : ''} onChange={(e) => d.set({ barCredit: Number(e.target.value) })} /></Field>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hora límite de ingreso" hint="Ej. 02:30. Vacío: entra toda la noche." clear={x.entryUntil ? () => d.set({ entryUntil: '' }) : undefined}>
              <input className="input num" type="time" value={x.entryUntil} onChange={(e) => d.set({ entryUntil: e.target.value.trim() })} />
            </Field>
            {!x.free && <Field label="Cargo de servicio" hint="Lo paga el comprador. 0: lo absorben ustedes."><MoneyInput className="input num" value={x.serviceFee} onChange={(e) => d.set({ serviceFee: Number(e.target.value) })} /></Field>}
            {x.free && <Field label="Tope por DNI" hint="En tandas gratis: cuántas puede sacar cada persona.">
              <Stepper label="tope por DNI" min={1} max={20} value={x.maxPerDni ?? 1} onChange={(maxPerDni) => d.set({ maxPerDni })} />
            </Field>}
          </div>
        </Advanced>
        {lastChange && <p className="text-[13px] text-muted">Último cambio: {lastChange.who} · {dateTime(lastChange.at)}</p>}
        <SheetFooter asking={close.asking} keep={close.keep} discard={onDone} busy={busy} saveLabel={isNew ? 'Agregar tanda' : 'Guardar'} disabled={!isNew && !d.dirty}
          extra={batch && count > 1 && batch.sold + batch.reserved === 0
            ? <DeleteBatch batch={batch} onDone={onDone} />
            : <Button type="button" variant="ghost" onClick={close.request}>Cancelar</Button>} />
      </form>
    </Modal>
  );
}

function DeleteBatch({ batch, onDone }: { batch: Batch; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Button type="button" variant={sure ? 'danger' : 'ghost'} loading={busy} onClick={async () => {
      if (!sure) { setSure(true); return; }
      setBusy(true);
      const ok = report(await api.deleteBatch(batch.id), `${batch.name} borrada`);
      setBusy(false);
      if (ok) onDone();
    }}>{sure ? 'Tocá de nuevo para borrar' : 'Borrar tanda'}</Button>
  );
}

// ─── Nueva entrada (con modelos) ─────────────────────────────────────────────

type Preset = 'general' | 'mesa' | 'voucher' | 'gratis' | 'otra';
const PRESETS: { id: Preset; label: string; detail: string; icon: 'ticket' | 'users' | 'star' | 'gift' | 'plus' }[] = [
  { id: 'general', label: 'Entrada general con tandas', detail: 'El precio sube a medida que se vende.', icon: 'ticket' },
  { id: 'mesa', label: 'Mesa', detail: 'Única, con su nombre, para un grupo.', icon: 'users' },
  { id: 'voucher', label: 'Voucher VIP', detail: 'Para un grupo, con consumo en la barra.', icon: 'star' },
  { id: 'gratis', label: 'QR gratis', detail: 'Sin cobro, con hora límite, 1 por persona.', icon: 'gift' },
  { id: 'otra', label: 'Otra', detail: 'Elegís todo vos.', icon: 'plus' },
];

interface Row { key: number; name: string; price: number; quota: number }
const rowsFor = (p: Preset): Row[] => p === 'general'
  ? [{ key: 1, name: 'Tanda 1', price: 10000, quota: 100 }, { key: 2, name: 'Tanda 2', price: 12000, quota: 100 }, { key: 3, name: 'Tanda 3', price: 15000, quota: 100 }]
  : p === 'voucher' ? [{ key: 1, name: 'Tanda 1', price: 100000, quota: 5 }] : [{ key: 1, name: 'Tanda 1', price: 0, quota: 100 }];

const START = {
  general: { name: 'General', kind: 'general' as TicketKind, people: 1, max: 10, credit: 0, sector: 'comun' as 'comun' | 'vip', vip: false },
  mesa: { name: '', kind: 'mesa' as TicketKind, people: 6, max: 1, credit: 0, sector: 'vip' as 'comun' | 'vip', vip: true },
  voucher: { name: 'Voucher VIP', kind: 'vip' as TicketKind, people: 5, max: 2, credit: 0, sector: 'vip' as 'comun' | 'vip', vip: true },
  gratis: { name: 'QR gratis', kind: 'general' as TicketKind, people: 1, max: 1, credit: 0, sector: 'comun' as 'comun' | 'vip', vip: false },
  otra: { name: '', kind: 'general' as TicketKind, people: 1, max: 10, credit: 0, sector: 'comun' as 'comun' | 'vip', vip: false },
};

export function NewEntrySheet({ onDone }: { onDone: () => void }) {
  const [preset, setPreset] = useState<Preset | null>(null);
  const [f, setF] = useState({ ...START.general, entryUntil: '02:30', freeQuota: 100, tablePrice: 0, tableQty: 1 });
  const [rows, setRows] = useState<Row[]>(rowsFor('general'));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const touched = preset !== null;
  function pick(p: Preset) {
    setPreset(p);
    setF({ ...START[p], entryUntil: '02:30', freeQuota: 100, tablePrice: 0, tableQty: 1 });
    setRows(rowsFor(p));
  }
  const request = () => { if (touched && !asking) setAsking(true); else onDone(); };
  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  function addRow() {
    setRows((rs) => {
      const lastRow = rs.at(-1);
      const price = lastRow?.price ? Math.round((lastRow.price * 1.2) / 500) * 500 : 0;
      return [...rs, { key: Math.max(0, ...rs.map((r) => r.key)) + 1, name: `Tanda ${rs.length + 1}`, price, quota: lastRow?.quota ?? 100 }];
    });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.tt-new-rows li:last-child input')?.focus());
  }
  const isTable = f.kind === 'mesa';
  const isFree = preset === 'gratis';
  async function create(e: Submit) {
    e.preventDefault();
    const name = f.name.trim();
    if (!name) { report({ ok: false, error: isTable ? 'Ponele el nombre de la mesa (ej. GASOLINA).' : 'El nombre de la entrada es obligatorio.' }, ''); return; }
    if (isTable && f.people < 2) { report({ ok: false, error: 'Una mesa debe tener al menos 2 personas.' }, ''); return; }
    if (isFree && f.entryUntil && !HHMM.test(f.entryUntil)) { report({ ok: false, error: 'La hora límite va como 02:30.' }, ''); return; }
    const list = isTable ? [{ name, price: f.tablePrice, quota: f.tableQty, free: false }]
      : isFree ? [{ name, price: 0, quota: f.freeQuota, free: true }]
      : rows.map((r, i) => ({ name: rows.length === 1 ? name : (r.name.trim() || `Tanda ${i + 1}`), price: r.price, quota: r.quota, free: false }));
    for (const r of list) {
      if (!r.free && !(r.price > 0)) { report({ ok: false, error: list.length > 1 ? `Ponele precio a ${r.name}.` : 'Ingresá un precio mayor a 0.' }, ''); return; }
      if (!Number.isInteger(r.quota) || r.quota < 1) { report({ ok: false, error: `El cupo de ${r.name} debe ser al menos 1.` }, ''); return; }
    }
    setBusy(true);
    const [first, ...rest] = list;
    const res = await api.createTicketType(
      { name, kind: f.kind, description: '', peoplePerUnit: f.people, barCredit: f.credit, maxPerOrder: f.max },
      { name: first!.name, description: '', price: first!.price, quota: first!.quota, serviceFee: 0, free: first!.free, ...(first!.free ? { maxPerDni: 1 } : {}) },
    );
    if (!report(res, '')) { setBusy(false); return; }
    // La entrada ya existe: el resto (más tandas, sector, hora límite) se agrega en orden con las mismas funciones de siempre.
    const created = remoteStore.get().ticketTypes.find((t) => t.name === name && !t.archivedAt);
    const problems: string[] = [];
    if (created) {
      for (const r of rest) {
        const rr = await api.createBatch(created.id, { name: r.name, description: '', price: r.price, quota: r.quota, serviceFee: 0, free: false });
        if (!rr.ok) problems.push(`${r.name}: ${rr.error}`);
      }
      const extras: Partial<TicketType> = {};
      if (f.sector !== 'comun') extras.sector = f.sector;
      if (f.vip) extras.vip = true;
      if (Object.keys(extras).length) { const r = await api.updateTicketType(created.id, extras); if (!r.ok) problems.push(r.error); }
      if (isFree && f.entryUntil) {
        const b = remoteStore.get().batches.find((x) => x.ticketTypeId === created.id);
        if (b) { const r = await api.updateBatch(b.id, { entryUntil: f.entryUntil }); if (!r.ok) problems.push(r.error); }
      }
    }
    setBusy(false);
    if (problems.length) report({ ok: false, error: `${name} se creó, pero faltó: ${problems.join(' · ')}. Completalo desde su tarjeta.` }, '');
    else report({ ok: true }, list.length > 1 ? `${name} creada con ${list.length} tandas` : `${name} creada`);
    onDone();
  }
  return (
    <Modal open onClose={request} title={preset ? PRESETS.find((p) => p.id === preset)!.label : 'Nueva entrada'}>
      {!preset ? (
        <div className="flex flex-col gap-3">
          <p className="text-[15px] text-muted">¿Qué querés vender? Después podés cambiar todo.</p>
          <ul className="tt-presets" aria-label="Modelos de entrada">
            {PRESETS.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p.id)}>
                  <Icon name={p.icon} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{p.label}</span>
                    <span className="block text-[13px] text-muted">{p.detail}</span>
                  </span>
                  <Icon name="chevron" size={16} className="text-faint" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form className="flex flex-col gap-5" onSubmit={(e) => void create(e)}>
          {preset === 'otra' && <Choice name="nt-kind" label="Tipo" value={f.kind} onChange={(kind) => setF({ ...f, kind, people: kind === 'mesa' ? 6 : f.people, max: kind === 'mesa' ? 1 : f.max })}
            options={KINDS.map((k) => ({ value: k.value, label: k.label, detail: k.hint }))} />}
          <Field label={isTable ? 'Nombre de la mesa' : 'Nombre en la web'}>
            <input id="nt-name" autoFocus={isTable || preset === 'otra'} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={isTable ? 'Ej. GASOLINA' : 'General'} />
          </Field>

          {isTable && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Personas"><Stepper id="nt-people" label="personas" min={2} max={100} value={f.people} onChange={(people) => setF({ ...f, people })} /></Field>
            <Field label="Cuántas mesas hay" hint="Si son varias iguales, ponelas juntas con el mismo nombre."><Stepper id="nt-qty" label="mesas" min={1} max={200} value={f.tableQty} onChange={(tableQty) => setF({ ...f, tableQty, max: Math.min(f.max, tableQty) })} /></Field>
            {f.tableQty > 1 && <Field label="Máximo por persona" hint="Cuántas de estas mesas puede sacar cada persona."><Stepper id="nt-max-table" label="máximo por persona" min={1} max={f.tableQty} value={f.max} onChange={(max) => setF({ ...f, max })} /></Field>}
            <Field label="Precio de la mesa"><MoneyInput id="nt-price" aria-label="Precio de la mesa" className="input num" value={f.tablePrice || ''} placeholder="200.000" onChange={(e) => setF({ ...f, tablePrice: Number(e.target.value) })} /></Field>
            <Field label="Consumo incluido" hint="Saldo para la barra, para toda la mesa." className="sm:col-span-2"><MoneyInput id="nt-credit" className="input num" value={f.credit} onChange={(e) => setF({ ...f, credit: Number(e.target.value) })} /></Field>
          </div>}

          {isFree && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cupo"><Stepper id="nt-quota" label="cupo" min={1} value={f.freeQuota} onChange={(freeQuota) => setF({ ...f, freeQuota })} /></Field>
            <Field label="Hora límite de ingreso" hint="Ej. 02:30. Vacío: toda la noche."><input id="nt-until" className="input num" type="time" value={f.entryUntil} onChange={(e) => setF({ ...f, entryUntil: e.target.value })} /></Field>
            <p className="text-[13px] text-muted sm:col-span-2">Una por persona (por DNI), y hace falta cuenta para sacarla.</p>
          </div>}

          {!isTable && !isFree && <>
            <div className="grid gap-4 sm:grid-cols-2">
              {(f.kind !== 'general' || preset === 'voucher') && <Field label="Personas por unidad"><Stepper id="nt-people" label="personas por unidad" min={1} max={100} value={f.people} onChange={(people) => setF({ ...f, people })} /></Field>}
              <Field label="Máximo por compra"><Stepper id="nt-max" label="máximo por compra" min={1} max={100} value={f.max} onChange={(max) => setF({ ...f, max })} /></Field>
              <Field label="Consumo incluido" hint="Por unidad. Cada tanda puede cambiarlo después."><MoneyInput id="nt-credit" className="input num" value={f.credit} onChange={(e) => setF({ ...f, credit: Number(e.target.value) })} /></Field>
            </div>
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-1 text-sm font-medium text-ink/90">{rows.length > 1 ? 'Tandas, en el orden en que se venden' : 'Precio y cupo'}</legend>
              <ol className="tt-new-rows">
                {rows.map((r, i) => (
                  <li key={r.key}>
                    {rows.length > 1 && <input aria-label={`Nombre de la tanda ${i + 1}`} className="input tt-new-name" value={r.name} onChange={(e) => setRow(r.key, { name: e.target.value })} />}
                    <MoneyInput aria-label={rows.length > 1 ? `Precio de la tanda ${i + 1}` : 'Precio'} className="input num tt-new-price" value={r.price || ''} placeholder="Precio" onChange={(e) => setRow(r.key, { price: Number(e.target.value) })} />
                    <label className="tt-new-quota"><span className="sr-only">{rows.length > 1 ? `Cupo de la tanda ${i + 1}` : 'Cupo'}</span>
                      <input className="input num" inputMode="numeric" value={r.quota || ''} placeholder="Cupo" onChange={(e) => setRow(r.key, { quota: Number(e.target.value.replace(/\D/g, '')) })} />
                      <span aria-hidden className="tt-new-unit">lugares</span>
                    </label>
                    {rows.length > 1 && <button type="button" className="tt-new-remove" aria-label={`Quitar ${r.name || `la tanda ${i + 1}`}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Icon name="close" size={16} /></button>}
                  </li>
                ))}
              </ol>
              <Button type="button" size="sm" variant="ghost" className="self-start" onClick={addRow}><Icon name="plus" size={16} /> Agregar tanda</Button>
              {rows.length > 1 && <p className="text-[13px] text-muted">Se vende una por vez: cuando se agota la primera, sigue la próxima sola.</p>}
            </fieldset>
          </>}

          {(isTable || preset === 'voucher') && <p className="rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3 text-[14px] text-muted">Va al sector VIP con sello VIP en la puerta. Se cambia después en Editar entrada → Avanzado.</p>}

          <div className="tt-sheet-footer">
            {asking ? (
              <div role="alert" className="flex flex-wrap items-center gap-2">
                <p className="mr-auto text-[15px] font-semibold">¿Descartar la entrada nueva?</p>
                <Button type="button" variant="ghost" onClick={() => setAsking(false)}>Seguir editando</Button>
                <Button type="button" variant="danger" onClick={onDone}>Descartar</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" onClick={() => setPreset(null)}>Volver</Button>
                <Button type="submit" variant="primary" loading={busy} className="ml-auto min-w-32">Crear</Button>
              </div>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
