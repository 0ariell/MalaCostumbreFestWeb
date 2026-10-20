import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import type { Result } from '@/lib/domain/types';

/**
 * Selección múltiple del panel: casillas en cada fila, "Seleccionar todas" y una barra abajo con lo que se puede hacer
 * con las elegidas. Una sola forma en todas las secciones (Entradas, Accesos, Públicas, Carta, Bloqueados, Transferencias…).
 */
export function useSelection(ids: string[]) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const key = ids.join('|');
  // Lo que deja de estar en la lista (se borró, se filtró) se saca de la selección.
  useEffect(() => {
    setPicked((cur) => { const valid = new Set(ids); const next = new Set([...cur].filter((x) => valid.has(x))); return next.size === cur.size ? cur : next; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const toggle = useCallback((id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const setAll = useCallback((on: boolean) => setPicked(on ? new Set(ids) : new Set()), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = useCallback(() => setPicked(new Set()), []);
  const list = useMemo(() => ids.filter((x) => picked.has(x)), [key, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  return { has: (id: string) => picked.has(id), toggle, setAll, clear, list, count: list.length, total: ids.length, all: ids.length > 0 && list.length === ids.length, some: list.length > 0 && list.length < ids.length };
}
export type Selection = ReturnType<typeof useSelection>;

/** Casilla de una fila. El área tocable es de 44 px aunque la casilla se vea chica. */
export function SelectBox({ checked, onChange, label, indeterminate = false }: { checked: boolean; onChange: () => void; label: string; indeterminate?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = indeterminate; }, [indeterminate]);
  return (
    <label className="-m-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-[var(--radius-ctl)] hover:bg-surface-2">
      <input ref={ref} type="checkbox" className="size-5 cursor-pointer accent-violet" checked={checked} onChange={onChange} aria-label={label} />
    </label>
  );
}

/** "Seleccionar todas": va arriba de la lista. */
export function SelectAll({ sel, noun }: { sel: Selection; noun: string }) {
  if (sel.total < 2) return null;
  return (
    <div className="flex min-h-11 items-center gap-3 border-b border-line pb-2 text-[14px] text-muted">
      <SelectBox checked={sel.all} indeterminate={sel.some} onChange={() => sel.setAll(!sel.all)} label={sel.all ? `Quitar la selección de ${noun}` : `Seleccionar todas: ${noun}`} />
      <span>{sel.count ? `${sel.count} de ${sel.total} elegidas` : `Seleccionar todas (${sel.total})`}</span>
    </div>
  );
}

/**
 * Barra fija abajo con las acciones para las elegidas. Aparece solo con algo elegido.
 * En el celular queda arriba de la barra de navegación.
 */
export function BulkBar({ sel, noun, children }: { sel: Selection; noun: string; children: ReactNode }) {
  if (!sel.count) return null;
  return (
    <>
    {/* Espacio para que la barra no tape la última fila. */}
    <div aria-hidden className="h-36 lg:h-24" />
    <div role="region" aria-label={`Acciones para ${sel.count} ${noun}`} className="fixed inset-x-3 bottom-[calc(var(--bottom-nav)+12px+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-3xl rounded-[var(--radius-box)] border border-line-strong bg-surface-3 px-3 py-2.5 lg:left-[296px] lg:right-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto px-1 text-[15px] font-semibold"><span className="num">{sel.count}</span> {sel.count === 1 ? noun.replace(/s$/, '') : noun}</p>
        {children}
        <Button size="sm" variant="ghost" onClick={sel.clear}>Cancelar</Button>
      </div>
    </div>
    </>
  );
}

/**
 * Hace lo mismo con varias, de a una (para lo que la base hace de a una), y avisa una sola vez cómo salió.
 * Devuelve cuántas salieron bien.
 */
export async function runBulk<T>(items: T[], fn: (item: T) => Promise<Result<unknown>>, labelOf: (item: T) => string, done: string): Promise<number> {
  let okCount = 0;
  const failed: string[] = [];
  for (const it of items) {
    const r = await fn(it);
    if (r.ok) okCount++; else failed.push(`${labelOf(it)}: ${r.error}`);
  }
  if (!failed.length) toast(`${done} (${okCount}).`);
  else toast(`${okCount ? `${okCount} listas. ` : ''}No se pudo con ${failed.length}: ${failed.slice(0, 2).join(' · ')}${failed.length > 2 ? '…' : ''}`, 'bad');
  return okCount;
}
