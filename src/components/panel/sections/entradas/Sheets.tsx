import { useState, type ReactNode } from 'react';
import { api } from '@/lib/data';
import { select } from '@/lib/data/client';
import { dateTime, fromArInput, money, toArInput } from '@/lib/domain/money';
import type { Batch, TicketKind, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Choice, Field, Modal, Stepper, ToggleRow } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { TICKET_CARD_ICONS, TicketCardIcon } from '@/components/ui/TicketCardIcon';
import { report } from '@/components/ui/toast';
import { RemoteChangeNotice, useDraft, useLastChange } from '../../useDraft';
import { HHMM, KINDS, type Submit } from './NewEntrySheet';
import { isExtra } from '@/lib/domain/extras';
import { EXTRA_KINDS, EXTRA_TEXT } from '@/lib/domain/extraText';




/**
 * Cerrar una hoja con cambios sin guardar pide confirmar, sin abrir otra ventana encima:
 * el pie de la hoja pasa a preguntar "¿Descartar los cambios?".
 */
export function useGuardedClose(dirty: boolean, onDone: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    asking,
    request: () => { if (dirty) setAsking(true); else onDone(); },
    keep: () => setAsking(false),
  };
}

export function SheetFooter({ asking, keep, discard, busy, saveLabel, disabled, extra }: { asking: boolean; keep: () => void; discard: () => void; busy: boolean; saveLabel: string; disabled?: boolean; extra?: ReactNode }) {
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
    allowDeposit: !!type.allowDeposit, extraKind: type.extraKind ?? null,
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
  const extra = f.sector === 'extra';
  const advSummary = [extra ? 'Un QR para todos' : f.sector === 'vip' ? 'Sector VIP' : 'Sala común', f.vip && 'sello VIP', f.barCredit > 0 && `consumo ${money(f.barCredit)}`, f.commissionPct != null && `comisión ${f.commissionPct} %`, f.allowDeposit && 'con seña'].filter(Boolean).join(', ');
  return (
    <Modal open onClose={close.request} title={`Editar ${type.name}`}>
      <form className="flex flex-col gap-5" onSubmit={(e) => void save(e)}>
        {d.remote && <RemoteChangeNotice who={last?.who} onDiscard={d.discard} />}
        <Field label="Nombre en la web"><input id={`tt-name-${type.id}`} className="input" value={f.name} onChange={(e) => d.set({ name: e.target.value })} /></Field>
        {extra && <Choice name={`tt-extra-${type.id}`} label="Dónde se controla" value={f.extraKind ?? 'retiro'} onChange={(extraKind) => { if (nothingSold) d.set({ extraKind }); }}
          options={EXTRA_KINDS.map((k) => ({ value: k, label: EXTRA_TEXT[k].label }))} hint={nothingSold ? 'No es una entrada: no pasa en la puerta, no ocupa lugar en la fiesta y no suma para los premios.' : 'Ya tiene ventas: no se puede cambiar.'} />}
        {!extra && <Choice name={`tt-kind-${type.id}`} label="Tipo" value={f.kind} onChange={(kind) => d.set({ kind })}
          options={[...(f.kind === 'barra' ? [{ value: 'barra' as TicketKind, label: 'Con saldo', detail: 'Tipo viejo' }] : []), ...KINDS.map((k) => ({ value: k.value, label: k.label, detail: k.hint }))]} />}
        <div className="grid gap-4 sm:grid-cols-2">
          {groupKind && people}
          <Field label="Máximo por compra" hint="Sumando todas las compras del mismo DNI.">
            <Stepper id={`tt-max-${type.id}`} label="máximo por compra" min={1} max={100} value={f.maxPerOrder} onChange={(maxPerOrder) => d.set({ maxPerOrder })} />
          </Field>
        </div>
        <ToggleRow label={extra ? 'Se vende suelto' : 'Se vende'} detail={extra ? (f.sellable ? (batches.some((b) => b.free) ? 'Es gratis: cualquiera se puede llevar uno sin pagar ni comprar entrada.' : 'Cualquiera lo puede sumar a su compra.') : 'Solo viene con las entradas que lo llevan.') : f.sellable ? 'Aparece para comprar y en los links de venta.' : 'Solo se regala desde Beneficios.'} checked={f.sellable} onChange={(sellable) => d.set({ sellable })} />

        <Advanced summary={advSummary} open={f.allowDeposit || f.commissionPct != null}>
          {!groupKind && !extra && people}
          {!extra && <Choice name={`tt-sector-${type.id}`} label="Sector" value={f.sector} onChange={(sector) => d.set({ sector })}
            hint={'Cuenta para el tope de lugares de ese sector y la web la muestra en esa sección.'}
            options={[{ value: 'comun', label: 'Sala común' }, { value: 'vip', label: 'VIP' }]} />}
          {!extra && <ToggleRow label="Sello VIP en la puerta" detail="Al escanear su QR, la puerta muestra el sello VIP para dejarlo pasar al sector." checked={f.vip} onChange={(vip) => d.set({ vip })} />}
          <ToggleRow label="Un QR para todo el grupo" detail={extra ? 'Varios juntos van en un solo QR.' : 'Una compra de varias personas entra con un solo QR.'} checked={f.groupPass} onChange={(groupPass) => d.set({ groupPass })} />
          {(f.kind === 'mesa' || f.kind === 'vip') && (
            <Choice name={`tt-pay-${type.id}`} label="Forma de pago" value={f.allowDeposit ? 'sena' : 'completo'} onChange={(v) => d.set({ allowDeposit: v === 'sena' })}
              options={[
                { value: 'completo', label: 'Pago completo', detail: 'Se cobra todo al comprar.' },
                { value: 'sena', label: 'Con seña', detail: 'En los links de venta se puede cobrar una parte y el resto después.' },
              ]}
              hint={!f.allowDeposit && type.allowDeposit ? 'Los links con seña que ya mandaron dejan de servir: el comprador tiene que pedir uno nuevo.' : undefined} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {!extra && <><Field label="Consumo por defecto" hint="Lo usan las tandas que no tienen uno propio."><MoneyInput id={`tt-credit-${type.id}`} className="input num" value={f.barCredit} onChange={(e) => d.set({ barCredit: Number(e.target.value) })} /></Field>
            <Field label="Comisión de la pública (%)" hint="Mesas y vouchers: 10. Vacío: cuenta solo para objetivos.">
              <input id={`tt-pct-${type.id}`} className="input num" inputMode="decimal" type="number" min={0} max={100} step={0.5} value={f.commissionPct ?? ''} onChange={(e) => d.set({ commissionPct: e.target.value === '' ? null : Number(e.target.value) })} />
            </Field></>}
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
    barCredit: batch.barCredit ?? null as number | null, entryUntil: batch.entryUntil ?? '', closesAt: toArInput(batch.closesAt), maxPerDni: batch.maxPerDni ?? null as number | null,
  } : {
    name: count === 0 ? type.name : `Tanda ${count + 1}`, description: '', price: lastPrice ? Math.round((lastPrice * 1.2) / 500) * 500 : 0, quota: table ? 1 : 100, serviceFee: 0, free: false,
    barCredit: null as number | null, entryUntil: '', closesAt: '', maxPerDni: null as number | null,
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
      if ('closesAt' in ch) ch.closesAt = fromArInput(x.closesAt);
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
    if (x.closesAt) extra.closesAt = fromArInput(x.closesAt);
    if (ok && res.ok && Object.keys(extra).length) ok = report(await api.updateBatch(res.value.id, extra), '') || ok;
    setBusy(false);
    if (ok) onDone();
  }
  const advSummary = [
    barMode === 'inherit' ? (type.barCredit > 0 ? `consumo de la entrada (${money(type.barCredit)})` : 'sin consumo') : barMode === 'none' ? 'sin consumo' : `consumo ${money(x.barCredit ?? 0)}`,
    !isExtra(type) && x.closesAt && `se vende hasta ${dateTime(fromArInput(x.closesAt)!)}`,
    x.entryUntil && `entra hasta las ${x.entryUntil}`,
    !x.free && x.serviceFee > 0 && `cargo ${money(x.serviceFee)}`,
  ].filter(Boolean).join(', ');
  const closes = <Field label="Se vende hasta" hint={type.extraKind === 'bus' ? 'Hora argentina. Poné una hora antes de que salga: después nadie más lo puede comprar.' : 'Hora argentina. Vacío: hasta que termine la fiesta.'} clear={x.closesAt ? () => d.set({ closesAt: '' }) : undefined}>
    <input id={`bx-${batch?.id ?? 'new'}`} className="input num" type="datetime-local" value={x.closesAt} onChange={(e) => d.set({ closesAt: e.target.value })} />
  </Field>;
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
          <Field label={table ? 'Cuántas mesas hay' : 'Cupo'} hint={table && minQuota <= 1 ? 'Varias iguales con el mismo nombre. El máximo por persona se cambia en Editar entrada.' : minQuota > 1 ? `Mínimo ${minQuota}: lo ya vendido, reservado o guardado para premios.` : 'Cuántas se venden en esta tanda.'}>
            <Stepper id={`bq-${batch?.id ?? 'new'}`} label="cupo" min={minQuota} value={x.quota} onChange={(quota) => d.set({ quota })} />
          </Field>
        </div>
        {isExtra(type) && closes}
        <Field label="Descripción en la web (opcional)" clear={x.description ? () => d.set({ description: '' }) : undefined}><input className="input" value={x.description} onChange={(e) => d.set({ description: e.target.value })} placeholder="Ej. Ingreso hasta las 02:30" /></Field>

        <Advanced summary={advSummary} open={barMode === 'custom'}>
          <Choice name={`bc-mode-${batch?.id ?? 'new'}`} label="Consumo de esta tanda" value={barMode} columns={3} onChange={(mode) => { setBarMode(mode); d.set({ barCredit: mode === 'inherit' ? null : mode === 'none' ? 0 : (x.barCredit && x.barCredit > 0 ? x.barCredit : type.barCredit || 0) }); }}
            options={[{ value: 'inherit', label: 'El de la entrada', detail: type.barCredit > 0 ? money(type.barCredit) : 'Sin consumo' }, { value: 'none', label: 'Sin consumo' }, { value: 'custom', label: 'Uno propio' }]} />
          {barMode === 'custom' && <Field label="Consumo propio por unidad"><MoneyInput id={`bc-${batch?.id ?? 'new'}`} aria-label="Consumo propio por unidad" className="input num" value={x.barCredit && x.barCredit > 0 ? x.barCredit : ''} onChange={(e) => d.set({ barCredit: Number(e.target.value) })} /></Field>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hora límite de ingreso" hint="Ej. 02:30. Vacío: entra toda la noche." clear={x.entryUntil ? () => d.set({ entryUntil: '' }) : undefined}>
              <input className="input num" type="time" value={x.entryUntil} onChange={(e) => d.set({ entryUntil: e.target.value.trim() })} />
            </Field>
            {!isExtra(type) && closes}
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
