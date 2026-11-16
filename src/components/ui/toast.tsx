import { useSyncExternalStore } from 'react';
import { recordError } from '@/lib/errorLog';

type Toast = { id: number; text: string; tone: 'ok' | 'bad' | 'info' };
let toasts: Toast[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function toast(text: string, tone: Toast['tone'] = 'ok') {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, text, tone }];
  emit();
  // Dura según lo que hay que leer: un error largo no puede desaparecer en 5 segundos.
  const reading = Math.min(2500 + text.length * 55, 9000);
  setTimeout(() => dismiss(id), tone === 'bad' ? Math.max(6000, reading * 1.4) : Math.max(3200, reading * 0.8));
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Muestra el resultado de un comando: el error en rojo o el mensaje de éxito. */
export function report(res: { ok: true } | { ok: false; error: string }, success: string, area = 'acción') {
  if (res.ok) toast(success);
  else { recordError(res.error, { area, source: 'operación' }); toast(res.error, 'bad'); }
  return res.ok;
}

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => toasts,
    () => toasts,
  );
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(16px+var(--bottom-nav)+env(safe-area-inset-bottom,0px))] z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'bad' ? 'alert' : 'status'}
          onClick={() => dismiss(t.id)}
          title="Tocá para cerrar"
          className={`ui-toast pointer-events-auto max-w-md cursor-pointer rounded-[var(--radius-box)] border px-4 py-3 text-sm shadow-[var(--shadow-float)] ${
            t.tone === 'bad' ? 'border-bad/50 bg-bad-soft text-bad-ink' : 'border-line-strong bg-surface-2 text-ink'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
