import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, useDB } from '@/lib/data';
import { batchesOf, batchState, typesSorted, typeState, unitCredit, type TypeState } from '@/lib/domain/batches';
import { money } from '@/lib/domain/money';
import type { Batch, DB, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, Card, EmptyState, Field, Modal, Progress, Switch } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { useConfirm } from '@/components/ui/useConfirm';
import { PageHeader } from './shared';
import { BulkBar, SelectAll, SelectBox, useSelection } from '../Bulk';
import { Segmented } from '../Charts';
import { Menu, type MenuItem } from './entradas/Menu';
import { BatchSheet, NewEntrySheet, TypeSheet } from './entradas/Sheets';
import '@/styles/entradas.css';

/** Lo único que se usa del envío de un formulario. */
type Submit = { preventDefault(): void };

type Confirm = ReturnType<typeof useConfirm>['confirm'];
type Sheet = { kind: 'type'; typeId: string } | { kind: 'batch'; typeId: string; batchId?: string } | { kind: 'outside'; typeId: string } | { kind: 'new' };
type Filter = 'todas' | 'en_venta' | 'agotadas' | 'ocultas' | 'por_fuera';
const FILTER_OF: Partial<Record<TypeState, Filter>> = { en_venta: 'en_venta', agotada: 'agotadas', oculta: 'ocultas', por_fuera: 'por_fuera' };

/**
 * Precios y entradas: una tarjeta por entrada, siempre abierta, con sus tandas a la vista.
 * Lo que más se toca (precio y cupo) se cambia ahí mismo; el resto, en una sola hoja por entrada o por tanda.
 */
