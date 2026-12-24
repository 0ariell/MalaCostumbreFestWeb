import { EXTRA_KINDS, EXTRA_TEXT } from '@/lib/domain/extraText';
import { PLACE_TEXT } from '@/lib/door/offline';
import { useState } from 'react';
import { api } from '@/lib/data';
import { select } from '@/lib/data/client';
import { fromArInput } from '@/lib/domain/money';
import type { ExtraKind, TicketKind, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Choice, Field, Modal, Stepper, ToggleRow } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { report } from '@/components/ui/toast';

/** Lo único que se usa del envío de un formulario. */
export type Submit = { preventDefault(): void };
/** Tipos de entrada, con las palabras que usa el dueño. "Con saldo" queda solo para entradas viejas. */
export const KINDS: { value: TicketKind; label: string; hint: string }[] = [
  { value: 'general', label: 'General', hint: 'Cada unidad es una entrada.' },
  { value: 'vip', label: 'Voucher', hint: 'Una compra con beneficios; admite seña.' },
  { value: 'mesa', label: 'Mesa', hint: 'Única, con su nombre; entra un grupo.' },
];
export const HHMM = /^[0-2]\d:[0-5]\d$/;
export type Preset = 'general' | 'mesa' | 'voucher' | 'gratis' | 'adicional' | 'otra';
export const PRESETS: { id: Preset; label: string; detail: string; icon: 'ticket' | 'users' | 'star' | 'gift' | 'edit' | 'plus' }[] = [
  { id: 'general', label: 'Entrada general con tandas', detail: 'El precio sube a medida que se vende.', icon: 'ticket' },
  { id: 'mesa', label: 'Mesa', detail: 'Única, con su nombre, para un grupo.', icon: 'users' },
  { id: 'voucher', label: 'Voucher VIP', detail: 'Para un grupo, con consumo en la barra.', icon: 'star' },
  { id: 'gratis', label: 'QR gratis', detail: 'Sin cobro, con hora límite, 1 por persona.', icon: 'gift' },
  { id: 'adicional', label: 'Adicional', detail: 'Vaso, remera, bus, estacionamiento: no es una entrada.', icon: 'plus' },
  { id: 'otra', label: 'Otra', detail: 'Elegís todo vos.', icon: 'edit' },
];
export interface Row { key: number; name: string; price: number; quota: number }
export const rowsFor = (p: Preset): Row[] => p === 'general'
  ? [{ key: 1, name: 'Tanda 1', price: 10000, quota: 100 }, { key: 2, name: 'Tanda 2', price: 12000, quota: 100 }, { key: 3, name: 'Tanda 3', price: 15000, quota: 100 }]
  : p === 'voucher' ? [{ key: 1, name: 'Tanda 1', price: 100000, quota: 5 }] : [{ key: 1, name: 'Tanda 1', price: 0, quota: 100 }];
