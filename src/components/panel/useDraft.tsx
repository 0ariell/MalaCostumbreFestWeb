import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/lib/data';
import { activeEventId } from '@/config/supabase';
import { select } from '@/lib/data/client';
import { useQuery } from '@/lib/data/query';
import { useRefs } from '@/lib/data/refs';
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

interface LastRow { at: string; actor_id: string | null }

/**
 * Quién hizo el último cambio de un registro: la última fila del historial de ese registro (plan F5.5, antes salía
 * de "toda la base"). Se vuelve a pedir cuando cambia el historial. Si no se puede leer, no se muestra el nombre.
 */
export function useLastChange(entityId?: string): { who: string; at: string; mine: boolean } | null {
  const { user } = useSession();
  const refs = useRefs();
  const id = entityId && /^[0-9a-zA-Z-]+$/.test(entityId) ? entityId : null;
  const q = useQuery<LastRow | null>(id ? `ultimo-cambio|${id}` : null, async (signal) => {
    const r = await select<LastRow>('audit_log', `select=at,actor_id&event_id=eq.${activeEventId}&entity_id=eq.${id}&order=id.desc`, { size: 1 }, { signal });
    return r.ok ? { ok: true, value: r.value.rows[0] ?? null } : r;
  }, { tables: ['audit_log'], staleMs: 10_000 });
  const last = q.data;
  if (!id || !last) return null;
  const mine = !!user && last.actor_id === user.id;
  const name = refs.data?.profiles.find((p) => p.id === last.actor_id)?.name;
  return { who: mine ? 'Vos' : name || (last.actor_id ? 'Usuario' : 'Sistema'), at: last.at, mine };
}

export function RemoteChangeNotice({ who, onDiscard }: { who?: string; onDiscard: () => void }) {
  return (
    <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-ctl)] border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
      <span><b>{who && who !== 'Vos' ? `${who.split(' ')[0]} cambió esto` : 'Esto cambió en otro dispositivo'}</b> mientras editabas. Si guardás, se guardan solo los campos que cambiaste vos.</span>
      <button type="button" className="min-h-9 cursor-pointer font-semibold underline" onClick={onDiscard}>Ver lo nuevo</button>
    </div>
  );
}