export default function Entradas() {
  const db = useDB();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [ordering, setOrdering] = useState(false);
  // Las casillas para elegir varias aparecen solo al pedirlo: el resto del tiempo cada fila queda limpia.
  const [selecting, setSelecting] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [filter, setFilter] = useState<Filter>('todas');
  const sorted = typesSorted(db).filter((t) => !t.archivedAt);
  const archived = db.ticketTypes.filter((t) => !!t.archivedAt);
  const states = new Map(sorted.map((t) => [t.id, typeState(db, t)]));
  const count = (f: Filter) => sorted.filter((t) => FILTER_OF[states.get(t.id)!] === f).length;
  const filtering = sorted.length > 5;
  const active = filtering ? filter : 'todas';
  const shown = sorted.filter((t) => active === 'todas' || FILTER_OF[states.get(t.id)!] === active);
  const sel = useSelection(selecting ? shown.map((t) => t.id) : []);
  const { confirm, dialog } = useConfirm();
  const [bulkBusy, setBulkBusy] = useState(false);
  const picked = shown.filter((t) => sel.has(t.id));
  const close = () => setSheet(null);

  async function bulk(kind: 'mostrar' | 'ocultar' | 'vender' | 'regalar' | 'archivar') {
    const n = picked.length;
    if (kind === 'archivar' && !await confirm({ title: `¿Archivar ${n} ${n === 1 ? 'entrada' : 'entradas'}?`, text: `${picked.map((t) => t.name).join(', ')}. Salen de la venta; lo vendido sigue valiendo y se pueden recuperar.`, ok: 'Archivar', danger: true })) return;
    if (kind === 'ocultar' && !await confirm({ title: `¿Ocultar ${n} en la web?`, text: 'Dejan de verse en la web. Siguen disponibles para links de públicas y premios.', ok: 'Ocultar' })) return;
    setBulkBusy(true);
    const ids = picked.map((t) => t.id);
    const r = kind === 'archivar' ? await api.archiveTicketTypes(ids)
      : await api.updateTicketTypes(ids, kind === 'mostrar' ? { active: true } : kind === 'ocultar' ? { active: false } : { sellable: kind === 'vender' });
    setBulkBusy(false);
    const msg = { mostrar: 'visibles en la web', ocultar: 'ocultas en la web', vender: 'a la venta', regalar: 'solo para regalar', archivar: 'archivadas' }[kind];
    if (report(r, `Listo: ${n} ${n === 1 ? 'entrada' : 'entradas'} ${msg}.`)) sel.clear();
  }

  const headerMenu: MenuItem[] = [
    ...(sorted.length > 1 ? [
      { key: 'ordenar', icon: 'list' as const, label: 'Ordenar', hint: 'Cambiar el orden en que aparecen en la web.', onSelect: () => { setSelecting(false); sel.clear(); setOrdering(true); } },
      { key: 'elegir', icon: 'check' as const, label: 'Seleccionar varias', hint: 'Mostrar, ocultar o archivar varias de una.', onSelect: () => setSelecting(true) },
    ] : []),
    ...(archived.length ? [{ key: 'archivadas', icon: 'history' as const, label: showArchived ? 'Esconder archivadas' : `Ver archivadas (${archived.length})`, hint: 'Las que sacaste de la venta. Se pueden recuperar.', onSelect: () => {
      setShowArchived((v) => !v);
      if (!showArchived) requestAnimationFrame(() => document.getElementById('tt-archivadas')?.scrollIntoView({ block: 'start' }));
    } }] : []),
  ];

  // Las mesas (muchas, de a una) van juntas en un solo bloque compacto, donde aparece la primera.
  const tables = shown.filter((t) => t.kind === 'mesa');
  const firstTable = tables[0]?.id;
  const typeOf = (id: string) => db.ticketTypes.find((t) => t.id === id);
  const sheetType = sheet && sheet.kind !== 'new' ? typeOf(sheet.typeId) : undefined;
  const ctx = { db, confirm, setSheet, selecting, sel };

  return (
    <>
      {/* Cada bloque de la sección arma su propia capa al entrar: el encabezado va arriba para que su menú "⋯" tape lo de abajo. */}
      <div className="relative z-20">
      <PageHeader title="Precios y entradas" description="">
        {!ordering && (selecting
          ? <Button size="sm" variant="primary" onClick={() => { sel.clear(); setSelecting(false); }}><Icon name="check" size={16} /> Listo</Button>
          : <>
            <Button size="sm" variant="primary" onClick={() => setSheet({ kind: 'new' })}><Icon name="plus" size={16} /> Nueva entrada</Button>
            <Menu label="Más opciones de entradas" items={headerMenu} />
          </>)}
      </PageHeader>
      </div>
      <SectorLine db={db} />
      <SaleNote db={db} />
      {filtering && !ordering && (
        <div className="mb-4">
          <Segmented label="Filtrar entradas" value={active} onChange={(v) => { setFilter(v); sel.clear(); }} options={([
            ['todas', 'Todas', sorted.length], ['en_venta', 'En venta', count('en_venta')], ['agotadas', 'Agotadas', count('agotadas')],
            ['ocultas', 'Ocultas', count('ocultas')], ['por_fuera', 'Por fuera', count('por_fuera')],
          ] as const).map(([id, label, n]) => ({ id, label: <>{label} <span className="tt-chip-count">{n}</span></> }))} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        {ordering && <OrderEditor types={sorted} onDone={() => setOrdering(false)} />}
        {!ordering && <>
          {sorted.length === 0 && (
            <EmptyState title="Todavía no hay entradas cargadas" action={<Button variant="primary" onClick={() => setSheet({ kind: 'new' })}><Icon name="plus" size={16} /> Crear la primera entrada</Button>}>
              Empezá por la general con sus tandas. Después sumás mesas, vouchers o un QR gratis.
            </EmptyState>
          )}
          {selecting && <SelectAll sel={sel} noun="entradas" />}
          {sorted.length > 0 && shown.length === 0 && <EmptyState title="No hay entradas con este filtro">Tocá “Todas” para ver el resto.</EmptyState>}
          {shown.map((t) => t.kind === 'mesa'
            ? (t.id === firstTable ? <TableGroup key="mesas" types={tables} ctx={ctx} /> : null)
            : <TypeCard key={t.id} type={t} ctx={ctx} />)}
        </>}
        {showArchived && archived.length > 0 && <Archived types={archived} onHide={() => setShowArchived(false)} />}
      </div>
      <BulkBar sel={sel} noun="entradas">
        <Button size="sm" variant="secondary" className="max-sm:hidden" loading={bulkBusy} onClick={() => bulk('mostrar')}>Mostrar</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('ocultar')}>Ocultar</Button>
        <Button size="sm" variant="secondary" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('vender')}>Vender</Button>
        <Button size="sm" variant="secondary" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('regalar')}>Solo regalar</Button>
        <Button size="sm" variant="danger" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('archivar')}>Archivar</Button>
        {/* En el celular, una sola fila: lo demás va a este menú. */}
        <span className="sm:hidden"><Menu label="Más acciones para las elegidas" items={[
          { key: 'mostrar', icon: 'globe', label: 'Mostrar en la web', onSelect: () => void bulk('mostrar') },
          { key: 'vender', icon: 'ticket', label: 'Vender', hint: 'Aparecen para comprar y en los links.', onSelect: () => void bulk('vender') },
          { key: 'regalar', icon: 'gift', label: 'Solo regalar', hint: 'Solo se regalan desde Beneficios.', onSelect: () => void bulk('regalar') },
          { key: 'archivar', icon: 'ban', label: 'Archivar', danger: true, onSelect: () => void bulk('archivar') },
        ]} /></span>
      </BulkBar>
      {sheet?.kind === 'new' && <NewEntrySheet onDone={close} />}
      {sheet?.kind === 'type' && sheetType && <TypeSheet type={sheetType} batches={batchesOf(db, sheetType.id)} onDone={close} />}
      {sheet?.kind === 'batch' && sheetType && <BatchSheet type={sheetType} batches={batchesOf(db, sheetType.id)} batch={sheet.batchId ? db.batches.find((b) => b.id === sheet.batchId) : undefined} onDone={close} />}
      {sheet?.kind === 'outside' && sheetType && <SoldOutsideSheet type={sheetType} onDone={close} />}
      {dialog}
    </>
  );
}