type Sector = NonNullable<TicketType['sector']>;
export const START: Record<Exclude<Preset, 'adicional'>, { name: string; kind: TicketKind; people: number; max: number; credit: number; sector: Sector; vip: boolean }> = {
  general: { name: 'General', kind: 'general' as TicketKind, people: 1, max: 10, credit: 0, sector: 'comun' as Sector, vip: false },
  mesa: { name: '', kind: 'mesa' as TicketKind, people: 6, max: 1, credit: 0, sector: 'vip' as Sector, vip: true },
  voucher: { name: 'Voucher VIP', kind: 'vip' as TicketKind, people: 5, max: 2, credit: 0, sector: 'vip' as Sector, vip: true },
  gratis: { name: 'QR gratis', kind: 'general' as TicketKind, people: 1, max: 1, credit: 0, sector: 'comun' as Sector, vip: false },
  otra: { name: '', kind: 'general' as TicketKind, people: 1, max: 10, credit: 0, sector: 'comun' as Sector, vip: false },
};
/** `extra`: abre directo en el alta de un adicional (desde "Adicionales que lleva"). */
export function NewEntrySheet({ onDone, extra = false }: { onDone: () => void; extra?: boolean }) {
  const [preset, setPreset] = useState<Preset | null>(extra ? 'adicional' : null);
  const [f, setF] = useState({ ...START.general, entryUntil: '02:30', freeQuota: 100, tablePrice: 0, tableQty: 1 });
  const [rows, setRows] = useState<Row[]>(rowsFor('general'));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const touched = preset !== null;
  function pick(p: Preset) {
    setPreset(p);
    if (p === 'adicional') return;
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
    const created = res.ok ? res.value : null;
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
        const first = await select<{ id: string }>('batches', `select=id&ticket_type_id=eq.${created.id}&order=sort_order.asc,id.asc`, { size: 1 });
        const b = first.ok ? first.value.rows[0] : undefined;
        if (!first.ok) problems.push(first.error);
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
      ) : preset === 'adicional' ? <NewExtraForm onDone={onDone} onBack={extra ? undefined : () => setPreset(null)} /> : (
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

/** Alta de un adicional: qué es, cuánto sale y, si viene en talles o colores, uno por cada uno. */
function NewExtraForm({ onDone, onBack }: { onDone: () => void; onBack?: () => void }) {
  const [x, setX] = useState({ kind: 'retiro' as ExtraKind, name: '', price: 0, quota: 50, max: 10, sellable: true, description: '', variants: '', closesAt: '' });
  const [busy, setBusy] = useState(false);
  const variants = x.kind === 'retiro' ? [...new Set(x.variants.split(',').map((v) => v.trim()).filter(Boolean))] : [];
  const name = x.name.trim();
  async function create(e: Submit) {
    e.preventDefault();
    if (!name) { report({ ok: false, error: 'Ponele un nombre al adicional.' }, ''); return; }
    if (x.sellable && !(x.price > 0)) { report({ ok: false, error: 'Ponele precio, o apagá “Se vende suelto” si solo viene con una entrada.' }, ''); return; }
    setBusy(true);
    // Sin precio solo puede venir incluido: queda gratis y no se vende suelto.
    const ok = report(await api.createExtra({ ...x, name, variants, closesAt: fromArInput(x.closesAt), free: !(x.price > 0) }), variants.length > 1 ? `${name}: ${variants.length} variantes creadas` : `${name} ya está en Adicionales`);
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => void create(e)}>
      <Choice name="nx-kind" label="¿Qué es?" value={x.kind} onChange={(kind) => setX({ ...x, kind })} options={EXTRA_KINDS.map((k) => ({ value: k, label: EXTRA_TEXT[k].label, detail: EXTRA_TEXT[k].detail }))} />
      <Field label="Nombre en la web"><input id="nx-name" autoFocus className="input" value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} placeholder={{ retiro: 'Ej. Vaso y abanico', bus: 'Ej. Bus ida y vuelta', estacionamiento: 'Ej. Estacionamiento' }[x.kind]} /></Field>
      {x.kind === 'retiro' && <Field label="Talles, colores o modelos (opcional)" hint={variants.length > 1 ? `Se crean ${variants.length}: ${variants.map((v) => `${name || '…'} ${v}`).join(', ')}. Cada uno con su stock.` : 'Separados por coma. Ej. S, M, L.'}><input id="nx-variants" className="input" value={x.variants} onChange={(e) => setX({ ...x, variants: e.target.value })} placeholder="S, M, L" /></Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Precio" hint={x.sellable ? undefined : 'Vacío: solo puede ir incluido en una entrada.'}><MoneyInput id="nx-price" aria-label="Precio" className="input num" value={x.price || ''} placeholder="5.000" onChange={(e) => setX({ ...x, price: Number(e.target.value) })} /></Field>
        <Field label={x.kind === 'bus' ? 'Asientos' : x.kind === 'estacionamiento' ? 'Lugares' : variants.length > 1 ? 'Stock de cada uno' : 'Stock'}><Stepper id="nx-quota" label="stock" min={1} value={x.quota} onChange={(quota) => setX({ ...x, quota })} /></Field>
        <Field label="Máximo por compra"><Stepper id="nx-max" label="máximo por compra" min={1} max={100} value={x.max} onChange={(max) => setX({ ...x, max })} /></Field>
        <Field label="Descripción en la web (opcional)"><input id="nx-desc" className="input" value={x.description} onChange={(e) => setX({ ...x, description: e.target.value })} placeholder={x.kind === 'bus' ? 'Ej. Sale 22:00 de la plaza' : 'Ej. Se retira en la barra'} /></Field>
      </div>
      <Field label="Se vende hasta (opcional)" hint={x.kind === 'bus' ? 'Hora argentina. Poné una hora antes de que salga: después nadie más lo puede comprar.' : 'Hora argentina. Vacío: hasta que termine la fiesta.'} clear={x.closesAt ? () => setX({ ...x, closesAt: '' }) : undefined}>
        <input id="nx-closes" className="input num" type="datetime-local" value={x.closesAt} onChange={(e) => setX({ ...x, closesAt: e.target.value })} />
      </Field>
      <ToggleRow label="Se vende suelto" detail={x.sellable ? 'Cualquiera lo puede sumar a su compra.' : 'Solo viene con las entradas que lo llevan.'} checked={x.sellable} onChange={(sellable) => setX({ ...x, sellable })} />
      <p className="rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3 text-[14px] text-muted">Lleva su propio QR: se controla desde Puerta → menú → {PLACE_TEXT[x.kind].control}. No hace entrar a la fiesta ni ocupa lugar. Para que una entrada lo lleve, usá su menú → Adicionales que lleva.</p>
      <div className="tt-sheet-footer"><div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" onClick={onBack ?? onDone}>{onBack ? 'Volver' : 'Cancelar'}</Button>
        <Button type="submit" variant="primary" loading={busy} className="ml-auto min-w-32">Crear</Button>
      </div></div>
    </form>
  );
}
