import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { EmptyState, Modal } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { activeEventId } from '@/config/supabase';
import { bar } from '@/lib/door/bar';
import { startValue, stockDifferences, stockHint, type StockKind, type StockRow } from '@/lib/domain/barControl';
import { money } from '@/lib/domain/money';
import { barCategoryLabel } from '@/lib/domain/types';
import { useLiveRefresh } from '@/lib/realtime/changes';

const KINDS: { id: StockKind; label: string; hint: string }[] = [
  { id: 'apertura', label: 'Al abrir', hint: 'Contá cuántas hay de cada una antes de empezar a vender.' },
  { id: 'reposicion', label: 'Entraron', hint: 'Cargá solo las que entraron desde el depósito. Los botones +6, +12 y +24 suman una caja.' },
  { id: 'merma', label: 'Rotas o regaladas', hint: 'Cargá solo las que se rompieron, se regalaron o se usaron sin venta.' },
  { id: 'cierre', label: 'Al cerrar', hint: 'Contá cuántas quedan de cada una. Anotá lo que ves: la diferencia aparece al guardar.' },
];
const PACKS = [6, 12, 24];
const MAX = 99999;

type Draft = { values: Record<string, string>; touched: string[]; refs: Record<string, string> };
const draftKey = (kind: StockKind) => `mc-stock-${activeEventId}-${kind}`;
function readDraft(kind: StockKind): Draft | null {
  try { const d = JSON.parse(localStorage.getItem(draftKey(kind)) || 'null'); return d && typeof d.values === 'object' ? d : null; } catch { return null; }
}
function writeDraft(kind: StockKind, d: Draft | null) {
  try { d && d.touched.length ? localStorage.setItem(draftKey(kind), JSON.stringify(d)) : localStorage.removeItem(draftKey(kind)); } catch { /* sin almacenamiento */ }
}
const clean = (v: string) => v.replace(/\D/g, '').slice(0, 5);

/**
 * Inventario de los productos que se cuentan (botellas, cervezas), pensado para el celular del encargado de noche:
 * botones grandes de − y +, cajas de 6/12/24 para lo que entra, buscador y grupos por categoría.
 * Lo que se va escribiendo queda guardado en el celular (si se bloquea o se cierra, no se pierde) y la lista
 * se actualiza en vivo sin pisar lo que ya escribiste. El cierre es a ciegas: la diferencia se ve al guardar.
 */
