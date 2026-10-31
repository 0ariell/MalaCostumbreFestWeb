import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { EmptyState, Modal } from '@/components/ui/primitives';
import { toast } from '@/components/ui/toast';
import { bar, UNDO_MINUTES, type BarMe, type BarSaleRow, type BarShift } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';
import { hour, itemsText } from './format';
import { ReasonModal } from './ReasonModal';
import { useLiveRefresh } from '@/lib/realtime/changes';

const within = (iso: string) => Date.now() - new Date(iso).getTime() <= UNDO_MINUTES * 60_000;

function payText(s: BarSaleRow) {
  const parts = [s.cash && `Efectivo ${money(s.cash)}`, s.digital && `Transferencia ${money(s.digital)}`, s.wallet && `Saldo ${money(s.wallet)}`, s.discount && `Beneficio ${money(s.discount)}`].filter(Boolean);
  return parts.join(' · ') || 'Sin cobro';
}

function status(s: BarSaleRow): { text: string; tone: 'muted' | 'warn' | 'bad' } | null {
  if (s.voidedAt && s.pending) return { text: `Se deshace cuando se suba${s.reason ? ` · ${s.reason}` : ''}`, tone: 'warn' };
  if (s.voidedAt) return { text: `Deshecha${s.reason ? ` · ${s.reason}` : ''}`, tone: 'muted' };
  if (s.request?.status === 'pendiente') return { text: 'Esperando al encargado', tone: 'warn' };
  if (s.request?.status === 'rechazada') return { text: `El encargado no lo aprobó${s.request.note ? `: ${s.request.note}` : ''}`, tone: 'bad' };
  if (s.pending) return { text: 'Sin subir (se sube sola cuando haya señal)', tone: 'warn' };
  return null;
}

/**
 * "Mis ventas": las ventas de la caja abierta, para deshacer una o pedirle al encargado que la anule.
 * No muestra totales acumulados: el cierre de caja es a ciegas.
 */
export function MySales({ open, onClose, nameOf, shift, me, onChanged }: {
  open: boolean; onClose: () => void; nameOf: (productId: string) => string; shift: BarShift | null; me: BarMe | null; onChanged: () => void;
}) {
  const [rows, setRows] = useState<BarSaleRow[] | null>(null);
  const [error, setError] = useState('');
  const [target, setTarget] = useState<BarSaleRow | null>(null);
  const load = useCallback(async () => {
    const r = await bar.mySales(nameOf);
    if (r.ok) { setRows(r.value); setError(''); } else setError(r.error);
  }, [nameOf]);
  useEffect(() => {
    if (!open) return;
    setRows(null); void load();
  }, [open, load]);
  useLiveRefresh(['bar_sales', 'bar_void_requests'], () => { if (open) void load(); }, 10_000);

  async function undo(reason: string) {
    if (!target) return;
    const r = await bar.undo(target.ref, reason);
    if (!r.ok) return toast(r.error, 'bad');
    toast(r.value.status === 'pedido' ? 'Listo: se lo pedimos al encargado.' : 'Venta deshecha.');
    setTarget(null);
    await load();
    onChanged();
  }

  return (
    <Modal open={open} onClose={onClose} title={`Mis ventas${shift ? ` · ${shift.station}` : ''}`}>
      {shift && <p className="text-[15px] text-muted">Abriste con <b className="num text-ink">{money(shift.float)}</b>.{me?.withdrawals.length ? ' Esto es lo que retiraron de tu caja:' : ''}</p>}
      {me && me.withdrawals.length > 0 && (
        <ul className="rounded-[var(--radius-ctl)] border border-line-strong px-3">
          {me.withdrawals.map((w, i) => (
            <li key={i} className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[15px] last:border-b-0">
              <span className="min-w-0">{hour(w.at)} · retiró {w.by}{w.note ? <span className="text-muted"> · {w.note}</span> : null}</span>
              <b className="num shrink-0">{money(w.amount)}</b>
            </li>
          ))}
        </ul>
      )}
      {error && !rows && <ErrorState title="No pudimos cargar tus ventas." message={error} retry={() => void load()} />}
      {!rows && !error && <SkeletonGroup label="Cargando tus ventas"><Skeleton className="h-16" /><Skeleton className="h-16" /></SkeletonGroup>}
      {rows && rows.length === 0 && <EmptyState title="Todavía no cobraste nada">Cuando cobres, las ventas aparecen acá.</EmptyState>}
      {rows && rows.length > 0 && (
        <ul>
          {rows.map((s) => {
            const st = status(s);
            const done = !!s.voidedAt;
            const waiting = s.request?.status === 'pendiente';
            return (
              <li key={s.ref} className={`flex flex-col gap-2 border-b border-line py-3 last:border-b-0 ${done ? 'opacity-70' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[16px] leading-snug"><span className="num font-semibold">{hour(s.at)}</span> · {itemsText(s.items)}</p>
                    <p className="text-[14px] text-muted">{payText(s)}</p>
                  </div>
                  <b className={`num shrink-0 text-[18px] ${done ? 'line-through' : ''}`}>{money(s.total)}</b>
                </div>
                {st && <p className={`text-[14px] font-semibold ${st.tone === 'bad' ? 'text-bad-ink' : st.tone === 'warn' ? 'text-warn-ink' : 'text-muted'}`}>{st.text}</p>}
                {!done && !waiting && (
                  <Button variant="secondary" className="h-12 self-start" onClick={() => setTarget(s)}>{within(s.at) ? 'Deshacer' : 'Pedir anulación al encargado'}</Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ReasonModal
        open={!!target}
        onClose={() => setTarget(null)}
        title={target && !within(target.at) ? 'Pedir que anulen la venta' : '¿Por qué la deshacés?'}
        note={target && !within(target.at) ? `Pasaron más de ${UNDO_MINUTES} minutos: el encargado tiene que aprobarlo. Contale qué pasó.` : undefined}
        submitLabel={target && !within(target.at) ? 'Pedir anulación' : 'Deshacer venta'}
        onSubmit={undo}
      />
    </Modal>
  );
}
