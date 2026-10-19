import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Modal } from '@/components/ui/primitives';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { toast } from '@/components/ui/toast';
import { bar, type BarShift } from '@/lib/door/bar';
import { money } from '@/lib/domain/money';

interface Result { expected: number; counted: number; difference: number }

/**
 * Cierre de caja a ciegas: se cuenta TODA la plata de la caja (incluido el fondo con el que se abrió) y recién después
 * el sistema muestra si coincide. No hay segundo intento: lo que se carga queda registrado a nombre de quien cierra.
 */
export function CloseShift({ open, onClose, shift, onClosed }: { open: boolean; onClose: () => void; shift: BarShift | null; onClosed: () => void }) {
  const [counted, setCounted] = useState(0);
  const [note, setNote] = useState('');
  const [zeroOk, setZeroOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const pending = useSyncExternalStore(bar.subscribe, bar.pending, () => 0);
  useEffect(() => { if (open) { setCounted(0); setNote(''); setZeroOk(false); setRes(null); } }, [open]);

  async function close() {
    setBusy(true);
    const r = await bar.close(counted, note);
    setBusy(false);
    if (r.ok) setRes(r.value); else toast(r.error, 'bad');
  }
  function finish() { onClose(); if (res) onClosed(); }

  return (
    <Modal open={open} onClose={res ? finish : onClose} title={res ? 'Caja cerrada' : `Cerrar mi caja${shift ? ` · ${shift.station}` : ''}`}>
      {res ? (
        <div className="flex flex-col gap-4">
          <p role="status" className={`text-[22px] leading-tight font-bold ${res.difference === 0 ? 'text-ok-ink' : 'text-bad-ink'}`}>
            {res.difference === 0 ? 'La caja está justa.' : res.difference < 0 ? `Faltan ${money(-res.difference)}.` : `Sobran ${money(res.difference)}.`}
          </p>
          <dl className="grid grid-cols-2 gap-y-1 text-[16px]">
            <dt className="text-muted">Debía haber</dt><dd className="num text-right font-semibold">{money(res.expected)}</dd>
            <dt className="text-muted">Contaste</dt><dd className="num text-right font-semibold">{money(res.counted)}</dd>
          </dl>
          {res.difference !== 0 && <p className="text-[15px] text-muted">Quedó registrado a tu nombre y el encargado lo va a ver. Si sabés por qué pasó, avisale.</p>}
          <Button variant="primary" className="h-14" onClick={finish}>Listo</Button>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void close(); }}>
          <p className="text-[16px] text-muted">Contá <b className="text-ink">toda</b> la plata que hay en tu caja, incluido el cambio con el que abriste. Se compara con lo que cobraste y no se puede volver a contar.</p>
          {pending > 0 && <p role="alert" className="rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2.5 text-[15px] font-semibold text-warn-ink">Todavía hay {pending} {pending === 1 ? 'venta' : 'ventas'} por subir. Conectá el celular y esperá a que se suban.</p>}
          <Field label="Plata contada"><MoneyInput id="close-cash" className="input h-16 text-2xl" value={counted} onChange={(e) => { setCounted(Number(e.target.value)); setZeroOk(false); }} /></Field>
          {counted === 0 && (
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2 text-[16px] font-semibold text-warn-ink">
              <input type="checkbox" className="size-5 shrink-0" checked={zeroOk} onChange={(e) => setZeroOk(e.target.checked)} />
              <span>Conté y no hay plata en la caja ($0).</span>
            </label>
          )}
          <Field label="Nota (opcional)" hint="Algo que el encargado deba saber: vuelto que falta, un cliente que pagó de más…"><input id="close-note" className="input h-12" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button type="submit" variant="primary" className="h-16 text-lg" loading={busy} disabled={pending > 0 || (counted === 0 && !zeroOk)}>Cerrar caja</Button>
        </form>
      )}
    </Modal>
  );
}
