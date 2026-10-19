import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { EmptyState, Modal } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { bar } from '@/lib/door/bar';
import type { StockKind, StockRow } from '@/lib/domain/barControl';

const KINDS: { id: StockKind; label: string; hint: string }[] = [
  { id: 'apertura', label: 'Al abrir', hint: 'Contá cuántas hay de cada una antes de empezar a vender.' },
  { id: 'reposicion', label: 'Entraron', hint: 'Cargá solo las que entraron desde el depósito durante la noche.' },
  { id: 'merma', label: 'Rotas o regaladas', hint: 'Cargá solo las que se rompieron, se regalaron o se usaron sin venta.' },
  { id: 'cierre', label: 'Al cerrar', hint: 'Contá cuántas quedan de cada una al terminar la noche.' },
];

/**
 * Inventario de los productos que se cuentan (botellas, cervezas). Al abrir y al cerrar se cuenta lo que hay;
 * el sistema compara con lo que se vendió y muestra cuántas faltan. Sirve en el celular del encargado y en el panel.
 */
export function StockCount({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [rows, setRows] = useState<StockRow[] | null>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<StockKind>('apertura');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const refs = useRef<Record<string, string>>({});
  const load = useCallback(async () => {
    const r = await bar.stock();
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { if (open) { setRows(null); setKind('apertura'); void load(); } }, [open, load]);
  // Al cambiar el tipo de conteo, se arma la lista: apertura y cierre parten de lo ya contado; entradas y mermas, vacías.
  useEffect(() => {
    if (!rows) return;
    const next: Record<string, string> = {};
    for (const r of rows) {
      const current = kind === 'apertura' ? r.opening : kind === 'cierre' ? r.closing : null;
      next[r.id] = current === null ? '' : String(current);
    }
    setValues(next);
    refs.current = {};
  }, [kind, rows]);

  const info = KINDS.find((k) => k.id === kind)!;
  const filled = useMemo(() => (rows ?? []).filter((r) => values[r.id] !== undefined && values[r.id] !== '' && Number.isInteger(Number(values[r.id])) && Number(values[r.id]) >= 0), [rows, values]);
  // Solo se mandan los renglones que cambiaron respecto de lo ya guardado.
  const changed = useMemo(() => filled.filter((r) => {
    const current = kind === 'apertura' ? r.opening : kind === 'cierre' ? r.closing : null;
    return current === null || Number(values[r.id]) !== current;
  }), [filled, kind, values]);

  async function save() {
    setBusy(true);
    const items = changed.map((r) => ({ productId: r.id, qty: Number(values[r.id]), ref: (refs.current[r.id] ??= crypto.randomUUID()) }));
    const r = await bar.countStock(kind, items);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    toast(`Guardado: ${items.length} ${items.length === 1 ? 'producto' : 'productos'}.`);
    await load();
    onSaved?.();
  }

  return (
    <Modal open={open} onClose={onClose} title="Inventario">
      <div role="radiogroup" aria-label="Qué vas a contar" className="grid grid-cols-2 gap-2">
        {KINDS.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)}
            className={`min-h-12 cursor-pointer rounded-[var(--radius-ctl)] border px-3 text-[15px] font-semibold ${kind === k.id ? 'border-chrome bg-chrome/15 ring-1 ring-chrome' : 'border-line-strong text-muted hover:bg-surface-2'}`}>{k.label}</button>
        ))}
      </div>
      <p className="text-[15px] text-muted">{info.hint}</p>
      {error && !rows && <ErrorState title="No pudimos cargar el inventario." message={error} retry={() => void load()} />}
      {!rows && !error && <SkeletonGroup label="Cargando el inventario"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></SkeletonGroup>}
      {rows && rows.length === 0 && <EmptyState title="Todavía no hay productos que se cuenten">Un dueño marca cuáles (botellas, cervezas) en Panel → Barra: carta y ventas.</EmptyState>}
      {rows && rows.length > 0 && (
        <ul>
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0">
              <label htmlFor={`stock-${r.id}`} className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold">{r.name}</span>
                <span className="block text-[13px] text-muted">
                  {kind === 'cierre' && r.should !== null ? `Debería quedar ${r.should}` : kind === 'apertura' && r.opening !== null ? `Contaste ${r.opening} al abrir` : kind === 'reposicion' && r.restocks ? `Ya cargaste ${r.restocks}` : kind === 'merma' && r.shrink ? `Ya cargaste ${r.shrink}` : r.units > 1 ? `Cada venta gasta ${r.units}` : ' '}
                </span>
              </label>
              <input id={`stock-${r.id}`} inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="input num h-14 w-24 text-center text-xl"
                value={values[r.id] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [r.id]: e.target.value.replace(/\D/g, '').slice(0, 5) }))} />
            </li>
          ))}
        </ul>
      )}
      {rows && rows.length > 0 && <Button variant="primary" className="h-14 text-[17px]" loading={busy} disabled={changed.length === 0} onClick={() => void save()}>{changed.length ? `Guardar ${changed.length} ${changed.length === 1 ? 'conteo' : 'conteos'}` : 'Guardar'}</Button>}
    </Modal>
  );
}
