import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/primitives';

const PRESETS = ['Me equivoqué de producto', 'Me equivoqué al cobrar', 'El cliente se arrepintió'];

/**
 * Deshacer una venta siempre lleva un motivo. Los motivos más comunes se eligen con un toque (el bar no espera);
 * "Otro motivo" abre un campo de texto.
 */
export function ReasonModal({ open, onClose, title, note, submitLabel, onSubmit }: {
  open: boolean; onClose: () => void; title: string; note?: string; submitLabel: string; onSubmit: (reason: string) => Promise<void>;
}) {
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setOther(false); setText(''); setBusy(false); } }, [open]);
  async function send(reason: string) {
    if (busy) return;
    setBusy(true);
    try { await onSubmit(reason); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {note && <p className="text-[16px] text-muted">{note}</p>}
      <div className="flex flex-col gap-2">
        {PRESETS.map((p) => (
          <button key={p} type="button" disabled={busy} onClick={() => void send(p)}
            className="min-h-14 cursor-pointer rounded-[var(--radius-ctl)] border border-line-strong px-4 text-left text-[17px] font-semibold hover:bg-surface-2 active:bg-surface-3 disabled:opacity-60">{p}</button>
        ))}
        {!other && (
          <button type="button" disabled={busy} onClick={() => setOther(true)}
            className="min-h-14 cursor-pointer rounded-[var(--radius-ctl)] border border-line-strong px-4 text-left text-[17px] font-semibold text-muted hover:bg-surface-2 disabled:opacity-60">Otro motivo…</button>
        )}
      </div>
      {other && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(text.trim()); }}>
          <label className="flex flex-col gap-1.5 text-[15px] font-medium">Contá qué pasó
            <input autoFocus className="input h-14 text-[17px]" value={text} maxLength={140} onChange={(e) => setText(e.target.value)} />
          </label>
          <Button type="submit" variant="primary" className="h-14 text-[17px]" loading={busy} disabled={text.trim().length < 3}>{submitLabel}</Button>
        </form>
      )}
    </Modal>
  );
}
