import { useEffect, useRef, useState } from 'react';
import { useDB, useSession } from '@/lib/data';
import { useUnsavedGuard } from '@/lib/hooks/navigation';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Borrador de un formulario del panel con dos dueños editando a la vez.
 *  - Si no estás editando y otro dueño cambia el dato, el formulario se actualiza solo.
 *  - Si estás editando y otro lo cambia, no se pisa lo tuyo: aparece un aviso.
 *  - Al guardar se mandan SOLO los campos que cambiaste: si el otro cambió otro
 *    campo, se conservan los dos. Si cambiaron el mismo, queda el último que guardó.
 */
export function useDraft<T extends Record<string, unknown>>(server: T) {
  const [base, setBase] = useState(server);
  const [draft, setDraft] = useState(server);
  const [remote, setRemote] = useState(false);
  const latest = useRef(server);
  latest.current = server;
  const dirty = !same(draft, base);
  // Salir de la sección (o recargar) con cambios sin guardar pide confirmación.
  useUnsavedGuard(dirty);
  const key = JSON.stringify(server);
  useEffect(() => {
    if (same(server, base)) return;
    if (!dirty) { setBase(server); setDraft(server); setRemote(false); }
    else setRemote(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return {
    draft,
    dirty,
    /** Otro dueño cambió este dato mientras lo editabas. */
    remote,
    set: (patch: Partial<T>) => setDraft((d) => ({ ...d, ...patch })),
    /** Solo lo que cambiaste vos respecto de lo que había cuando empezaste. */
    changes: (): Partial<T> => Object.fromEntries(Object.entries(draft).filter(([k, v]) => !same(v, base[k]))) as Partial<T>,
    /** Descarta tu edición y muestra lo último guardado. */
    discard: () => { setBase(server); setDraft(server); setRemote(false); },
    /**
     * Llamar después de guardar bien. Toma lo último de la base (que ya incluye
     * lo tuyo y lo que haya cambiado el otro dueño) y le aplica tus cambios encima.
     */
    saved: () => {
      const mine = Object.fromEntries(Object.entries(draft).filter(([k, v]) => !same(v, base[k])));
      const merged = { ...latest.current, ...mine } as T;
      setBase(merged); setDraft(merged); setRemote(false);
    },
  };
}

/** Quién hizo el último cambio de un registro (sale del historial de cambios). */
export function useLastChange(entityId?: string): { who: string; at: string; mine: boolean } | null {
  const audit = useDB((db) => db.audit, []);
  const { user } = useSession();
  if (!entityId) return null;
  let last: (typeof audit)[number] | undefined;
  for (const a of audit) if (a.entityId === entityId && (!last || a.at > last.at)) last = a;
  return last ? { who: last.actorId === user?.id ? 'Vos' : last.actorName, at: last.at, mine: last.actorId === user?.id } : null;
}

export function RemoteChangeNotice({ who, onDiscard }: { who?: string; onDiscard: () => void }) {
  return (
    <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
      <span><b>{who && who !== 'Vos' ? `${who.split(' ')[0]} cambió esto` : 'Esto cambió en otro dispositivo'}</b> mientras editabas. Si guardás, se guardan solo los campos que cambiaste vos.</span>
      <button type="button" className="min-h-9 cursor-pointer font-semibold underline" onClick={onDiscard}>Ver lo nuevo</button>
    </div>
  );
}
