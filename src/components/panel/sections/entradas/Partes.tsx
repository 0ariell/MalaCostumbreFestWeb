import { useState } from 'react';
import { api } from '@/lib/data';
import { batchesOf } from '@/lib/domain/batches';
import { isExtra } from '@/lib/domain/extras';
import type { DB, TicketType } from '@/lib/domain/types';
import { Button } from '@/components/ui/Button';
import { Card, Field, Modal } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';
import { report } from '@/components/ui/toast';
import { BulkBar, SelectAll, SelectBox, useSelection } from '../../Bulk';

/** Lo único que se usa del envío de un formulario. */
export type Submit = { preventDefault(): void };
/**
 * Mesa vendida por fuera de la web (en mano, por WhatsApp): queda "Vendida" en la web y en el mapa y nadie la puede comprar.
 * Se puede volver a poner a la venta. Si ya se vendió por la web, no hace falta (ni se puede) marcarla.
 */
export function SoldOutsideSheet({ type, onDone }: { type: TicketType; onDone: () => void }) {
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
export const SECTORS = [{ id: 'comun', label: 'Sala común' }, { id: 'vip', label: 'VIP' }, { id: 'extra', label: 'Adicionales' }] as const;
/**
 * Ordenar las entradas como aparecen en la web: cada sector por separado (la web los muestra en secciones distintas).
 * Flechas para subir y bajar (andan con el dedo y con el teclado). Recién al guardar se aplica, en una sola vez.
 */
export function OrderEditor({ types, onDone }: { types: TicketType[]; onDone: () => void }) {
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
                      {(t.active === false || t.sellable === false) && <span className="block text-[13px] text-muted">{t.active === false ? 'Oculta en la web' : isExtra(t) ? 'Solo viene con una entrada' : 'Solo se regala: no aparece en la web'}</span>}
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
export function Archived({ db, types, onHide }: { db: DB; types: TicketType[]; onHide: () => void }) {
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
