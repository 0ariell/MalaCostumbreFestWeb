import { useState } from 'react';
import { api } from '@/lib/data';
import { useRefs, asDB } from '@/lib/data/refs';
import { useQuery } from '@/lib/data/query';
import { batchCollected } from '@/lib/data/supabase/batchCollected';
import { batchesOf, batchState, typesSorted, typeState, unitCredit, type TypeState } from '@/lib/domain/batches';
import { dateTime, money } from '@/lib/domain/money';
import type { Batch, DB, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Progress, Switch } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { useConfirm, useConfirmDelete } from '@/components/ui/useConfirm';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import { BulkBar, SelectAll, SelectBox, useSelection } from '../Bulk';
import { Segmented } from '../Charts';
import { Menu, type MenuItem } from './entradas/Menu';
import { BatchSheet, TypeSheet } from './entradas/Sheets';
import { NewEntrySheet } from './entradas/NewEntrySheet';
import { ChoicesSheet, ruleText } from './entradas/ChoicesSheet';
import { choiceLimit, isExtra, optionsOf, rulesOf } from '@/lib/domain/extras';
import { extraText } from '@/lib/domain/extraText';
import entradasCss from '@/styles/entradas.css?url';
import { useStylesheet } from '@/lib/hooks/useStylesheet';
import { SoldOutsideSheet, OrderEditor, Archived } from './entradas/Partes';


type Confirm = ReturnType<typeof useConfirm>['confirm'];
type ConfirmDelete = ReturnType<typeof useConfirmDelete>['confirmDelete'];
type Sheet = { kind: 'type'; typeId: string } | { kind: 'batch'; typeId: string; batchId?: string } | { kind: 'outside'; typeId: string } | { kind: 'choices'; typeId: string } | { kind: 'new'; extra?: boolean };
type Filter = 'todas' | 'en_venta' | 'agotadas' | 'ocultas' | 'por_fuera';
const FILTER_OF: Partial<Record<TypeState, Filter>> = { en_venta: 'en_venta', agotada: 'agotadas', oculta: 'ocultas', por_fuera: 'por_fuera' };

/**
 * Precios y entradas: una tarjeta por entrada, siempre abierta, con sus tandas a la vista.
 * Lo que más se toca (precio y cupo) se cambia ahí mismo; el resto, en una sola hoja por entrada o por tanda.
 */
export default function Entradas() {
  const refs = useRefs();
  const styled = useStylesheet(entradasCss);
  if (!refs.data || !styled) return refs.error ? <LoadError message={refs.error} retry={() => void refs.refetch()} /> : <SectionSkeleton />;
  return <TypesList db={asDB(refs.data)} />;
}

