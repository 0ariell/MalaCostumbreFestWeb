import { useState, type ReactNode } from 'react';
import { api, useDB } from '@/lib/data';
import { available, batchesOf, batchState, typesSorted } from '@/lib/domain/batches';
import { dateTime, money } from '@/lib/domain/money';
import type { Batch, DB, TicketKind, TicketType } from '@/lib/domain/types';
import { Button, LinkButton } from '@/components/ui/Button';
import { Badge, Card, Choice, EmptyState, Field, Modal, Progress, Stat, StatGrid, Stepper, Switch, ToggleRow } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { PageHeader } from './shared';
import { RemoteChangeNotice, useDraft, useLastChange } from '../useDraft';
import { ConfirmButton } from '../ConfirmButton';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { TICKET_CARD_ICONS, TicketCardIcon } from '@/components/ui/TicketCardIcon';
import { useConfirm } from '@/components/ui/useConfirm';
import { BulkBar, SelectAll, SelectBox, useSelection } from '../Bulk';
import { Segmented } from '../Charts';
import { ticketCategory, type TicketCategory } from '@/lib/domain/ticketCategory';

export default function Entradas() {
  const db = useDB();
  const [adding, setAdding] = useState(false);
  const [ordering, setOrdering] = useState(false);
  // Las casillas para elegir varias aparecen solo al pedirlo: el resto del tiempo cada fila queda limpia.
  const [selecting, setSelecting] = useState(false);
  const current = db.ticketTypes.filter((t) => !t.archivedAt);
  const archived = db.ticketTypes.filter((t) => !!t.archivedAt);
  const sorted = typesSorted(db).filter((t) => !t.archivedAt);
  const [category, setCategory] = useState<TicketCategory | 'todas'>('todas');
  const shown = sorted.filter(t => category === 'todas' || ticketCategory(t, batchesOf(db, t.id)) === category);
  const sel = useSelection(shown.map((t) => t.id));
  const { confirm, dialog } = useConfirm();
  const [bulkBusy, setBulkBusy] = useState(false);
  const picked = shown.filter((t) => sel.has(t.id));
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
  return (
    <>
      <PageHeader title="Precios y entradas" description="Cada ítem tiene sus propias tandas y se habilita aparte. Los cambios de precio valen para las compras nuevas.">
        {!adding && !ordering && current.length > 1 && <Button size="sm" variant={selecting ? 'primary' : 'secondary'} aria-pressed={selecting} onClick={() => { if (selecting) sel.clear(); setSelecting(!selecting); }}><Icon name="check" size={16} /> {selecting ? 'Listo' : 'Seleccionar'}</Button>}
        {!adding && !ordering && !selecting && current.length > 1 && <Button size="sm" variant="secondary" onClick={() => setOrdering(true)}><Icon name="list" size={16} /> Ordenar</Button>}
        {!adding && !ordering && !selecting && current.length > 0 && <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Agregar ítem</Button>}
      </PageHeader>
      <SectorSummary />
      {!ordering && <div className="mb-5"><Segmented wrap label="Categoría de entradas" value={category} onChange={value => { setCategory(value); sel.clear(); }} options={[
        { id: 'todas', label: 'Todas' }, { id: 'catalogo', label: 'En catálogo' },
        { id: 'vendidas_web', label: 'Vendidas en la web' }, { id: 'vendidas_fuera', label: 'Vendidas por fuera' },
      ]} /></div>}
      <div className="flex flex-col gap-3">
        {adding && <NewTypeForm onDone={() => setAdding(false)} />}
        {ordering && <OrderEditor types={sorted} onDone={() => setOrdering(false)} />}
        {current.length === 0 && !adding && (
          <EmptyState title="Todavía no hay entradas cargadas" action={<Button variant="primary" onClick={() => setAdding(true)}>Cargar la primera entrada</Button>}>
            Empezá por la General con su primera tanda. Después sumás Entrada + Barra, VIP o Mesa, y más tandas con precios que suben.
          </EmptyState>
        )}
        {!ordering && selecting && <SelectAll sel={sel} noun="entradas" />}
        {!ordering && current.length > 0 && shown.length === 0 && <EmptyState title="No hay entradas en esta categoría">Elegí otra categoría para ver el resto del catálogo.</EmptyState>}
        {!ordering && shown.map((t) => <TypeCard key={t.id} type={t} batches={batchesOf(db, t.id)} picked={sel.has(t.id)} onPick={selecting && sel.total > 1 ? () => sel.toggle(t.id) : undefined} />)}
        <Archived types={archived} />
      </div>
      <BulkBar sel={sel} noun="entradas">
        <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => bulk('mostrar')}>Mostrar</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('ocultar')}>Ocultar</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('vender')}>Vender</Button>
        <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => bulk('regalar')}>Solo regalar</Button>
        <Button size="sm" variant="danger" disabled={bulkBusy} onClick={() => bulk('archivar')}>Archivar</Button>
      </BulkBar>
      {dialog}
    </>
  );
}

/** Plan 14: cupos repartidos por sector (sala común / VIP) contra el tope de cada uno. */
function SectorSummary() {
  const db = useDB();
  const caps = db.settings.sectorCapacity ?? {};
  const people = (sector: string) => db.ticketTypes.filter((t) => t.active !== false && !t.archivedAt && (t.sector ?? 'comun') === sector)
    .reduce((a, t) => a + batchesOf(db, t.id).reduce((x, b) => x + b.quota, 0) * t.peoplePerUnit, 0);
  const rows = [['comun', 'Sala común'], ['vip', 'VIP']] as const;
  return (
    <section aria-label="Lugares por sector" className="mb-8">
      <StatGrid>
        {rows.map(([k, label]) => {
          const used = people(k); const cap = caps[k];
          const over = cap !== undefined && used > cap;
          return (
            <Stat key={k} label={label} tone={over ? 'warn' : undefined} value={<>{used}<span className="text-base font-semibold text-muted">{cap !== undefined ? ` / ${cap}` : ''}</span></>}
              sub={over ? 'Hay más cupos cargados que lugares: la venta frena en el tope.' : 'lugares'} />
          );
        })}
      </StatGrid>
      <p className="mt-2 text-[13px] text-muted">Cuentan personas (una mesa de 10 son 10). Los topes se cambian en <a href="/panel/evento" className="underline underline-offset-4 hover:text-ink">Datos del evento</a>.</p>
    </section>
  );
}