interface Ctx { db: DB; confirm: Confirm; setSheet: (s: Sheet) => void; selecting: boolean; sel: ReturnType<typeof useSelection> }

/** Plan 14: lugares cargados por sector contra el tope de cada uno, en una línea. Cuentan personas (una mesa de 10 son 10). */
function SectorLine({ db }: { db: DB }) {
  const caps = db.settings.sectorCapacity ?? {};
  const people = (sector: string) => db.ticketTypes.filter((t) => t.active !== false && !t.archivedAt && (t.sector ?? 'comun') === sector)
    .reduce((a, t) => a + batchesOf(db, t.id).reduce((x, b) => x + b.quota, 0) * t.peoplePerUnit, 0);
  const rows = ([['comun', 'Sala común'], ['vip', 'VIP']] as const).map(([k, label]) => ({ k, label, used: people(k), cap: caps[k] }));
  const over = rows.filter((r) => r.cap !== undefined && r.used > r.cap);
  return (
    <section aria-label="Lugares por sector" className="tt-sectors">
      <p>
        <span className="text-muted">Lugares cargados</span>
        {rows.map((r) => (
          <span key={r.k} className={r.cap !== undefined && r.used > r.cap ? 'text-warn-ink' : ''}>
            {r.label} <b className="num">{r.used}</b>{r.cap !== undefined && <span className="num text-muted">/{r.cap}</span>}
          </span>
        ))}
        <a href="/panel/evento">Cambiar topes</a>
      </p>
      {over.length > 0 && <p className="text-warn-ink">Hay más cupos que lugares en {over.map((r) => r.label).join(' y ')}: la venta frena en el tope.</p>}
    </section>
  );
}

/** Si la fecha no está vendiendo, se dice arriba una vez (y las tarjetas no dicen "En venta"). */
function saleWord(db: DB): string | null {
  return { pausada: 'Cerrada', borrador: 'Borrador', finalizado: 'Terminada', agotado: null, en_venta: null }[db.event.status] ?? null;
}
function SaleNote({ db }: { db: DB }) {
  const w = saleWord(db);
  if (!w) return null;
  const text = db.event.status === 'pausada' ? 'La venta está cerrada: la web muestra las entradas pero no deja comprar. Se abre desde Inicio.'
    : db.event.status === 'borrador' ? 'Esta fecha está en borrador: todavía no se ve en la web.' : 'Esta fecha ya terminó.';
  return <p role="status" className="tt-sale-note"><Icon name="alert" size={16} />{text}</p>;
}

function stateChip(s: TypeState, db: DB, table: boolean): { label: string; tone: 'ok' | 'warn' | 'bad' | 'vio' | 'neutral' } {
  const closed = saleWord(db);
  switch (s) {
    case 'en_venta': return closed ? { label: closed, tone: 'warn' } : { label: 'En venta', tone: 'ok' };
    case 'proxima': return { label: 'Próxima', tone: 'vio' };
    case 'agotada': return { label: 'Agotada', tone: 'warn' };
    case 'reservada': return { label: 'Pendiente', tone: 'warn' };
    case 'cerrada': return { label: 'Cerrada', tone: 'warn' };
    case 'oculta': return { label: 'Oculta', tone: 'neutral' };
    case 'por_fuera': return { label: 'Vendida por fuera', tone: 'ok' };
    case 'sin_tandas': return { label: 'Sin precio', tone: 'warn' };
  }
}

function kindChips(t: TicketType, batches: Batch[]) {
  const chips: string[] = [];
  if (t.kind === 'vip') chips.push('Voucher');
  if (batches.length > 0 && batches.every((b) => b.free)) chips.push('Gratis');
  if (t.sellable === false) chips.push('Solo se regala');
  return chips;
}

