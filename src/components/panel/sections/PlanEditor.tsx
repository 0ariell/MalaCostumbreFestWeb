import { useRef, useState, type KeyboardEvent } from 'react';
import { api } from '@/lib/data';
import { events } from '@/lib/data/supabase/events';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, Choice, Field } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { moveSpot, newSpot, spotLabel, planWarnings, sanitizePlan, SPOT_LIMITS, type Spot } from '@/lib/domain/venuePlan';
import { useBaseDB } from './shared';
import { useDraft } from '../useDraft';

const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Editor del plano del lugar (F6.3). El dueño sube la imagen del lugar y pone las mesas encima: las agrega, las
 * arrastra (o las mueve con las flechas), les pone número, forma y tamaño, y elige qué entrada de mesa vende cada una.
 * Lo que guarda es lo mismo que dibuja la web pública (PlanMap).
 */
export function PlanEditor() {
  const db = useBaseDB();
  const mesas = db.ticketTypes.filter((t) => t.kind === 'mesa' && !t.archivedAt);
  const names = Object.fromEntries(db.ticketTypes.filter((t) => t.kind === 'mesa').map((t) => [t.id, t.name]));
  const saved = sanitizePlan(db.settings.venuePlan, names);
  // `old`: hay guardado un plano de una versión vieja de la web (ya no se muestra); "Quitar plano" + Guardar lo borra.
  const draft = useDraft({ image: saved?.image ?? '', ratio: saved?.ratio ?? 0, tables: saved?.tables ?? [] as Spot[], old: !saved && !!db.settings.venuePlan });
  const { image, ratio, tables, old } = draft.draft;
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const fresh = useRef(false);
  const resizing = useRef<string | null>(null);
  const current = tables.find((t) => t.id === sel);
  const plan = { layout: 'image' as const, image, tables };
  const warnings = image ? planWarnings(plan, mesas.map((m) => m.id)) : [];
  const missing = mesas.filter((m) => !tables.some((t) => t.ticketTypeId === m.id));

  const setTables = (next: Spot[]) => draft.set({ tables: next });
  const update = (id: string, patch: Partial<Spot>) => setTables(tables.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    const result = await events.uploadCover(file);
    if (result.ok) { fresh.current = true; draft.set({ image: result.value, ratio: 0 }); }
    else report(result, '');
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    // Una mesa que apunta a una entrada que ya no existe se guarda como dibujo (si no, la base rechaza todo el plano).
    const clean = tables.map((t) => (t.ticketTypeId && !names[t.ticketTypeId] ? (({ ticketTypeId: _gone, ...rest }) => rest)(t) : t));
    const venuePlan = image ? { layout: 'image' as const, image, ...(ratio ? { ratio } : {}), tables: clean } : null;
    if (report(await api.updateSettings({ venuePlan }), 'Plano guardado')) draft.saved();
    setBusy(false);
  }

  function add(ticketTypeId?: string, label?: string) {
    const spot = newSpot({ layout: 'image', image, ratio, tables }, ticketTypeId, label);
    setTables([...tables, spot]);
    setSel(spot.id);
  }

  function addMissing() {
    let next = tables;
    for (const m of missing) next = [...next, newSpot({ layout: 'image', image, ratio, tables: next }, m.id, spotLabel(m.name))];
    setTables(next);
  }

  /** Posición (en %) del puntero dentro del plano. */
  function at(e: { clientX: number; clientY: number }) {
    const box = board.current!.getBoundingClientRect();
    return { x: round1(clamp((e.clientX - box.left) * 100 / box.width, 0, 100)), y: round1(clamp((e.clientY - box.top) * 100 / box.height, 0, 100)) };
  }

  /** Tamaño a partir de la esquina que se arrastra (la mesa crece hacia los dos lados, desde su centro). */
  function sizeFrom(s: Spot, p: { x: number; y: number }) {
    return { w: round1(clamp(Math.abs(p.x - s.x) * 2, SPOT_LIMITS.min, SPOT_LIMITS.max)), h: round1(clamp(Math.abs(p.y - s.y) * 2, SPOT_LIMITS.min, SPOT_LIMITS.max)) };
  }

  function onKey(e: KeyboardEvent, s: Spot) {
    const step = e.shiftKey ? 5 : 0.5;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    // Con Alt, las flechas cambian el tamaño en vez de mover.
    if (e.altKey) {
      update(s.id, { w: round1(clamp(s.w + d[0], SPOT_LIMITS.min, SPOT_LIMITS.max)), h: round1(clamp(s.h - d[1], SPOT_LIMITS.min, SPOT_LIMITS.max)) });
      return;
    }
    const moved = moveSpot(s, d[0], d[1]);
    update(s.id, { x: moved.x, y: moved.y });
  }

  return <Card className="mt-4">
    <CardTitle>Plano del lugar</CardTitle>
    <p className="mb-3 text-sm text-muted">Subí la imagen del lugar y poné las mesas encima. Las que tengan una entrada de mesa se pueden reservar tocándolas en la web.</p>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}>{image ? 'Cambiar imagen' : 'Subir plano'}</Button>
      {(image || old) && <Button variant="ghost" disabled={busy} onClick={() => { draft.set({ image: '', ratio: 0, tables: [], old: false }); setSel(''); }}>Quitar plano</Button>}
      <Button variant="primary" disabled={busy || !draft.dirty} onClick={save}>Guardar plano</Button>
      {draft.dirty && <Button variant="ghost" disabled={busy} onClick={() => { draft.discard(); setSel(''); }}>Descartar cambios</Button>}
    </div>

    {image && <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div>
        <p id="plano-ayuda" className="mb-2 text-[13px] text-muted">Arrastrá una mesa para moverla, o elegila y tocá dónde va. Para cambiarle el tamaño, arrastrá la esquina de la mesa elegida. Con el teclado: flechas para mover y Alt + flechas para el tamaño (con Mayúscula, más rápido).</p>
        <div ref={board} aria-describedby="plano-ayuda"
          className="relative w-full overflow-hidden rounded-[var(--radius-box)] border border-line-strong bg-black"
          style={ratio ? { aspectRatio: String(ratio) } : undefined}
          // Con un toque (click), no al apoyar el dedo: así deslizar sobre el plano desplaza la página sin mover la mesa.
          onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'IMG') { if (current) update(current.id, at(e)); } }}>
          <img src={image} alt="Plano de la fecha" draggable={false} className={`block w-full select-none ${ratio ? 'h-full object-fill' : 'h-auto'}`}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (fresh.current && img.naturalWidth && img.naturalHeight) { fresh.current = false; draft.set({ ratio: Math.round(img.naturalWidth / img.naturalHeight * 1000) / 1000 }); }
            }} />
          {tables.map((s) => {
            const on = s.id === sel;
            return <button key={s.id} type="button" aria-pressed={on} aria-label={`Mesa ${s.n}${s.ticketTypeId ? `, vende ${names[s.ticketTypeId] ?? 'una entrada que ya no está'}` : ', solo dibujo'}. Posición ${s.x} % y ${s.y} %`}
              style={{ left: `${s.x - s.w / 2}%`, top: `${s.y - s.h / 2}%`, width: `${s.w}%`, height: `${s.h}%`, borderRadius: s.shape === 'round' ? '9999px' : '8px' }}
              className={`absolute grid cursor-grab touch-none place-items-center border-2 text-xs font-bold leading-none active:cursor-grabbing ${on ? 'z-10 border-chrome bg-chrome text-on-chrome' : s.ticketTypeId ? 'border-white bg-black/60 text-white' : 'border-dashed border-white/60 bg-black/40 text-white/80'}`}
              onFocus={() => setSel(s.id)}
              onKeyDown={(e) => onKey(e, s)}
              onPointerDown={(e) => {
                e.stopPropagation(); setSel(s.id);
                // Se guarda dónde se la agarró, para que no salte al centro del dedo.
                const p = at(e); drag.current = { id: s.id, dx: s.x - p.x, dy: s.y - p.y };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const d = drag.current; if (d?.id !== s.id) return;
                const p = at(e); update(s.id, { x: round1(clamp(p.x + d.dx, 0, 100)), y: round1(clamp(p.y + d.dy, 0, 100)) });
              }}
              onPointerUp={() => { drag.current = null; }}
              onPointerCancel={() => { drag.current = null; }}>
              <span className="pointer-events-none">{s.n}</span>
            </button>;
          })}
          {current && <span aria-hidden title="Arrastrá para cambiar el tamaño"
            style={{ left: `${current.x + current.w / 2}%`, top: `${current.y + current.h / 2}%` }}
            className="absolute z-20 size-4 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize touch-none rounded-[4px] border-2 border-black bg-chrome shadow before:absolute before:-inset-3 before:content-['']"
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); resizing.current = current.id; }}
            onPointerMove={(e) => { if (resizing.current !== current.id) return; update(current.id, sizeFrom(current, at(e))); }}
            onPointerUp={() => { resizing.current = null; }}
            onPointerCancel={() => { resizing.current = null; }} />}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={tables.length >= SPOT_LIMITS.maxSpots} onClick={() => add()}>Agregar mesa</Button>
          {missing.length > 0 && <Button variant="secondary" disabled={tables.length + missing.length > SPOT_LIMITS.maxSpots} onClick={addMissing}>
            {missing.length === 1 ? 'Sumar la mesa que falta' : `Sumar las ${missing.length} mesas que faltan`}
          </Button>}
        </div>

        {warnings.length > 0 && <ul className="flex flex-col gap-1 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-3 py-2 text-[13px] text-warn-ink">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>}

        {current ? <fieldset className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line-strong p-3">
          <legend className="px-1 text-sm font-semibold">Mesa {current.n}</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Número o nombre"><input className="input" value={current.n} maxLength={SPOT_LIMITS.maxLabel}
              onChange={(e) => update(current.id, { n: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) update(current.id, { n: '?' }); }} /></Field>
            <Field label="Entrada que la vende"><select className="input" value={current.ticketTypeId ?? ''} onChange={(e) => {
              const { ticketTypeId: _old, ...rest } = current;
              setTables(tables.map((t) => (t.id === current.id ? (e.target.value ? { ...rest, ticketTypeId: e.target.value } : rest) : t)));
            }}>
              <option value="">Ninguna (solo dibujo)</option>
              {mesas.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              {current.ticketTypeId && !mesas.some((m) => m.id === current.ticketTypeId) && <option value={current.ticketTypeId}>{names[current.ticketTypeId] ? `${names[current.ticketTypeId]} (archivada)` : 'Una entrada que ya no está'}</option>}
            </select></Field>
          </div>
          <Choice name="forma-mesa" label="Forma" value={current.shape} onChange={(shape) => update(current.id, { shape })}
            options={[{ value: 'rect', label: 'Rectangular' }, { value: 'round', label: 'Redonda' }]} />
          <div className="grid grid-cols-2 gap-3">
            {(['w', 'h'] as const).map((k) => <Field key={k} label={k === 'w' ? 'Ancho (% del plano)' : 'Alto (% del plano)'}>
              <input className="input" type="number" inputMode="decimal" step={0.5} min={SPOT_LIMITS.min} max={SPOT_LIMITS.max} value={current[k]}
                onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) update(current.id, { [k]: round1(clamp(v, SPOT_LIMITS.min, SPOT_LIMITS.max)) }); }} />
            </Field>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={tables.length >= SPOT_LIMITS.maxSpots} onClick={() => {
              const copy = newSpot({ layout: 'image', image, tables });
              // Abajo de la original; si no entra, arriba.
              const down = current.y + current.h + 1 <= 100;
              const placed = moveSpot({ ...copy, w: current.w, h: current.h, shape: current.shape, x: current.x, y: current.y }, 0, (down ? 1 : -1) * (current.h + 1));
              setTables([...tables, placed]); setSel(placed.id);
            }}>Duplicar abajo</Button>
            {tables.some((t) => t.w !== current.w || t.h !== current.h) && <Button variant="secondary" size="sm"
              onClick={() => setTables(tables.map((t) => ({ ...t, w: current.w, h: current.h })))}>Mismo tamaño en todas</Button>}
            <Button variant="danger" size="sm" onClick={() => { setTables(tables.filter((t) => t.id !== current.id)); setSel(''); }}>Quitar mesa</Button>
          </div>
        </fieldset> : <p className="text-sm text-muted">{tables.length ? 'Tocá una mesa del plano para editarla.' : 'Todavía no hay mesas en el plano.'}</p>}

        {tables.length > 0 && <div>
          <p className="mb-1.5 text-sm font-medium">Mesas en el plano ({tables.length})</p>
          <ul className="flex flex-wrap gap-1.5">
            {tables.map((t) => <li key={t.id}><button type="button" aria-pressed={t.id === sel} onClick={() => setSel(t.id)}
              className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${t.id === sel ? 'border-chrome bg-chrome text-on-chrome' : 'border-line-strong text-ink hover:bg-surface-2'}`}>
              {t.n}{!t.ticketTypeId && <span className="font-normal opacity-70"> · dibujo</span>}
            </button></li>)}
          </ul>
        </div>}
      </div>
    </div>}
  </Card>;
}