/**
 * Un ítem = una tarjeta compacta: nombre, cómo viene la venta y un interruptor para habilitarla.
 * Al abrirla aparecen sus propias tandas y todos los datos. Varios ítems pueden estar habilitados a la vez.
 */
function TypeCard({ type, batches, picked = false, onPick }: { type: TicketType; batches: Batch[]; picked?: boolean; onPick?: () => void }) {
  const db = useDB();
  const d = useDraft({
    name: type.name, kind: type.kind, barCredit: type.barCredit, maxPerOrder: type.maxPerOrder,
    sector: type.sector ?? 'comun', vip: !!type.vip, sellable: type.sellable !== false,
    groupPass: type.groupPass !== false, detail: type.detail ?? '', cardIcon: type.cardIcon ?? '', peoplePerUnit: type.peoplePerUnit, commissionPct: type.commissionPct ?? null as number | null,
    allowDeposit: !!type.allowDeposit,
  });
  const nothingSold = batches.every((b) => b.sold + b.reserved === 0);
  const last = useLastChange(type.id);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [open, setOpen] = useState(false);
  const f = d.draft;
  const setF = (x: typeof f) => d.set(x);
  const dirty = d.dirty;
  const enabled = type.active !== false;
  async function save() {
    if (!f.name.trim()) { report({ ok: false, error: 'El nombre de la entrada es obligatorio.' }, ''); return; }
    if (!Number.isInteger(f.maxPerOrder) || f.maxPerOrder < 1) { report({ ok: false, error: 'El máximo por persona debe ser al menos 1.' }, ''); return; }
    if (!Number.isInteger(f.peoplePerUnit) || f.peoplePerUnit < 1) { report({ ok: false, error: 'Las personas por unidad deben ser al menos 1.' }, ''); return; }
    setBusy(true);
    const changes = d.changes();
    const ok = report(await api.updateTicketType(type.id, { ...changes, ...(changes.cardIcon === '' ? { cardIcon: null } : {}) }), `${f.name} guardada`);
    setBusy(false);
    if (ok) d.saved();
  }
  async function toggle(v: boolean) {
    setToggling(true);
    report(await api.updateTicketType(type.id, { active: v }), v ? `${type.name} visible en la web` : `${type.name} oculta en la web. Sigue disponible para links y premios.`);
    setToggling(false);
  }
  const live = batches.find((b) => batchState(db, b) === 'activa');
  const sold = batches.reduce((a, b) => a + b.sold, 0);
  const quota = batches.reduce((a, b) => a + b.quota, 0);
  // Cada mesa es única: no se habla de "quedan 1", sino de si está disponible, reservada o vendida.
  const isTable = type.kind === 'mesa';
  const reserved = batches.reduce((a, b) => a + b.reserved, 0);
  const status = type.soldOutside ? 'Vendida por fuera de la web' : !batches.length ? 'Sin tandas: no se puede vender'
    : isTable ? (live ? `${money(live.price)} · disponible` : reserved > 0 ? 'Reservada: esperando el pago' : 'Vendida')
    : live ? `${batches.length > 1 ? `${live.name} · ` : ''}${live.free ? 'Gratis' : money(live.price)} · quedan ${available(live)}`
    : 'Agotada';
  const settled = !!live || !!type.soldOutside || (isTable && sold > 0);
  const bodyId = `tt-body-${type.id}`;
  return (
    <section aria-label={type.name} className={`panel-ticket-card rounded-[var(--radius-box)] border bg-surface ${picked ? 'border-chrome/60 bg-chrome/5' : open ? 'border-line-strong' : 'border-line'}`}>
      <div className="flex items-center gap-2 pr-3 sm:pr-4">
        {onPick && <span className="pl-3 sm:pl-4"><SelectBox checked={picked} onChange={onPick} label={`Seleccionar ${type.name}`} /></span>}
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}
          className="flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[var(--radius-box)] py-3 pl-3 text-left sm:pl-4">
          <Icon name="chevron" size={18} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-[16px] font-bold [font-stretch:108%]">{type.name}</span>
              {(type.sector ?? 'comun') === 'vip' && <Badge tone="vio">VIP</Badge>}
              {type.sellable === false && <Badge>Solo se regala</Badge>}
              {type.soldOutside && <Badge tone="ok">Vendida por fuera</Badge>}
              {dirty && <Badge tone="warn">Sin guardar</Badge>}
            </span>
            <span className={`num mt-0.5 block truncate text-[13px] ${settled ? 'text-muted' : 'text-warn-ink'}`}>{status}</span>
          </span>
          <span className="hidden w-28 shrink-0 sm:block">
            {type.soldOutside ? <span className="block text-right text-sm text-muted">Venta externa</span> : <>
              <span className="num block text-right text-[13px] text-muted">{sold} / {quota}</span>
              <span className="mt-1 block"><Progress value={sold} max={quota} label={`${sold} de ${quota} vendidas`} /></span>
            </>}
          </span>
        </button>
        <div className="shrink-0"><Switch checked={enabled} busy={toggling} onChange={toggle} label={enabled ? `${type.name}: visible en la web. Tocá para ocultarla` : `${type.name}: oculta en la web. Tocá para mostrarla`} on="Visible" off="Oculta" /></div>
      </div>

      {open && (
        <div id={bodyId} className="flex flex-col border-t border-line px-4 pb-4 sm:px-5">
          {d.remote && <div className="mt-4"><RemoteChangeNotice who={last?.who} onDiscard={d.discard} /></div>}
          {type.kind === 'mesa' && <div className="order-first"><SoldOutside type={type} soldOnline={sold + batches.reduce((a, b) => a + b.reserved, 0)} /></div>}
          <div className="order-2">
          {/* Sin tandas (una sola): precio y cupo del ítem, sin nombre de tanda. Con varias: la lista, cada una con su nombre. */}
          <h3 className="mt-4 text-[14px] font-semibold tracking-wide text-muted uppercase">Tandas de venta</h3>
          <ul className="mt-1">{batches.map((b, index) => <BatchRow key={b.id} batch={b} state={batchState(db, b)} position={index + 1} defaultBarCredit={type.barCredit} solo={batches.length === 1} table={type.kind === 'mesa'} />)}</ul>
          <NewBatch type={type} batches={batches} />
          </div>

          <details className="group order-1 mt-4 rounded-[var(--radius-ctl)] border border-line-strong">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 text-[14px] font-semibold text-ink hover:bg-surface-2">
              Configuración de la entrada <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />
            </summary>
            <div className="border-t border-line px-3 pb-4 pt-3">
          <div className="grid max-w-3xl gap-6">
            <FormGroup title="Cómo se ve en la web">
              <Field label="Nombre"><input id={`tt-name-${type.id}`} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              {f.sector === 'vip' && <Field label="Detalle en la card VIP (opcional)" hint="Ej. Sillón · 2 mesas y lugar privado. Las personas y el consumo se muestran solos." clear={() => setF({ ...f, detail: '' })}><input id={`tt-detail-${type.id}`} className="input" value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} /></Field>}
              {f.sector === 'vip' && <Field label="Ícono de la card VIP" hint="Se muestra en la esquina de la mesa o voucher.">
                <div className="flex items-center gap-3">
                  <select id={`tt-icon-${type.id}`} className="input min-w-0 flex-1" value={f.cardIcon} onChange={(e) => setF({ ...f, cardIcon: e.target.value })}>
                    <option value="">Sin ícono</option>
                    {TICKET_CARD_ICONS.map((icon) => <option key={icon.value} value={icon.value}>{icon.label}</option>)}
                  </select>
                  <TicketCardIcon name={f.cardIcon} size="sm" />
                </div>
              </Field>}
            </FormGroup>

            <FormGroup title="Cómo se vende">
              <Choice name={`tt-kind-${type.id}`} label="Tipo" value={f.kind} onChange={(kind) => setF({ ...f, kind })}
                options={[...(f.kind === 'barra' ? [{ value: 'barra' as TicketKind, label: 'Con saldo', detail: 'Tipo viejo' }] : []), ...KINDS.map((k) => ({ value: k.value, label: k.label, detail: k.hint }))]} />
              <Choice name={`tt-sector-${type.id}`} label="Sector" value={f.sector} onChange={(sector) => setF({ ...f, sector })}
                options={[{ value: 'comun', label: 'Sala común' }, { value: 'vip', label: 'VIP' }]} />
              {(f.kind === 'mesa' || f.kind === 'vip') && (
                <Choice name={`tt-pay-${type.id}`} label="Forma de pago" value={f.allowDeposit ? 'sena' : 'completo'} onChange={(v) => setF({ ...f, allowDeposit: v === 'sena' })}
                  options={[
                    { value: 'completo', label: 'Pago completo', detail: 'Se cobra todo al comprar.' },
                    { value: 'sena', label: 'Con seña', detail: 'En los links de venta se puede cobrar una parte y el resto después.' },
                  ]}
                  hint={!f.allowDeposit && type.allowDeposit ? 'Los links con seña que ya mandaron dejan de servir: el comprador tiene que pedir uno nuevo.' : undefined} />
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Personas por unidad" hint={nothingSold ? 'Mesa de 10 = 10.' : 'No se cambia con ventas hechas.'}>
                  <Stepper id={`tt-ppu-${type.id}`} label="personas por unidad" min={1} max={100} value={f.peoplePerUnit} disabled={!nothingSold} onChange={(peoplePerUnit) => setF({ ...f, peoplePerUnit })} />
                </Field>
                <Field label="Máximo por persona" hint="Por compra y sumando todas las del mismo DNI.">
                  <Stepper id={`tt-max-${type.id}`} label="máximo por persona" min={1} max={100} value={f.maxPerOrder} onChange={(maxPerOrder) => setF({ ...f, maxPerOrder })} />
                </Field>
              </div>
              <ToggleRow label="Se vende" detail={f.sellable ? 'Aparece para comprar y en los links de venta.' : 'Solo se regala desde Beneficios.'} checked={f.sellable} onChange={(sellable) => setF({ ...f, sellable })} />
              <ToggleRow label="Acceso VIP" detail="La puerta muestra el sello VIP al escanear." checked={f.vip} onChange={(vip) => setF({ ...f, vip })} />
              <ToggleRow label="Un QR para todo el grupo" detail="Una compra de varias personas entra con un solo QR." checked={f.groupPass} onChange={(groupPass) => setF({ ...f, groupPass })} />
            </FormGroup>

            <FormGroup title="Consumo y comisión">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Consumo por defecto" hint="Lo usan las tandas que no tienen uno propio."><MoneyInput id={`tt-credit-${type.id}`} className="input num" value={f.barCredit} onChange={(e) => setF({ ...f, barCredit: Number(e.target.value) })} /></Field>
                <Field label="Comisión de la pública (%)" hint="Mesas y vouchers: 10. Vacío: cuenta solo para objetivos.">
                  <input id={`tt-pct-${type.id}`} className="input num" inputMode="decimal" type="number" min={0} max={100} step={0.5} value={f.commissionPct ?? ''} onChange={(e) => setF({ ...f, commissionPct: e.target.value === '' ? null : Number(e.target.value) })} />
                </Field>
              </div>
            </FormGroup>
          </div>
          <div className={`mt-5 flex flex-wrap items-center gap-2 ${dirty ? STICKY_SAVE : ''}`}>
            {dirty && <Button variant="primary" loading={busy} onClick={save} className="flex-1 sm:flex-none">Guardar cambios</Button>}
            {dirty && <Button variant="ghost" onClick={d.discard}>Descartar</Button>}
            {!dirty && <span className="ml-auto"><DeleteType type={type} sold={sold + batches.reduce((a, b) => a + b.reserved, 0)} /></span>}
          </div>
          {last && <p className="mt-2 text-[13px] text-muted">Último cambio: {last.who} · {dateTime(last.at)}</p>}
            </div>
          </details>
        </div>
      )}
    </section>
  );
}