/** Lo que se hace con una entrada sin abrirla: va en su menú "⋯". */
function typeMenu(t: TicketType, batches: Batch[], ctx: Ctx): MenuItem[] {
  const sold = batches.reduce((a, b) => a + b.sold + b.reserved, 0);
  const items: MenuItem[] = [{ key: 'editar', icon: 'edit', label: 'Editar entrada', hint: 'Nombre, tipo, máximo por compra, sector y más.', onSelect: () => ctx.setSheet({ kind: 'type', typeId: t.id }) }];
  if (t.kind === 'mesa') {
    if (batches[0]) items.push({ key: 'precio', icon: 'coins', label: 'Precio y consumo', hint: 'Precio, consumo, hora límite y cargo.', onSelect: () => ctx.setSheet({ kind: 'batch', typeId: t.id, batchId: batches[0]!.id }) });
    if (t.soldOutside) {
      items.push({ key: 'cobro', icon: 'receipt', label: 'Revisar cobro', hint: 'Anotar cuánto se cobró por fuera.', onSelect: () => { location.href = '/panel/transacciones?seccion=fuera'; } });
      items.push({ key: 'fuera', icon: 'swap', label: 'Volver a ponerla a la venta', hint: 'Vuelve a estar disponible en la web y en el mapa.', onSelect: async () => {
        if (!await ctx.confirm({ title: `¿Volver a poner ${t.name} a la venta?`, text: 'Vuelve a aparecer disponible en la web y en el mapa, y cualquiera la puede comprar.', ok: 'Ponerla a la venta' })) return;
        report(await api.setSoldOutside(t.id, false), `${t.name} está otra vez a la venta.`);
      } });
    } else if (sold === 0) {
      items.push({ key: 'fuera', icon: 'check', label: 'Marcar como vendida por fuera', hint: 'La vendiste en mano o por WhatsApp: deja de estar disponible.', onSelect: () => ctx.setSheet({ kind: 'outside', typeId: t.id }) });
    }
  } else {
    items.push({ key: 'tanda', icon: 'plus', label: batches.length ? 'Agregar tanda' : 'Ponerle precio', hint: batches.length ? 'Otra tanda que se vende después de la última.' : 'Sin precio no se puede vender.', onSelect: () => ctx.setSheet({ kind: 'batch', typeId: t.id }) });
  }
  items.push({ key: 'archivar', icon: 'ban', label: 'Archivar', danger: true, hint: sold ? `Sale de la venta. Sus ${sold} vendidas siguen valiendo.` : 'Sale de la venta. Se puede recuperar.', onSelect: async () => {
    if (!await ctx.confirm({ title: `¿Archivar ${t.name}?`, text: sold ? `Sale de la venta. Sus ${sold} entradas vendidas siguen valiendo y se puede recuperar.` : 'Sale de la venta y libera el nombre. Se puede recuperar desde "Ver archivadas".', ok: 'Archivar', danger: true })) return;
    report(await api.archiveTicketType(t.id), sold ? `${t.name} archivada. Sus ${sold} entradas siguen valiendo.` : `${t.name} archivada.`);
  } });
  return items;
}

function VisibleSwitch({ type }: { type: TicketType }) {
  const [busy, setBusy] = useState(false);
  const on = type.active !== false;
  return <Switch checked={on} busy={busy} on="Visible" off="Oculta"
    label={on ? `${type.name}: visible en la web. Tocá para ocultarla` : `${type.name}: oculta en la web. Tocá para mostrarla`}
    onChange={async (v) => {
      setBusy(true);
      report(await api.updateTicketType(type.id, { active: v }), v ? `${type.name} visible en la web` : `${type.name} oculta en la web. Sigue disponible para links y premios.`);
      setBusy(false);
    }} />;
}