export function StockCount({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [rows, setRows] = useState<StockRow[] | null>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<StockKind>('apertura');
  const [values, setValues] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof stockDifferences> | null>(null);
  const refs = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await bar.stock();
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, []);
  useEffect(() => { if (open) { setRows(null); setResult(null); setQ(''); void load(); } }, [open, load]);
  useLiveRefresh(['bar_stock_counts', 'bar_sales', 'bar_products'], () => { if (open) void load(); }, 20_000);

  // Al cambiar de tipo: se recupera lo que se había escrito (borrador) y el resto arranca de lo ya contado.
  useEffect(() => {
    const d = readDraft(kind);
    refs.current = d?.refs ?? {};
    setTouched(new Set(d?.touched ?? []));
    setValues(d?.values ?? {});
    setResult(null);
  }, [kind]);
  // Cuando llega la lista (o se actualiza en vivo), solo cambian los renglones que la persona no tocó.
  useEffect(() => {
    if (!rows) return;
    setValues((cur) => {
      const next = { ...cur };
      for (const r of rows) if (!touched.has(r.id)) { const v = startValue(r, kind); next[r.id] = v === null ? '' : String(v); }
      return next;
    });
  }, [rows, kind, touched]);
  useEffect(() => { if (open) writeDraft(kind, { values, touched: [...touched], refs: refs.current }); }, [open, kind, values, touched]);

  const set = (id: string, v: string) => {
    setValues((x) => ({ ...x, [id]: clean(v) }));
    setTouched((t) => (t.has(id) ? t : new Set(t).add(id)));
  };
  const bump = (id: string, by: number) => set(id, String(Math.min(MAX, Math.max(0, (Number(values[id]) || 0) + by))));

  const info = KINDS.find((k) => k.id === kind)!;
  const changed = useMemo(() => (rows ?? []).filter((r) => {
    const v = values[r.id];
    if (v === undefined || v === '' || !Number.isInteger(Number(v))) return false;
    if (kind === 'reposicion' || kind === 'merma') return Number(v) > 0;
    const current = startValue(r, kind);
    return current === null || Number(v) !== current;
  }), [rows, values, kind]);
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => !term || r.name.toLowerCase().includes(term));
    const cats = [...new Set(list.map((r) => r.category))];
    return cats.map((c) => ({ id: c, label: barCategoryLabel(c), rows: list.filter((r) => r.category === c) }));
  }, [rows, q]);

  async function save() {
    if (!changed.length) return;
    setBusy(true);
    const items = changed.map((r) => ({ productId: r.id, qty: Number(values[r.id]), ref: (refs.current[r.id] ??= crypto.randomUUID()) }));
    writeDraft(kind, { values, touched: [...touched], refs: refs.current }); // si se corta, el reintento no duplica
    const r = await bar.countStock(kind, items);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'bad');
    toast(`Guardado: ${items.length} ${items.length === 1 ? 'producto' : 'productos'}.`);
    writeDraft(kind, null);
    refs.current = {};
    setTouched(new Set());
    if (kind === 'reposicion' || kind === 'merma') setValues({});
    const fresh = await bar.stock();
    if (fresh.ok) { setRows(fresh.value); if (kind === 'cierre') setResult(stockDifferences(fresh.value)); }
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
      {touched.size > 0 && !busy && <p className="text-[13px] text-muted" role="status">Lo que escribiste queda guardado en este celular hasta que lo guardes.</p>}

      {result && (
        <div role="status" className={`rounded-[var(--radius-ctl)] px-4 py-3 text-[15px] ${result.some((d) => d.missing > 0) ? 'bg-bad/12' : 'bg-ok/12'}`}>
          {result.length === 0 ? <b>Todo coincide: lo contado es lo que tenía que quedar.</b> : (
            <>
              <b>{result.filter((d) => d.missing > 0).length ? 'Faltan productos' : 'Sobran productos'}</b>
              <ul className="mt-1.5 grid gap-1">
                {result.map((d) => <li key={d.id} className="flex justify-between gap-3"><span>{d.name}</span><span className="num font-semibold">{d.missing > 0 ? `faltan ${d.missing}` : `sobran ${-d.missing}`}{d.missing > 0 && <span className="font-normal text-muted"> · {money(d.value)}</span>}</span></li>)}
              </ul>
            </>
          )}
        </div>
      )}

      {error && !rows && <ErrorState title="No pudimos cargar el inventario." message={error} retry={() => void load()} />}
      {!rows && !error && <SkeletonGroup label="Cargando el inventario"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></SkeletonGroup>}
      {rows && rows.length === 0 && <EmptyState title="Todavía no hay productos que se cuenten">Un dueño marca cuáles (botellas, cervezas) en Panel → Barra: carta y ventas.</EmptyState>}
      {rows && rows.length > 6 && (
        <input type="search" className="input" aria-label="Buscar producto" placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {rows && rows.length > 0 && groups.length === 0 && <p className="text-[15px] text-muted">Ningún producto se llama así.</p>}
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`stock-cat-${g.id}`}>
          <h3 id={`stock-cat-${g.id}`} className="mb-1 text-[13px] font-semibold tracking-wide text-muted uppercase">{g.label}</h3>
          <ul>
            {g.rows.map((r) => {
              const v = values[r.id] ?? '';
              return (
                <li key={r.id} className={`-mx-2 rounded-[var(--radius-ctl)] border-b border-line px-2 py-2.5 last:border-b-0 ${touched.has(r.id) ? 'bg-chrome/5' : ''}`}>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor={`stock-${r.id}`} className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold">{r.name}</span>
                      <span className="block text-[13px] text-muted">{stockHint(r, kind)}</span>
                    </label>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" aria-label={`Una menos de ${r.name}`} disabled={!Number(v)} onClick={() => bump(r.id, -1)}
                        className="grid size-12 cursor-pointer place-items-center rounded-full border border-line-strong text-2xl text-muted hover:bg-surface-2 disabled:cursor-default disabled:opacity-30">−</button>
                      <input id={`stock-${r.id}`} inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="input num h-12 w-20 text-center text-xl"
                        value={v} placeholder="0" onChange={(e) => set(r.id, e.target.value)} onFocus={(e) => e.target.select()} />
                      <button type="button" aria-label={`Una más de ${r.name}`} onClick={() => bump(r.id, 1)}
                        className="grid size-12 cursor-pointer place-items-center rounded-full border border-line-strong text-2xl hover:bg-surface-2">+</button>
                    </div>
                  </div>
                  {kind === 'reposicion' && (
                    <div className="mt-2 flex justify-end gap-1.5">
                      {PACKS.map((n) => (
                        <button key={n} type="button" aria-label={`Sumar una caja de ${n} a ${r.name}`} onClick={() => bump(r.id, n)}
                          className="num min-h-10 cursor-pointer rounded-full border border-line-strong px-3.5 text-[14px] font-semibold text-muted hover:bg-surface-2 hover:text-ink">+{n}</button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {rows && rows.length > 0 && (
        <div className="sticky -bottom-5 -mx-5 mt-1 border-t border-line bg-surface px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom,0px))]">
          <Button variant="primary" className="h-14 w-full text-[17px]" loading={busy} disabled={changed.length === 0} onClick={() => void save()}>
            {changed.length ? `Guardar ${changed.length} ${changed.length === 1 ? 'conteo' : 'conteos'}` : 'Nada para guardar todavía'}
          </Button>
        </div>
      )}
    </Modal>
  );
}