/** Con cambios sin guardar, los botones quedan pegados abajo (arriba de la barra del celular). */
const STICKY_SAVE = 'sticky bottom-[calc(92px+env(safe-area-inset-bottom,0px))] z-20 -mx-3 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 py-3 shadow-[0_8px_24px_rgb(0_0_0/.25)] lg:bottom-4';

/** Grupo de campos con su título: ordena formularios largos en partes que se entienden de un vistazo. */
function FormGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid min-w-0 gap-4">
      <legend className="mb-3 text-[13px] font-semibold tracking-wide text-muted">{title}</legend>
      {children}
    </fieldset>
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

/**
 * Mesa vendida por fuera de la web (en mano, por WhatsApp): queda "Vendida" en la web y en el mapa y nadie la puede comprar.
 * Se puede volver a poner a la venta. Si ya se vendió por la web, no hace falta (ni se puede) marcarla.
 */
function SoldOutside({ type, soldOnline }: { type: TicketType; soldOnline: number }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  if (!type.soldOutside && soldOnline > 0) return null;
  async function mark() {
    setBusy(true);
    const ok = report(await api.setSoldOutside(type.id, true, note), `${type.name} quedó vendida. En la web ya figura así.`);
    setBusy(false);
    if (ok) { setAsking(false); setNote(''); }
  }
  async function unmark() {
    if (!await confirm({ title: `¿Volver a poner ${type.name} a la venta?`, text: 'Vuelve a aparecer disponible en la web y en el mapa, y cualquiera la puede comprar.', ok: 'Ponerla a la venta' })) return;
    setBusy(true);
    report(await api.setSoldOutside(type.id, false), `${type.name} está otra vez a la venta.`);
    setBusy(false);
  }
  return (
    <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] px-4 py-3 ${type.soldOutside ? 'bg-ok/10' : 'border border-line-strong'}`}>
      <p className="min-w-0 flex-1 basis-60 text-[15px]">
        {type.soldOutside
          ? <><b className="text-ok-ink">Vendida por fuera de la web.</b> <span className="text-muted">En la web y en el mapa figura vendida y nadie la puede comprar.</span></>
          : <><b>¿La vendiste por fuera de la web?</b> <span className="text-muted">Marcala y deja de estar disponible.</span></>}
      </p>
      {type.soldOutside
        ? <div className="flex flex-wrap gap-2"><LinkButton size="sm" variant="secondary" href="/panel/transacciones?seccion=fuera">Revisar cobro</LinkButton><Button size="sm" variant="ghost" loading={busy} onClick={() => void unmark()}>Volver a ponerla a la venta</Button></div>
        : <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>Marcar como vendida</Button>}
      <Modal open={asking} onClose={() => setAsking(false)} title={`${type.name}: vendida por fuera`}>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void mark(); }}>
          <p className="text-[15px] text-muted">En la web y en el mapa va a figurar <b className="text-ink">vendida</b> y nadie la va a poder comprar. No cambia la plata ni los cupos. Si después necesitás darle sus QR, regaláselos desde Beneficios.</p>
          <Field label="¿A quién se la vendiste? (opcional)" hint="Queda anotado en la Auditoría, no se muestra en la web.">
            <input autoFocus className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Ej. Juan Pérez, por WhatsApp" />
          </Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Marcar como vendida</Button></div>
        </form>
      </Modal>
      {dialog}
    </div>
  );
}

/** Archivar saca una entrada de venta y libera su nombre sin borrar su historial. */
function DeleteType({ type, sold }: { type: TicketType; sold: number }) {
  const detail = sold ? ` Tiene ${sold} vendidas, que seguirán valiendo.` : '';
  return <ConfirmButton label="Archivar entrada" confirm={`¿Archivar ${type.name}?${detail}`} onConfirm={async () =>
    report(await api.archiveTicketType(type.id), sold ? `${type.name} archivada. Sus ${sold} entradas siguen valiendo.` : `${type.name} archivada.`)
  } />;
}

/** Ítems archivados: plegados al final, con historial intacto y nombre liberado. */
function Archived({ types }: { types: TicketType[] }) {
  const db = useDB();
  if (!types.length) return null;
  const sel = useSelection(types.map((t) => t.id));
  async function restore(t: TicketType) {
    report(await api.restoreTicketType(t.id), `${t.name} recuperada. Queda apagada: habilitala cuando quieras.`);
  }
  async function restoreMany() {
    const n = sel.count;
    if (report(await api.restoreTicketTypes(sel.list), `Listo: ${n} recuperadas. Quedan apagadas: habilitalas cuando quieras.`)) sel.clear();
  }
  return (
    <details className="group mt-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] text-muted hover:text-ink">
        <Icon name="chevron" size={16} className="transition-transform group-open:rotate-90" />Archivadas ({types.length})
      </summary>
      <div className="mt-1 rounded-[var(--radius-box)] border border-dashed border-line-strong px-4 pt-2">
        <SelectAll sel={sel} noun="archivadas" />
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
      </div>
      <BulkBar sel={sel} noun="archivadas"><Button size="sm" variant="primary" onClick={restoreMany}>Recuperar</Button></BulkBar>
    </details>
  );
}

const BATCH_GRID = 'md:grid-cols-[minmax(10rem,1.6fr)_6.5rem_12rem_6.5rem_5.5rem_7rem_6.5rem] md:gap-x-3';

function LegacyBatchRow({ batch, state, solo = false }: { batch: Batch; state: ReturnType<typeof batchState>; solo?: boolean }) {
  const db = useDB();
  const d = useDraft({
    name: batch.name, description: batch.description ?? '', price: batch.price, quota: batch.quota, serviceFee: batch.serviceFee, free: !!batch.free,
    barCredit: batch.barCredit ?? null as number | null, entryUntil: batch.entryUntil ?? '', maxPerDni: batch.maxPerDni ?? null as number | null,
  });
  const last = useLastChange(batch.id);
  const [busy, setBusy] = useState(false);
  const { price, quota } = d.draft;
  const x = d.draft;
  const dirty = d.dirty;
  async function save() {
    if (!x.name.trim()) { report({ ok: false, error: 'El nombre de la tanda es obligatorio.' }, ''); return; }
    if (!x.free && (!Number.isFinite(x.price) || x.price <= 0)) { report({ ok: false, error: 'Ingresá un precio mayor a 0 o activá Gratis.' }, ''); return; }
    if (!Number.isInteger(x.quota) || x.quota < batch.sold + batch.reserved) { report({ ok: false, error: `El cupo debe ser al menos ${batch.sold + batch.reserved}.` }, ''); return; }
    setBusy(true);
    const ch = d.changes() as Record<string, unknown>;
    if ('entryUntil' in ch) ch.entryUntil = ch.entryUntil || null;
    if ('name' in ch) ch.name = String(ch.name).trim();
    if (ch.entryUntil && !/^[0-2]\d:[0-5]\d$/.test(String(ch.entryUntil))) { setBusy(false); report({ ok: false, error: 'La hora límite va como 02:30.' }, ''); return; }
    const ok = report(await api.updateBatch(batch.id, ch as Partial<Batch>), solo ? 'Precio y cupo guardados' : `${x.name.trim() || batch.name} guardada`);
    setBusy(false);
    if (ok) d.saved();
  }
  const tone = state === 'activa' ? 'ok' : state === 'agotada' ? 'bad' : 'neutral';
  const badge = <Badge tone={tone}>{state === 'activa' ? 'Activa' : state === 'agotada' ? 'Agotada' : state === 'proxima' ? 'Próxima' : 'Cerrada'}</Badge>;
  return (
    <li className={`${BATCH_GRID} grid grid-cols-2 items-end gap-x-3 gap-y-2 border-b border-line py-3 md:items-center`}>
      <div className="col-span-2 flex min-w-0 items-center justify-between gap-2 md:col-span-1">
        <span className="min-w-0 flex-1">
          {!solo && <input aria-label="Nombre de la tanda" id={`bn-${batch.id}`} className="input w-full py-1.5 font-medium" value={x.name} onChange={(e) => d.set({ name: e.target.value })} />}
          {d.remote && <span className="block text-[12px] font-normal text-warn-ink">{last?.who && last.who !== 'Vos' ? `${last.who.split(' ')[0]} la cambió` : 'Cambió en otro dispositivo'} · <button type="button" className="cursor-pointer underline" onClick={d.discard}>ver</button></span>}
        </span>
        <span className="md:hidden">{badge}</span>
      </div>
      <span className="hidden md:block">{badge}</span>
      <div className="col-span-2 flex flex-col gap-1 md:col-span-1"><span className="text-xs text-muted md:sr-only">Precio ($)</span>
        {/* Gratis se decide acá y en ningún otro lado: apretado, la tanda no se cobra y no lleva precio. */}
        <div className="flex gap-1.5">
          {x.free ? <span className="input flex min-w-0 flex-1 items-center py-1.5 text-muted">Sin cobro</span>
            : <MoneyInput aria-label={`Precio ${batch.name}`} id={`bp-${batch.id}`} className="input num w-full min-w-0 flex-1 py-1.5" value={price} onChange={(e) => d.set({ price: Number(e.target.value) })} />}
          <button type="button" aria-pressed={x.free} onClick={() => d.set({ free: !x.free })}
            className={`min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] px-3 text-[13px] font-semibold transition-colors ${x.free ? 'bg-chrome text-black' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>Gratis</button>
        </div>
      </div>
      <label className="flex flex-col gap-1"><span className="text-xs text-muted md:sr-only">Cupo total</span>
        {/* Es el cupo TOTAL de la tanda, no lo que queda. Lo que queda se muestra debajo. */}
        <input aria-label={`Cupo total de ${batch.name}`} id={`bq-${batch.id}`} className="input num w-full py-1.5" type="number" inputMode="numeric" min={batch.sold + batch.reserved} value={quota} onChange={(e) => d.set({ quota: Number(e.target.value) })} />
        <span className="text-[11px] text-muted">Quedan {Math.max(0, quota - batch.sold - batch.reserved)}</span>
      </label>
      <p className="num text-sm md:text-right"><span className="text-muted md:hidden">Vendidas </span>{batch.sold}{batch.reserved > 0 && <span className="text-xs text-faint"> (+{batch.reserved} reservadas)</span>}</p>
      <p className="num text-right text-sm text-muted"><span className="md:hidden">Recaudado </span>{batch.free ? '—' : money(collectedOf(db, batch.id))}</p>
      <div className="col-span-2 flex justify-end gap-2 md:col-span-1">
        {dirty ? <><Button size="sm" variant="ghost" onClick={d.discard}>Descartar</Button><Button size="sm" variant="primary" loading={busy} onClick={save}>Guardar</Button></>
          : !solo && batch.sold + batch.reserved === 0 && <ConfirmButton label="Borrar" confirm="¿Borrar la tanda?" onConfirm={async () => report(await api.deleteBatch(batch.id), `${batch.name} borrada`)} />}
      </div>
      <details className="col-span-2 md:col-span-7">
        <summary className="flex min-h-9 cursor-pointer list-none items-center text-[13px] text-muted hover:text-ink">
          {solo ? 'Reglas' : 'Reglas de la tanda'}{[x.barCredit ? `consumición ${money(x.barCredit)}` : '', x.entryUntil && `entra hasta ${x.entryUntil}`, x.serviceFee ? `servicio ${money(x.serviceFee)}` : ''].filter(Boolean).map((t) => ` · ${t}`).join('') || ' · ninguna'}
        </summary>
        <div className="mt-2 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))]">
          <Field label="Descripción en la web" clear={() => d.set({ description: '' })} className="sm:col-span-2"><input id={`bd-desc-${batch.id}`} className="input" value={x.description} onChange={(e) => d.set({ description: e.target.value })} /></Field>
          <Field label="Consumición por unidad"><MoneyInput id={`bc-${batch.id}`} className="input num" value={x.barCredit ?? ''} onChange={(e) => d.set({ barCredit: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          <Field label="Entra hasta (hora)" clear={() => d.set({ entryUntil: '' })}><input id={`bu-${batch.id}`} className="input num" placeholder="02:30" value={x.entryUntil} onChange={(e) => d.set({ entryUntil: e.target.value.trim() })} /></Field>
          {!x.free && <Field label="Costo de servicio (lo paga el cliente)" hint="0 = lo absorben ustedes"><MoneyInput id={`bf-${batch.id}`} className="input num" value={x.serviceFee} onChange={(e) => d.set({ serviceFee: Number(e.target.value) })} /></Field>}
        </div>
      </details>
    </li>
  );
}

void LegacyBatchRow;

/** Lo realmente cobrado de una tanda: sale de las compras pagadas, no de vendidas × precio (hay regalos y premios). */
function collectedOf(db: DB, batchId: string) {
  return db.orders.filter((o) => o.status === 'pagada').reduce((a, o) => a + o.items.filter((i) => i.batchId === batchId).reduce((x, i) => x + i.quantity * i.unitPrice, 0), 0);
}

function BatchRow({ batch, state, position, defaultBarCredit, solo = false, table = false }: { batch: Batch; state: ReturnType<typeof batchState>; position: number; defaultBarCredit: number; solo?: boolean; table?: boolean }) {
  const db = useDB();
  const d = useDraft({
    name: batch.name, description: batch.description ?? '', price: batch.price, quota: batch.quota, serviceFee: batch.serviceFee, free: !!batch.free,
    barCredit: batch.barCredit ?? null as number | null, entryUntil: batch.entryUntil ?? '', maxPerDni: batch.maxPerDni ?? null as number | null,
  });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const x = d.draft;
  const left = Math.max(0, x.quota - batch.sold - batch.reserved);
  const dirty = d.dirty;
  const tone = state === 'activa' ? 'ok' : state === 'agotada' ? 'bad' : 'neutral';
  const label = state === 'activa' ? 'Activa' : state === 'agotada' ? 'Agotada' : state === 'proxima' ? 'Próxima' : 'Cerrada';
  const barMode = x.barCredit === null ? 'inherit' : x.barCredit === 0 ? 'none' : 'custom';
  const effectiveBarCredit = x.barCredit === null ? defaultBarCredit : x.barCredit;

  async function save() {
    if (!x.name.trim()) { report({ ok: false, error: 'El nombre de la tanda es obligatorio.' }, ''); return; }
    if (!x.free && (!Number.isFinite(x.price) || x.price <= 0)) { report({ ok: false, error: 'Ingresá un precio mayor a 0 o activá Gratis.' }, ''); return; }
    if (!Number.isInteger(x.quota) || x.quota < batch.sold + batch.reserved) { report({ ok: false, error: `El cupo debe ser al menos ${batch.sold + batch.reserved}.` }, ''); return; }
    setBusy(true);
    const ch = d.changes() as Record<string, unknown>;
    if ('entryUntil' in ch) ch.entryUntil = ch.entryUntil || null;
    if ('name' in ch) ch.name = String(ch.name).trim();
    if (ch.entryUntil && !/^[0-2]\d:[0-5]\d$/.test(String(ch.entryUntil))) {
      report({ ok: false, error: 'La hora límite va como 02:30.' }, '');
      setBusy(false);
      return;
    }
    const ok = report(await api.updateBatch(batch.id, ch as Partial<Batch>), `${x.name.trim() || batch.name} guardada`);
    setBusy(false);
    if (ok) d.saved();
  }

  return (
    <li className="border-b border-line py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[15px] font-semibold">{x.name || batch.name}</h4>
            <Badge tone={tone}>{label}</Badge>
            {dirty && <Badge tone="warn">Sin guardar</Badge>}
          </div>
          <p className="mt-1 text-[13px] text-muted">{x.free ? 'Gratis' : money(x.price)} · quedan {left} · {effectiveBarCredit > 0 ? `${money(effectiveBarCredit)} de consumo` : 'sin consumo'}</p>
        </div>
        <Button size="sm" variant={editing ? 'ghost' : 'secondary'} aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <Icon name={editing ? 'close' : 'edit'} size={16} />{editing ? 'Cerrar' : 'Editar'}
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 sm:grid-cols-4">
        <div><span className="block text-[12px] text-muted">Cupo total</span><b className="num text-[15px]">{x.quota}</b></div>
        <div><span className="block text-[12px] text-muted">Vendidas</span><b className="num text-[15px]">{batch.sold}</b></div>
        <div><span className="block text-[12px] text-muted">Recaudado</span><b className="num text-[15px]">{x.free ? '—' : money(collectedOf(db, batch.id))}</b></div>
        <div className="col-span-3 sm:col-span-1"><Progress value={batch.sold} max={x.quota} label={`${batch.sold} de ${x.quota} vendidas`} /></div>
      </div>

      {editing && (
        <div className="mt-4 border-t border-line pt-4">
          <h5 className="mb-3 text-[13px] font-semibold tracking-wide text-muted">{solo ? 'Editar precio y cupo' : `Editar tanda ${position}`}</h5>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {!solo && <Field label="Nombre de la tanda"><input className="input" value={x.name} onChange={(e) => d.set({ name: e.target.value })} /></Field>}
            <Field label="Precio ($)">
              <div className="flex gap-1.5">
                {x.free ? <span className="input flex min-w-0 flex-1 items-center text-muted">Sin cobro</span> : <MoneyInput aria-label={`Precio ${batch.name}`} className="input num min-w-0 flex-1" value={x.price || ''} onChange={(e) => d.set({ price: Number(e.target.value) })} />}
                <button type="button" aria-pressed={x.free} onClick={() => d.set({ free: !x.free })} className={`min-h-12 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] px-4 text-[14px] font-semibold ${x.free ? 'bg-chrome text-on-chrome' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>Gratis</button>
              </div>
            </Field>
            {!table && <Field label="Cupo total" hint={batch.sold + batch.reserved ? `Mínimo ${batch.sold + batch.reserved} (lo ya vendido o reservado).` : undefined}><Stepper label="cupo total" min={batch.sold + batch.reserved} value={x.quota} onChange={(quota) => d.set({ quota })} /></Field>}
          <Field label="Descripción en la web" clear={() => d.set({ description: '' })} className="sm:col-span-2 lg:col-span-4"><input className="input" value={x.description} onChange={(e) => d.set({ description: e.target.value })} /></Field>
          </div>

          <details className="mt-3 rounded-[var(--radius-ctl)] border border-line">
            <summary className="cursor-pointer list-none px-3 py-2.5 text-[13px] font-semibold text-muted hover:text-ink">Opciones avanzadas</summary>
            <div className="grid gap-3 border-t border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="grid gap-2 sm:col-span-2 lg:col-span-4">
                <Choice name={`bc-mode-${batch.id}`} label="Consumo de esta tanda" value={barMode} columns={3} onChange={(mode) => d.set({ barCredit: mode === 'inherit' ? null : mode === 'none' ? 0 : (x.barCredit && x.barCredit > 0 ? x.barCredit : defaultBarCredit || 0) })}
                  options={[{ value: 'inherit', label: 'El de la entrada', detail: defaultBarCredit > 0 ? money(defaultBarCredit) : 'Sin consumo' }, { value: 'none', label: 'Sin consumo' }, { value: 'custom', label: 'Uno propio' }]} />
                {barMode === 'custom' && <Field label="Consumo propio por unidad"><MoneyInput className="input num" value={x.barCredit && x.barCredit > 0 ? x.barCredit : defaultBarCredit || ''} onChange={(e) => d.set({ barCredit: Number(e.target.value) })} /></Field>}
              </div>
              <Field label="Hora límite de ingreso" hint="Vacío: sin límite." clear={() => d.set({ entryUntil: '' })}><input className="input num" type="time" value={x.entryUntil} onChange={(e) => d.set({ entryUntil: e.target.value.trim() })} /></Field>
              {!x.free && <Field label="Costo de servicio" hint="0 = lo absorben ustedes"><MoneyInput className="input num" value={x.serviceFee} onChange={(e) => d.set({ serviceFee: Number(e.target.value) })} /></Field>}
            </div>
          </details>

          <div className={`mt-4 flex flex-wrap items-center gap-2 ${dirty ? STICKY_SAVE : ''}`}>
            {dirty && <Button variant="primary" loading={busy} onClick={save} className="flex-1 sm:flex-none">Guardar cambios</Button>}
            {dirty && <Button variant="ghost" onClick={d.discard}>Descartar</Button>}
            {!solo && batch.sold + batch.reserved === 0 && <span className="ml-auto"><ConfirmButton label="Borrar tanda" confirm="¿Borrar la tanda?" onConfirm={async () => report(await api.deleteBatch(batch.id), `${batch.name} borrada`)} /></span>}
          </div>
        </div>
      )}
    </li>
  );
}

const KINDS: { value: TicketKind; label: string; hint: string }[] = [
  { value: 'general', label: 'General', hint: 'Una persona, sin extras.' },
  { value: 'vip', label: 'VIP', hint: 'Una persona, con beneficios que describís abajo.' },
  { value: 'mesa', label: 'Mesa', hint: 'Una compra = varias personas, cada una con su QR.' },
];

const defaultName = (k: TicketKind) => KINDS.find((o) => o.value === k)?.label ?? 'General';
const DEFAULT_NAMES = KINDS.map((k) => defaultName(k.value));

/** Alta de un tipo de entrada con su primera tanda: sin tanda no se puede vender. */
function NewTypeForm({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<TicketKind>('general');
  const [f, setF] = useState({ name: 'General', batchDescription: '', peoplePerUnit: 1, barCredit: 0, maxPerOrder: 10, price: 0, quota: 100, serviceFee: 0, free: false });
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
      quota: k === 'mesa' ? 1 : x.quota === 1 ? 100 : x.quota,
    }));
  }
  async function create() {
    if (!f.name.trim()) { report({ ok: false, error: 'El nombre de la entrada es obligatorio.' }, ''); return; }
    if (!Number.isInteger(f.maxPerOrder) || f.maxPerOrder < 1) { report({ ok: false, error: 'El máximo por persona debe ser al menos 1.' }, ''); return; }
    if (kind === 'mesa' && (!Number.isInteger(f.peoplePerUnit) || f.peoplePerUnit < 2)) { report({ ok: false, error: 'Una mesa debe tener al menos 2 personas.' }, ''); return; }
    if (!Number.isInteger(f.quota) || f.quota < 1) { report({ ok: false, error: 'El cupo debe ser al menos 1.' }, ''); return; }
    if (!f.free && (!Number.isFinite(f.price) || f.price <= 0)) { report({ ok: false, error: 'Ingresá un precio mayor a 0 o activá Gratis.' }, ''); return; }
    setBusy(true);
    const res = await api.createTicketType(
      { name: f.name.trim(), kind, description: '', peoplePerUnit: f.peoplePerUnit, barCredit: f.barCredit, maxPerOrder: f.maxPerOrder },
      // Sin tandas: la única lleva el nombre del ítem. Si después dividen en tandas, la nombran ahí.
      { name: f.name.trim(), description: f.batchDescription.trim(), price: f.price, quota: f.quota, serviceFee: f.free ? 0 : f.serviceFee, free: f.free },
    );
    setBusy(false);
    if (report(res, `${f.name} creada con su primera tanda`)) onDone();
  }
  const people = f.quota * (kind === 'mesa' ? f.peoplePerUnit : 1);
  return (
    <Card as="section" className="border-chrome/50">
      <h2 className="text-lg font-semibold">Nueva entrada</h2>
      <div className="mt-4"><Choice name="kind" label="¿Qué tipo de entrada es?" value={kind} onChange={pick} options={KINDS.map((k) => ({ value: k.value, label: k.label, detail: k.hint }))} /></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Nombre en la web"><input id="nt-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="General" /></Field>
        <Field label="Máximo por persona" hint="Vale por compra y sumando todas las compras de la misma persona (mismo DNI)."><Stepper id="nt-max" label="máximo por persona" min={1} max={100} value={f.maxPerOrder} onChange={(maxPerOrder) => setF({ ...f, maxPerOrder })} /></Field>
        {kind === 'mesa' && <Field label="Personas por mesa"><Stepper id="nt-people" label="personas por mesa" min={2} max={100} value={f.peoplePerUnit} onChange={(peoplePerUnit) => setF({ ...f, peoplePerUnit })} /></Field>}
        <Field label="Consumo por defecto ($)" hint="Cada tanda puede heredarlo o cambiarlo"><MoneyInput id="nt-credit" className="input num" value={f.barCredit} onChange={num('barCredit')} /></Field>
      </div>
      <Field label="Descripción en la web (opcional)" clear={() => setF({ ...f, batchDescription: '' })} className="mt-3"><input id="nt-batch-desc" className="input" value={f.batchDescription} onChange={(e) => setF({ ...f, batchDescription: e.target.value })} /></Field>

      <h3 className="mt-6 text-[15px] font-semibold">Precio y cupo</h3>
      <p className="text-[13px] text-muted">Sin tandas. Si después querés que el precio suba por tandas, lo dividís desde la tarjeta.</p>
      <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))]">
        <Field label="Precio ($)">
          <div className="flex gap-1.5">
            {f.free ? <span className="input flex min-w-0 flex-1 items-center text-muted">Sin cobro</span>
              : <MoneyInput id="nt-price" className="input num min-w-0 flex-1" value={f.price || ''} onChange={num('price')} placeholder="15.000" />}
            <button type="button" aria-pressed={f.free} onClick={() => setF({ ...f, free: !f.free, maxPerOrder: !f.free ? 1 : f.maxPerOrder })}
              className={`min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] px-3 text-[13px] font-semibold ${f.free ? 'bg-chrome text-black' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>Gratis</button>
          </div>
        </Field>
        {kind === 'mesa' ? <p className="self-end pb-3 text-[13px] text-muted">Cada mesa es única: se carga una por una, con su nombre.</p> : <Field label="Cupo"><Stepper id="nt-quota" label="cupo" min={1} value={f.quota} onChange={(quota) => setF({ ...f, quota })} /></Field>}
        {!f.free && <Field label="Cargo de servicio ($)" hint="0 = lo absorben ustedes"><MoneyInput id="nt-fee" className="input num" value={f.serviceFee} onChange={num('serviceFee')} /></Field>}
      </div>
      <p className="mt-4 rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-3 text-[15px]">
        En la web: <b>{f.name || 'Sin nombre'}</b> · {f.free ? <b>Gratis</b> : f.price > 0 ? <b className="num">{money(f.price + f.serviceFee)}</b> : 'sin precio'}{!f.free && f.serviceFee > 0 && <span className="text-muted"> (incluye {money(f.serviceFee)} de servicio)</span>} · {people} {people === 1 ? 'lugar' : 'lugares'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" loading={busy} onClick={create}>Crear entrada</Button>
        <Button variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </Card>
  );
}

/**
 * Agregar tandas. Con una sola ("sin tandas"), es "Dividir en tandas" y se nombran las dos: la actual y la nueva.
 * Sin ninguna, es ponerle precio al ítem para que se pueda vender.
 */
function NewBatch({ type, batches }: { type: TicketType; batches: Batch[] }) {
  const count = batches.length;
  const last = batches.at(-1);
  const lastPrice = last && !last.free ? last.price : 0;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', description: '', current: '', price: 0, quota: 100, serviceFee: 0, free: false });
  const [busy, setBusy] = useState(false);
  const label = count === 0 ? 'Ponerle precio' : count === 1 ? 'Dividir en tandas' : 'Agregar tanda';
  if (!open)
    return (
      <Button size="sm" className="mt-3" onClick={() => {
        setF({ name: count === 0 ? type.name : `Tanda ${count + 1}`, description: '', current: count === 1 && batches[0]!.name !== type.name ? batches[0]!.name : 'Tanda 1',
          price: lastPrice ? Math.round((lastPrice * 1.2) / 500) * 500 : 0, quota: 100, serviceFee: 0, free: false });
        setOpen(true);
      }}>{label}</Button>
    );
  async function save() {
    const batchName = (count === 0 ? type.name : f.name).trim();
    if (!batchName) { report({ ok: false, error: 'El nombre de la tanda es obligatorio.' }, ''); return; }
    if (count === 1 && !f.current.trim()) { report({ ok: false, error: 'El nombre de la tanda actual es obligatorio.' }, ''); return; }
    if (!Number.isInteger(f.quota) || f.quota < 1) { report({ ok: false, error: 'El cupo debe ser al menos 1.' }, ''); return; }
    if (!f.free && (!Number.isFinite(f.price) || f.price <= 0)) { report({ ok: false, error: 'Ingresá un precio mayor a 0 o activá Gratis.' }, ''); return; }
    setBusy(true);
    // Al dividir, la tanda que ya existía toma su propio nombre (antes llevaba el del ítem).
    if (count === 1 && f.current.trim() && f.current.trim() !== batches[0]!.name) {
      const r = await api.updateBatch(batches[0]!.id, { name: f.current.trim() });
      if (!report(r, '')) { setBusy(false); return; }
    }
    const res = await api.createBatch(type.id, { name: batchName, description: f.description.trim(), price: f.price, quota: type.kind === 'mesa' ? 1 : f.quota, serviceFee: f.free ? 0 : f.serviceFee, free: f.free });
    setBusy(false);
    if (report(res, count ? `${f.name} agregada a ${type.name}` : `${type.name} ya tiene precio`)) setOpen(false);
  }
  return (
    <div className="mt-3 rounded-[var(--radius-ctl)] border border-line-strong p-4">
      <p className="mb-3 text-[15px] font-semibold">{count === 0 ? `Precio de ${type.name}` : count === 1 ? `Dividir ${type.name} en tandas` : `Nueva tanda de ${type.name}`}</p>
      {count === 1 && <Field label="Nombre de la tanda actual" hint={`Se vende primero. Hoy en la web dice “${type.name}”.`} className="mb-3 max-w-xs"><input className="input" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>}
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr))]">
        {count > 0 && <Field label={count === 1 ? 'Nombre de la nueva' : 'Nombre'}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>}
        <Field label="Descripción en la web" clear={() => setF({ ...f, description: '' })}><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Precio ($)" hint={lastPrice ? `La anterior: ${money(lastPrice)}` : undefined}>
          <div className="flex gap-1.5">
            {f.free ? <span className="input flex min-w-0 flex-1 items-center text-muted">Sin cobro</span>
              : <MoneyInput className="input num min-w-0 flex-1" value={f.price || ''} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} />}
            <button type="button" aria-pressed={f.free} onClick={() => setF({ ...f, free: !f.free })}
              className={`min-h-11 shrink-0 cursor-pointer rounded-[var(--radius-ctl)] px-3 text-[13px] font-semibold ${f.free ? 'bg-chrome text-black' : 'text-muted ring-1 ring-line-strong hover:text-ink'}`}>Gratis</button>
          </div>
        </Field>
        {type.kind !== 'mesa' && <Field label="Cupo"><Stepper label="cupo" min={1} value={f.quota} onChange={(quota) => setF({ ...f, quota })} /></Field>}
        {!f.free && <Field label="Cargo de servicio ($)"><MoneyInput className="input num" value={f.serviceFee} onChange={(e) => setF({ ...f, serviceFee: Number(e.target.value) })} /></Field>}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="primary" loading={busy} onClick={save}>{count === 0 ? 'Guardar precio' : 'Guardar tanda'}</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </div>
  );
}