function TypesList({ db }: { db: DB }) {
  // Lo cobrado por tanda lo suma la base (F5.4); mientras llega, o si falla, esa línea no se muestra.
  const collected = useQuery('cobrado-tandas', (signal) => batchCollected(signal), { tables: ['orders', 'order_items'], fallbackMs: 60_000, staleMs: 30_000 });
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
  const { confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [bulkBusy, setBulkBusy] = useState(false);
  const picked = shown.filter((t) => sel.has(t.id));
  const close = () => setSheet(null);

  async function bulk(kind: 'mostrar' | 'ocultar' | 'vender' | 'regalar' | 'archivar') {
    const n = picked.length;
    if (kind === 'archivar' && !await confirm({ title: `¿Archivar ${n} ${n === 1 ? 'entrada' : 'entradas'}?`, text: `${picked.map((t) => t.name).join(', ')}. Salen de la venta; lo vendido sigue valiendo y se pueden recuperar.`, ok: 'Archivar' })) return;
    if (kind === 'ocultar' && !await confirm({ title: `¿Ocultar ${n} en la web?`, text: `Dejan de verse en la web. Siguen disponibles para links de públicas y premios.${picked.some(isExtra) ? ' Los adicionales ocultos no se ofrecen: si una entrada obliga a elegirlos y no le queda otra opción, deja de venderse.' : ''}`, ok: 'Ocultar' })) return;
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
  const ctx = { db, collected: collected.data, confirm, confirmDelete, setSheet, selecting, sel };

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
              Empezá por la general con sus tandas. Después sumás mesas, vouchers, un QR gratis o adicionales.
            </EmptyState>
          )}
          {selecting && <SelectAll sel={sel} noun="entradas" />}
          {sorted.length > 0 && shown.length === 0 && <EmptyState title="No hay entradas con este filtro">Tocá “Todas” para ver el resto.</EmptyState>}
          {shown.map((t) => t.kind === 'mesa'
            ? (t.id === firstTable ? <TableGroup key="mesas" types={tables} ctx={ctx} /> : null)
            : <TypeCard key={t.id} type={t} ctx={ctx} />)}
        </>}
        {showArchived && archived.length > 0 && <Archived db={db} types={archived} onHide={() => setShowArchived(false)} />}
      </div>
      <BulkBar sel={sel} noun="entradas">
        <Button size="sm" variant="secondary" className="max-sm:hidden" loading={bulkBusy} onClick={() => bulk('mostrar')}>Mostrar</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('ocultar')}>Ocultar</Button>
        <Button size="sm" variant="secondary" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('vender')}>Vender</Button>
        <Button size="sm" variant="secondary" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('regalar')}>Solo regalar</Button>
        <Button size="sm" variant="secondary" className="max-sm:hidden" disabled={bulkBusy} onClick={() => bulk('archivar')}>Archivar</Button>
        {/* En el celular, una sola fila: lo demás va a este menú. */}
        <span className="sm:hidden"><Menu label="Más acciones para las elegidas" items={[
          { key: 'mostrar', icon: 'globe', label: 'Mostrar en la web', onSelect: () => void bulk('mostrar') },
          { key: 'vender', icon: 'ticket', label: 'Vender', hint: 'Aparecen para comprar y en los links.', onSelect: () => void bulk('vender') },
          { key: 'regalar', icon: 'gift', label: 'Solo regalar', hint: 'Solo se regalan desde Beneficios.', onSelect: () => void bulk('regalar') },
          { key: 'archivar', icon: 'history', label: 'Archivar', hint: 'Salen de la venta. Se pueden recuperar.', onSelect: () => void bulk('archivar') },
        ]} /></span>
      </BulkBar>
      {sheet?.kind === 'new' && <NewEntrySheet extra={sheet.extra} onDone={close} />}
      {sheet?.kind === 'choices' && sheetType && <ChoicesSheet db={db} type={sheetType} onDone={close} onNew={() => setSheet({ kind: 'new', extra: true })} />}
      {sheet?.kind === 'type' && sheetType && <TypeSheet type={sheetType} batches={batchesOf(db, sheetType.id)} onDone={close} />}
      {sheet?.kind === 'batch' && sheetType && <BatchSheet type={sheetType} batches={batchesOf(db, sheetType.id)} batch={sheet.batchId ? db.batches.find((b) => b.id === sheet.batchId) : undefined} onDone={close} />}
      {sheet?.kind === 'outside' && sheetType && <SoldOutsideSheet type={sheetType} onDone={close} />}
      {dialog}
      {deleteDialog}
    </>
  );
}

interface Ctx { db: DB; collected?: Record<string, number>; confirm: Confirm; confirmDelete: ConfirmDelete; setSheet: (s: Sheet) => void; selecting: boolean; sel: ReturnType<typeof useSelection> }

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
  if (t.sellable === false) chips.push(isExtra(t) ? 'Solo con una entrada' : 'Solo se regala');
  return chips;
}