/** Una entrada: cabecera con su estado real y las tandas siempre a la vista. Sin acordeón. */
function TypeCard({ type, ctx }: { type: TicketType; ctx: Ctx }) {
  const { db } = ctx;
  const batches = batchesOf(db, type.id);
  const state = typeState(db, type);
  const chip = stateChip(state, db, false);
  const picked = ctx.sel.has(type.id);
  const selling = state === 'en_venta' && !saleWord(db);
  return (
    <section aria-label={type.name} className="panel-ticket-card tt-card" data-picked={picked || undefined}>
      <header className="tt-card-head">
        {ctx.selecting && <SelectBox checked={picked} onChange={() => ctx.sel.toggle(type.id)} label={`Seleccionar ${type.name}`} />}
        <div className="min-w-0 flex-1">
          <h2 className="tt-card-title">{type.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={chip.tone}>{chip.label}</Badge>
            {(type.sector ?? 'comun') === 'vip' && <Badge tone="vio">Sector VIP</Badge>}
            {kindChips(type, batches).map((c) => <Badge key={c}>{c}</Badge>)}
          </div>
        </div>
        <div className="tt-card-actions">
          <VisibleSwitch type={type} />
          <Menu label={`Opciones de ${type.name}`} items={typeMenu(type, batches, ctx)} />
        </div>
      </header>
      {batches.length > 0 ? (
        <ul className="tt-rows" aria-label={`Tandas de ${type.name}`}>
          {batches.map((b) => <BatchRow key={b.id} type={type} batch={b} state={batchState(db, b)} solo={batches.length === 1} selling={selling} collected={collectedOf(db, b.id)} onEdit={() => ctx.setSheet({ kind: 'batch', typeId: type.id, batchId: b.id })} />)}
        </ul>
      ) : (
        <div className="tt-empty-row">
          <p>Sin precio todavía: no se puede vender.</p>
          <Button size="sm" variant="secondary" onClick={() => ctx.setSheet({ kind: 'batch', typeId: type.id })}>Ponerle precio</Button>
        </div>
      )}
    </section>
  );
}

/** Lo realmente cobrado de una tanda: sale de las compras pagadas, no de vendidas × precio (hay regalos y premios). */
function collectedOf(db: DB, batchId: string) {
  return db.orders.filter((o) => o.status === 'pagada').reduce((a, o) => a + o.items.filter((i) => i.batchId === batchId).reduce((x, i) => x + i.quantity * i.unitPrice, 0), 0);
}

const BATCH_WORD = { activa: 'En venta', agotada: 'Agotada', proxima: 'Próxima', cerrada: 'Cerrada' } as const;

/**
 * Una tanda en una fila: nombre (si hay varias) y estado, precio grande y vendidas/cupo con su barra.
 * Tocar el precio o el cupo abre ahí mismo un editor chico. El lápiz abre la hoja con todo.
 */
function BatchRow({ type, batch, state, solo, selling, collected, onEdit }: { type: TicketType; batch: Batch; state: ReturnType<typeof batchState>; solo: boolean; selling: boolean; collected: number; onEdit: () => void }) {
  const [editing, setEditing] = useState<'price' | 'quota' | null>(null);
  const priceBtn = useRef<HTMLButtonElement>(null);
  const quotaBtn = useRef<HTMLButtonElement>(null);
  const name = solo ? type.name : batch.name;
  const live = state === 'activa';
  const word = BATCH_WORD[state];
  const tone = live ? (selling ? 'ok' : 'neutral') : state === 'proxima' ? 'vio' : 'neutral';
  const credit = unitCredit(type, batch);
  const rules = [credit > 0 && `${money(credit)} de consumo`, batch.entryUntil && `entra hasta las ${batch.entryUntil}`].filter(Boolean).join(' · ');
  function done(focus: 'price' | 'quota') { setEditing(null); requestAnimationFrame(() => (focus === 'price' ? priceBtn : quotaBtn).current?.focus()); }
  return (
    <li className="tt-row" data-live={live || undefined}>
      <div className="tt-row-name">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {!solo && <span className="font-semibold text-ink">{batch.name}</span>}
          {/* Con una sola tanda, el estado ya lo dice la cabecera de la entrada. */}
          {!(solo && live) && <Badge tone={tone}>{word}</Badge>}
        </span>
        {rules && <span className="block truncate text-[13px] text-muted">{rules}</span>}
      </div>
      <button ref={priceBtn} type="button" className="tt-price" aria-expanded={editing !== null} onClick={() => setEditing(editing ? null : 'price')}
        aria-label={`Precio de ${name}: ${batch.free ? 'gratis' : money(batch.price)}. Cambiar precio y cupo`}>
        <span className="num">{batch.free ? 'Gratis' : money(batch.price)}</span>
        <Icon name="edit" size={14} className="tt-pen" />
      </button>
      <button ref={quotaBtn} type="button" className="tt-quota" aria-expanded={editing !== null} onClick={() => setEditing(editing ? null : 'quota')}
        aria-label={`${batch.sold} de ${batch.quota} vendidas en ${name}. Cambiar el cupo`}>
        <span className="tt-quota-text">
          <span className="num"><b className="text-ink">{batch.sold}</b>/{batch.quota} vendidas{batch.reserved > 0 && <span className="text-faint"> · {batch.reserved} reservadas</span>}</span>
          {!batch.free && collected > 0 && <span className="num max-sm:hidden">{money(collected)}</span>}
        </span>
        <Progress value={batch.sold} max={batch.quota} tone={live && selling ? 'vio' : 'chrome'} label={`${batch.sold} de ${batch.quota} vendidas`} />
      </button>
      <button type="button" className="tt-row-edit" aria-label={`Editar ${solo ? `precio de ${type.name}` : batch.name}`} onClick={onEdit}><Icon name="chevron" size={18} /></button>
      {editing && <QuickEdit batch={batch} name={name} focus={editing} table={false} onDone={() => done(editing)} />}
    </li>
  );
}

/**
 * Editor chico en el lugar: solo precio y cupo. Enter guarda, Escape cancela y el foco vuelve a donde estaba.
 * Gratis es un interruptor: apagado, aparece el precio en el mismo lugar.
 */
function QuickEdit({ batch, name, focus, table, onDone }: { batch: Batch; name: string; focus: 'price' | 'quota'; table: boolean; onDone: () => void }) {
  const [price, setPrice] = useState(batch.free ? 0 : batch.price);
  const [free, setFree] = useState(!!batch.free);
  const [quota, setQuota] = useState(batch.quota);
  const [busy, setBusy] = useState(false);
  const min = batch.sold + batch.reserved;
  async function save(e: Submit) {
    e.preventDefault();
    const patch: Partial<Batch> = {};
    if (free !== !!batch.free) patch.free = free;
    if (!free && (price !== batch.price || batch.free)) {
      if (!Number.isFinite(price) || price <= 0) { report({ ok: false, error: 'Ingresá un precio mayor a 0.' }, ''); return; }
      patch.price = price;
    }
    if (!table && quota !== batch.quota) {
      if (!Number.isInteger(quota) || quota < Math.max(1, min)) { report({ ok: false, error: `El cupo debe ser al menos ${Math.max(1, min)} (lo ya vendido o reservado).` }, ''); return; }
      patch.quota = quota;
    }
    if (!Object.keys(patch).length) { onDone(); return; }
    setBusy(true);
    const ok = report(await api.updateBatch(batch.id, patch), patch.free === true ? `${name}: ahora es gratis` : patch.price !== undefined && patch.quota !== undefined ? `${name}: precio y cupo guardados` : patch.price !== undefined ? `${name}: ahora ${money(patch.price)}` : `${name}: cupo ${patch.quota}`);
    setBusy(false);
    if (ok) onDone();
  }
  const ref = useRef<HTMLFormElement>(null);
  // En el celular el editor puede quedar debajo de la barra de abajo: se acerca a la vista.
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(); } };
  return (
    <form ref={ref} className="tt-quick" onSubmit={(e) => void save(e)} onKeyDown={esc} aria-label={`Cambiar precio y cupo de ${name}`}>
      <Field label="Precio">
        <div className="flex items-center gap-3">
          {!free && <MoneyInput autoFocus={focus === 'price'} aria-label={`Precio de ${name}`} className="input num min-w-0 flex-1" value={price || ''} onChange={(e) => setPrice(Number(e.target.value))} onFocus={(e) => e.target.select()} />}
          <Switch checked={free} label={`${name} gratis`} on="Gratis" off="Gratis" onChange={setFree} />
        </div>
      </Field>
      {!table && <Field label="Cupo" hint={min > 0 ? `Mínimo ${min}` : undefined}>
        <input autoFocus={focus === 'quota' || (free && focus === 'price')} aria-label={`Cupo de ${name}`} className="input num" inputMode="numeric" value={quota || ''} onFocus={(e) => e.target.select()} onChange={(e) => setQuota(Number(e.target.value.replace(/\D/g, '')))} />
      </Field>}
      <div className="tt-quick-actions">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>Cancelar</Button>
        <Button type="submit" size="sm" variant="primary" loading={busy}>Guardar</Button>
      </div>
    </form>
  );
}

