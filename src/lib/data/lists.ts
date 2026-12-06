/**
 * Listas chicas del panel que antes salían de "toda la base" (plan F5.4): bloqueados y últimos cambios del historial.
 * Cada una se pide sola, con los permisos de quien la mira (RLS: solo los dueños de la fecha).
 */
import { activeEventId } from '@/config/supabase';
import { select } from '@/lib/data/client';
import { useQuery } from '@/lib/data/query';
import { ok, type AuditEntry, type BlacklistEntry, type Result } from '@/lib/domain/types';

/** Bloqueados de la fecha, los más nuevos primero. */
export async function fetchBlacklist(signal?: AbortSignal): Promise<Result<BlacklistEntry[]>> {
  const r = await select<BlacklistEntry>('blacklist', `select=dni,name,reason,at,by&event_id=eq.${activeEventId}&order=at.desc,dni.asc`, { size: 1000 }, { signal, failMessage: 'No se pudo cargar la lista de bloqueados.' });
  return r.ok ? ok(r.value.rows) : r;
}

export function useBlacklist() {
  return useQuery('bloqueados-lista', (signal) => fetchBlacklist(signal), { tables: ['blacklist'], fallbackMs: 60_000, staleMs: 30_000 });
}

interface AuditRow { id: number | string; at: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; detail: unknown }

/** Convierte las filas de la base; el nombre de quien hizo el cambio sale de los perfiles que se conocen. */
export function toAudit(rows: AuditRow[], names: Map<string, string>): AuditEntry[] {
  return rows.map((a) => ({
    id: String(a.id), at: a.at, actorId: a.actor_id ?? '', action: a.action, entity: a.entity, entityId: a.entity_id ?? undefined,
    actorName: (a.actor_id && names.get(a.actor_id)) || (a.actor_id ? 'Usuario' : 'Sistema'),
    detail: typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail ?? {}),
  } as AuditEntry));
}

/** Los últimos `limit` cambios de la fecha (máx. 1000), sin nombres. */
export async function fetchAudit(limit: number, signal?: AbortSignal): Promise<Result<AuditRow[]>> {
  const r = await select<AuditRow>('audit_log', `select=id,at,actor_id,action,entity,entity_id,detail&event_id=eq.${activeEventId}&order=id.desc`, { size: Math.min(Math.max(limit, 1), 1000) }, { signal, failMessage: 'No se pudo cargar el historial de cambios.' });
  return r.ok ? ok(r.value.rows) : r;
}

export function useAuditRows(limit: number) {
  return useQuery(`historial|${limit}`, (signal) => fetchAudit(limit, signal), { tables: ['audit_log'], fallbackMs: 60_000, staleMs: 30_000 });
}