/** Lo que se hace con una entrada sin abrirla: va en su menú "⋯". */
function typeMenu(t: TicketType, batches: Batch[], ctx: Ctx): MenuItem[] {
  const sold = batches.reduce((a, b) => a + b.sold + b.reserved, 0);
  const items: MenuItem[] = [{ key: 'editar', icon: 'edit', label: 'Editar entrada', hint: 'Nombre, tipo, máximo por compra, sector y más.', onSelect: () => ctx.setSheet({ kind: 'type', typeId: t.id }) }];
  if (isExtra(t)) items[0]!.hint = 'Nombre, máximo por compra y si se vende suelto.';
  else items.push({ key: 'adicionales', icon: 'gift', label: 'Adicionales que lleva', hint: rulesOf(t).length ? 'Cambiar lo que se elige sí o sí al comprarla.' : 'Pedir que elijan algo sí o sí: remera, vaso, bus…', onSelect: () => ctx.setSheet({ kind: 'choices', typeId: t.id }) });
  if (t.kind === 'mesa') {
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
  // Archivar es reversible (estilo neutro); borrar es para siempre (rojo, escribiendo el nombre). DESIGN.md "CRUD + archivar".
  items.push({ key: 'archivar', icon: 'history', label: 'Archivar', hint: sold ? `Sale de la venta. Sus ${sold} vendidas siguen valiendo.` : 'Sale de la venta. Se puede recuperar.', onSelect: async () => {
    if (!await ctx.confirm({ title: `¿Archivar ${t.name}?`, text: sold ? `Sale de la venta. Sus ${sold} entradas vendidas siguen valiendo y se puede recuperar.` : 'Sale de la venta y libera el nombre. Se puede recuperar desde "Ver archivadas".', ok: 'Archivar' })) return;
    report(await api.archiveTicketType(t.id), sold ? `${t.name} archivada. Sus ${sold} entradas siguen valiendo.` : `${t.name} archivada.`);
  } });
  items.push(deleteItem(t, batches, ctx.confirmDelete));
  return items;
}

/** "Borrar entrada": solo sin ventas. Con ventas queda deshabilitado y sugiere archivar; el servidor vuelve a chequear todo. */
function deleteItem(t: TicketType, batches: Batch[], confirmDelete: ConfirmDelete): MenuItem {
  const sold = batches.reduce((a, b) => a + b.sold + b.reserved, 0);
  const n = batches.length;
  return {
    key: 'borrar', icon: 'trash', label: 'Borrar entrada', danger: true, disabled: sold > 0 || !!t.soldOutside,
    hint: sold > 0 ? `Tiene ${sold} vendidas: archivala en vez de borrarla.` : t.soldOutside ? 'Está vendida por fuera: archivala.' : 'Para siempre, con sus tandas. Solo sin ventas.',
    onSelect: async () => {
      if (!await confirmDelete({ what: 'la entrada', name: t.name, detail: n ? `Se borra con ${n === 1 ? 'su tanda' : `sus ${n} tandas`}.` : undefined })) return;
      report(await api.deleteTicketType(t.id, t.name), `${t.name} borrada.`);
    },
  };
}

function VisibleSwitch({ type }: { type: TicketType }) {
  const [busy, setBusy] = useState(false);
  const on = type.active !== false;
  return <Switch checked={on} busy={busy} on="Visible" off="Oculta"
    label={on ? `${type.name}: visible en la web. Tocá para ocultarla` : `${type.name}: oculta en la web. Tocá para mostrarla`}
    onChange={async (v) => {
      setBusy(true);
      report(await api.updateTicketType(type.id, { active: v }), v ? `${type.name} visible en la web` : isExtra(type) ? `${type.name}: ya no se ofrece, ni suelto ni con una entrada.` : `${type.name} oculta en la web. Sigue disponible para links y premios.`);
      setBusy(false);
    }} />;
}

/** Lo que la entrada obliga a elegir, con aviso si el stock de esos adicionales la está frenando. */
function ChoiceSummary({ db, type, onEdit }: { db: DB; type: TicketType; onEdit: () => void }) {
  const rules = rulesOf(type);
  const usedBy = isExtra(type) ? db.ticketTypes.filter((t) => !t.archivedAt && rulesOf(t).some((r) => r.options.includes(type.id))).map((t) => t.name) : [];
  if (usedBy.length) return <p className="tt-choices text-muted">Viene con {usedBy.join(', ')}</p>;
  if (!rules.length) return null;
  const limit = choiceLimit(db, type), empty = rules.flatMap((r) => optionsOf(db, r)).filter((o) => o.left < 1).map((o) => o.t.name);
  return (
    <button type="button" className="tt-choices" onClick={onEdit}>
      {rules.map((r) => <span key={r.id} className="block">{ruleText(db, type, r)}</span>)}
      {limit < 1 ? <span className="block text-warn-ink">No se puede vender: falta stock de esos adicionales.</span> : empty.length > 0 && <span className="block text-warn-ink">Sin stock: {[...new Set(empty)].join(', ')}</span>}
    </button>
  );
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
            {isExtra(type) && <Badge>{extraText(type).label}</Badge>}
            {kindChips(type, batches).map((c) => <Badge key={c}>{c}</Badge>)}
          </div>
        </div>
        <div className="tt-card-actions">
          <VisibleSwitch type={type} />
          <Menu label={`Opciones de ${type.name}`} items={typeMenu(type, batches, ctx)} />
        </div>
      </header>
      <ChoiceSummary db={db} type={type} onEdit={() => ctx.setSheet({ kind: 'choices', typeId: type.id })} />
      {batches.length > 0 ? (
        <ul className="tt-rows" aria-label={`Tandas de ${type.name}`}>
          {batches.map((b) => <BatchRow key={b.id} type={type} batch={b} state={batchState(db, b)} solo={batches.length === 1} selling={selling} collected={ctx.collected?.[b.id]} onEdit={() => ctx.setSheet({ kind: 'batch', typeId: type.id, batchId: b.id })} />)}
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

const BATCH_WORD = { activa: 'En venta', agotada: 'Agotada', proxima: 'Próxima', cerrada: 'Cerrada' } as const;

/**
 * Una tanda en una fila: nombre (si hay varias) y estado, precio grande y vendidas/cupo con su barra.
 * Tocar el precio o el cupo abre ahí mismo un editor chico. El lápiz abre la hoja con todo.
 */
function BatchRow({ type, batch, state, solo, selling, collected, onEdit }: { type: TicketType; batch: Batch; state: ReturnType<typeof batchState>; solo: boolean; selling: boolean; collected?: number; onEdit: () => void }) {
  const name = solo ? type.name : batch.name;
  const live = state === 'activa';
  const word = BATCH_WORD[state];
  const tone = live ? (selling ? 'ok' : 'neutral') : state === 'proxima' ? 'vio' : 'neutral';
  const held = batch.held ?? 0, pending = batch.reserved - held;
  const credit = unitCredit(type, batch);
  const rules = [credit > 0 && `${money(credit)} de consumo`, batch.entryUntil && `entra hasta las ${batch.entryUntil}`, batch.closesAt && state !== 'cerrada' && `se vende hasta el ${dateTime(batch.closesAt)}`].filter(Boolean).join(' · ');
  return (
    <li className="tt-row" data-live={live || undefined}>
      <div className="tt-row-name">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {!solo && <span className="font-semibold text-ink">{batch.name}</span>}
          {/* Con una sola tanda, el estado ya lo dice la cabecera de la entrada. */}
          {!(solo && live) && <Badge tone={tone}>{word}</Badge>}
        </span>
        {rules && <span className="block truncate text-[13px] text-muted">{rules}</span>}
        {live && type.extraKind === 'bus' && !batch.closesAt && <span className="block text-[13px] text-warn-ink">Sin hora de cierre: se sigue vendiendo después de salir.</span>}
      </div>
      <span className="tt-price"><span className="num">{batch.free ? 'Gratis' : money(batch.price)}</span></span>
      <span className="tt-quota">
        <span className="tt-quota-text">
          <span className="num"><b className="text-ink">{batch.sold}</b>/{batch.quota} vendidas{pending > 0 && <span className="text-faint"> · {pending} reservadas</span>}{held > 0 && <span className="text-faint"> · {held} para premios y regalos</span>}</span>
          {!batch.free && (collected ?? 0) > 0 && <span className="num max-sm:hidden">{money(collected ?? 0)}</span>}
        </span>
        <Progress value={batch.sold} max={batch.quota} tone={live && selling ? 'vio' : 'chrome'} label={`${batch.sold} de ${batch.quota} vendidas`} />
      </span>
      {/* Un solo lugar para cambiar precio, cupo y lo demás: la hoja de la tanda. Toda la fila la abre. */}
      <button type="button" className="tt-row-edit tt-row-cover" aria-label={`Editar ${solo ? `precio y cupo de ${type.name}` : batch.name}: ${batch.free ? 'gratis' : money(batch.price)}, ${batch.sold} de ${batch.quota} vendidas`} onClick={onEdit}><Icon name="chevron" size={18} /></button>
    </li>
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
          <p className="num mt-0.5 text-[14px] text-muted">{sold} de {types.length} vendidas</p>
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
  const meta = [b && b.quota > 1 ? `${b.quota} mesas (${b.sold} vendidas)` : '', `${type.peoplePerUnit} personas`, b && b.quota > 1 && `Máx. ${type.maxPerOrder} por persona`, type.detail, b && unitCredit(type, b) > 0 && `${money(unitCredit(type, b))} de consumo`].filter(Boolean).join(' · ');
  return (
    <section aria-label={type.name} className="tt-table" data-picked={picked || undefined}>
      {ctx.selecting && <SelectBox checked={picked} onChange={() => ctx.sel.toggle(type.id)} label={`Seleccionar ${type.name}`} />}
      <div className="min-w-0">
        <h3 className="truncate text-[16px] font-bold text-ink [font-stretch:105%]">{type.name}</h3>
        <p className="text-[13px] text-muted">{meta}</p>
      </div>
      {b ? <button type="button" className="tt-price" onClick={() => ctx.setSheet({ kind: 'batch', typeId: type.id, batchId: b.id })} aria-label={`Precio y consumo de ${type.name}: ${b.free ? 'gratis' : money(b.price)}`}>
        <span className="num">{b.free ? 'Gratis' : money(b.price)}</span><Icon name="chevron" size={16} className="tt-pen" />
      </button> : <span className="text-[13px] text-warn-ink">Sin precio</span>}
      <div className="tt-table-actions">
        <Badge tone={chip.tone}>{chip.label}</Badge>
        <VisibleSwitch type={type} />
        <Menu label={`Opciones de ${type.name}`} items={typeMenu(type, batches, ctx)} />
      </div>
    </section>
  );
}