/** Mesas: cada una es única (cupo 1). Una línea por mesa: nombre, personas, estado, precio y su menú. */
function TableGroup({ types, ctx }: { types: TicketType[]; ctx: Ctx }) {
  const { db } = ctx;
  const sold = types.filter((t) => ['agotada', 'por_fuera'].includes(typeState(db, t))).length;
  return (
    <section aria-labelledby="tt-mesas" className="panel-ticket-card tt-card">
      <header className="tt-card-head">
        <div className="min-w-0 flex-1">
          <h2 id="tt-mesas" className="tt-card-title">Mesas</h2>
          <p className="num mt-0.5 text-[14px] text-muted">{sold} de {types.length} vendidas · cada una es única</p>
        </div>
      </header>
      <div className="tt-tables">{types.map((t) => <TableRow key={t.id} type={t} ctx={ctx} />)}</div>
    </section>
  );
}

function TableRow({ type, ctx }: { type: TicketType; ctx: Ctx }) {
  const { db } = ctx;
  const batches = batchesOf(db, type.id);
  const b = batches[0];
  const state = typeState(db, type);
  const chip = stateChip(state, db, true);
  const picked = ctx.sel.has(type.id);
  const [editing, setEditing] = useState(false);
  const priceBtn = useRef<HTMLButtonElement>(null);
  const meta = [`${type.peoplePerUnit} personas`, type.detail, b && unitCredit(type, b) > 0 && `${money(unitCredit(type, b))} de consumo`].filter(Boolean).join(' · ');
  return (
    <section aria-label={type.name} className="tt-table" data-picked={picked || undefined}>
      {ctx.selecting && <SelectBox checked={picked} onChange={() => ctx.sel.toggle(type.id)} label={`Seleccionar ${type.name}`} />}
      <div className="min-w-0">
        <h3 className="truncate text-[16px] font-bold text-ink [font-stretch:105%]">{type.name}</h3>
        <p className="text-[13px] text-muted">{meta}</p>
      </div>
      {b ? <button ref={priceBtn} type="button" className="tt-price" aria-expanded={editing} onClick={() => setEditing(!editing)} aria-label={`Precio de ${type.name}: ${money(b.price)}. Cambiar precio`}>
        <span className="num">{b.free ? 'Gratis' : money(b.price)}</span><Icon name="edit" size={14} className="tt-pen" />
      </button> : <span className="text-[13px] text-warn-ink">Sin precio</span>}
      <div className="tt-table-actions">
        <Badge tone={chip.tone}>{chip.label}</Badge>
        <VisibleSwitch type={type} />
        <Menu label={`Opciones de ${type.name}`} items={typeMenu(type, batches, ctx)} />
      </div>
      {editing && b && <QuickEdit batch={b} name={type.name} focus="price" table onDone={() => { setEditing(false); requestAnimationFrame(() => priceBtn.current?.focus()); }} />}
    </section>
  );
}

/**
 * Mesa vendida por fuera de la web (en mano, por WhatsApp): queda "Vendida" en la web y en el mapa y nadie la puede comprar.
 * Se puede volver a poner a la venta. Si ya se vendió por la web, no hace falta (ni se puede) marcarla.
 */
function SoldOutsideSheet({ type, onDone }: { type: TicketType; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function mark(e: Submit) {
    e.preventDefault();
    setBusy(true);
    const ok = report(await api.setSoldOutside(type.id, true, note), `${type.name} quedó vendida. En la web ya figura así.`);
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <Modal open onClose={onDone} title={`${type.name}: vendida por fuera`}>
      <form className="flex flex-col gap-4" onSubmit={(e) => void mark(e)}>
        <p className="text-[15px] text-muted">En la web y en el mapa va a figurar <b className="text-ink">vendida</b> y nadie la va a poder comprar. No cambia la plata ni los cupos. Si después necesitás darle sus QR, regaláselos desde Beneficios.</p>
        <Field label="¿A quién se la vendiste? (opcional)" hint="Queda anotado en la Auditoría, no se muestra en la web.">
          <input autoFocus className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Ej. Juan Pérez, por WhatsApp" />
        </Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Marcar como vendida</Button></div>
      </form>
    </Modal>
  );
}

const SECTORS = [{ id: 'comun', label: 'Sala común' }, { id: 'vip', label: 'VIP' }] as const;

/**
 * Ordenar las entradas como aparecen en la web: cada sector por separado (la web los muestra en secciones distintas).
 * Flechas para subir y bajar (andan con el dedo y con el teclado). Recién al guardar se aplica, en una sola vez.
 */
function OrderEditor({ types, onDone }: { types: TicketType[]; onDone: () => void }) {
  const [order, setOrder] = useState(() => types.map((t) => t.id));
  const [busy, setBusy] = useState(false);
  const byId = new Map(types.map((t) => [t.id, t]));
  const sectorOf = (id: string) => (byId.get(id)?.sector ?? 'comun');
  const changed = order.join() !== types.map((t) => t.id).join();
  function move(id: string, dir: -1 | 1) {
    const sector = sectorOf(id);
    const ids = order.filter((x) => sectorOf(x) === sector);
    const i = ids.indexOf(id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    // Un sector después del otro: así el panel también queda agrupado como la web.
    setOrder(SECTORS.flatMap((s) => (s.id === sector ? ids : order.filter((x) => sectorOf(x) === s.id))));
    // El foco sigue a la entrada que se movió.
    requestAnimationFrame(() => {
      const same = document.getElementById(`ord-${dir < 0 ? 'up' : 'down'}-${id}`) as HTMLButtonElement | null;
      (same && !same.disabled ? same : document.getElementById(`ord-${dir < 0 ? 'down' : 'up'}-${id}`))?.focus();
    });
  }
  async function save() {
    setBusy(true);
    const ok = report(await api.reorderTicketTypes(SECTORS.flatMap((s) => order.filter((x) => sectorOf(x) === s.id))), 'Listo: la web ya muestra las entradas en este orden.');
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <Card as="section" className="flex flex-col gap-5">
      <div>
        <h2 className="text-[17px] font-semibold tracking-tight">Orden en la web</h2>
        <p className="mt-1 text-[15px] text-muted">Movelas con las flechas. Así aparecen en la web, de arriba hacia abajo. Las tandas de cada una no cambian.</p>
      </div>
      {SECTORS.map((s) => {
        const ids = order.filter((x) => sectorOf(x) === s.id);
        if (!ids.length) return null;
        return (
          <div key={s.id}>
            <h3 className="mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">{s.label}</h3>
            <ol aria-label={`Orden de ${s.label}`} className="overflow-hidden rounded-[var(--radius-ctl)] border border-line">
              {ids.map((id, i) => {
                const t = byId.get(id)!;
                return (
                  <li key={id} className="flex min-h-14 items-center gap-3 border-b border-line bg-surface px-3 py-2 last:border-b-0">
                    <span className="num w-6 shrink-0 text-center text-[14px] font-semibold text-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{t.name}</span>
                      {(t.active === false || t.sellable === false) && <span className="block text-[13px] text-muted">{t.active === false ? 'Oculta en la web' : 'Solo se regala: no aparece en la web'}</span>}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button id={`ord-up-${id}`} type="button" disabled={i === 0} onClick={() => move(id, -1)} aria-label={`Subir ${t.name}`}
                        className="grid size-11 cursor-pointer place-items-center rounded-[var(--radius-ctl)] border border-line-strong text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-30"><Icon name="chevron" size={18} className="-rotate-90" /></button>
                      <button id={`ord-down-${id}`} type="button" disabled={i === ids.length - 1} onClick={() => move(id, 1)} aria-label={`Bajar ${t.name}`}
                        className="grid size-11 cursor-pointer place-items-center rounded-[var(--radius-ctl)] border border-line-strong text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-30"><Icon name="chevron" size={18} className="rotate-90" /></button>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" loading={busy} disabled={!changed} onClick={() => void save()}>Guardar orden</Button>
        <Button variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </Card>
  );
}

/** Entradas archivadas: con historial intacto y nombre liberado. Se abren desde el menú "⋯" del encabezado. */
function Archived({ types, onHide }: { types: TicketType[]; onHide: () => void }) {
  const db = useDB();
  const sel = useSelection(types.map((t) => t.id));
  async function restore(t: TicketType) {
    report(await api.restoreTicketType(t.id), `${t.name} recuperada. Queda oculta: mostrala cuando quieras.`);
  }
  async function restoreMany() {
    const n = sel.count;
    if (report(await api.restoreTicketTypes(sel.list), `Listo: ${n} recuperadas. Quedan ocultas: mostralas cuando quieras.`)) sel.clear();
  }
  return (
    <section id="tt-archivadas" aria-labelledby="tt-archivadas-title" className="mt-4 scroll-mt-24 rounded-[var(--radius-box)] border border-dashed border-line-strong px-4 pt-3 pb-1">
      <div className="flex items-center justify-between gap-3">
        <h2 id="tt-archivadas-title" className="text-[16px] font-semibold">Archivadas ({types.length})</h2>
        <Button size="sm" variant="ghost" onClick={onHide}>Esconder</Button>
      </div>
      <div className="mt-2"><SelectAll sel={sel} noun="archivadas" /></div>
      {types.map((t) => {
        const sold = batchesOf(db, t.id).reduce((a, b) => a + b.sold, 0);
        return (
          <div key={t.id} className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
            {types.length > 1 && <SelectBox checked={sel.has(t.id)} onChange={() => sel.toggle(t.id)} label={`Seleccionar ${t.name}`} />}
            <span className="mr-auto min-w-0"><span className="block truncate font-medium">{t.name}</span><span className="num text-[13px] text-muted">{sold} vendidas · siguen valiendo</span></span>
            <Button size="sm" variant="ghost" onClick={() => restore(t)}>Recuperar</Button>
          </div>
        );
      })}
      <BulkBar sel={sel} noun="archivadas"><Button size="sm" variant="primary" onClick={restoreMany}>Recuperar</Button></BulkBar>
    </section>
  );
}

