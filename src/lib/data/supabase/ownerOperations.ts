import { rpc as call } from '@/lib/data/client';
import { activeEventId } from '@/config/supabase';
import { fail, ok, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';
import { invalidate } from '@/lib/data/query';

export type IncidentSeverity = 'baja' | 'media' | 'alta';

export interface OwnerIncident {
  id: string;
  kind: 'manual' | 'correo' | 'pago' | 'arrepentimiento' | 'transferencia';
  title: string;
  detail: string;
  severity: IncidentSeverity;
  createdAt: string;
  href: string | null;
  manual: boolean;
  resolvedAt: string | null;
}

export interface EventReminder {
  id: string;
  title: string;
  detail: string;
  recipientEmail: string;
  remindAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  queuedAt: string | null;
}

export interface OwnerOperationsSnapshot {
  event: { name: string; status: string; startsAt: string };
  incidents: OwnerIncident[];
  reminders: EventReminder[];
  activeNonOwnerAccesses: number;
  pendingInvitations: number;
}

const rpc = <T,>(name: string, body: Record<string, unknown>) =>
  call<T>(name, body, { timeoutMs: 15000, offlineMessage: 'No hay conexión. No se guardó nada: probá de nuevo.' });

function camel<T>(value: unknown): T {
  if (Array.isArray(value)) return value.map((item) => camel(item)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), camel(item)])) as T;
  }
  return value as T;
}

export const ownerOperations = {
  async load(): Promise<Result<OwnerOperationsSnapshot>> {
    const result = await rpc<Record<string, unknown>>('owner_operations', { p_event: activeEventId });
    if (!result.ok) return result;
    const snap = camel<OwnerOperationsSnapshot>(result.value);
    // Si el servidor contesta algo inesperado, la pantalla muestra un error con Reintentar en vez de romperse.
    if (!snap || !Array.isArray(snap.incidents) || !Array.isArray(snap.reminders) || !snap.event) return fail('No pudimos leer la operación. Probá de nuevo.');
    return ok(snap);
  },
  createIncident(input: { title: string; detail: string; severity: IncidentSeverity }) {
    return rpc<string>('owner_incident_create', {
      p_event: activeEventId, p_title: input.title, p_detail: input.detail, p_severity: input.severity,
    });
  },
  resolveIncident(id: string, resolved = true) {
    return rpc<null>('owner_incident_resolve', { p_incident: id, p_resolved: resolved });
  },
  createReminder(input: { title: string; detail: string; remindAt: string; recipientEmail: string }) {
    return rpc<string>('owner_reminder_create', {
      p_event: activeEventId, p_title: input.title, p_detail: input.detail,
      p_remind_at: input.remindAt, p_recipient_email: input.recipientEmail,
    });
  },
  completeReminder(id: string, completed = true) {
    return rpc<null>('owner_reminder_complete', { p_reminder: id, p_completed: completed });
  },
  async closeEvent(confirmation: string): Promise<Result<{ accessesRevoked: number; invitationsRevoked: number; remindersCancelled: number }>> {
    const result = await rpc<Record<string, number>>('owner_close_event', { p_event: activeEventId, p_confirmation: confirmation });
    if (!result.ok) return result;
    await Promise.all([remoteStore.sync(), invalidate('')]);
    return ok(camel(result.value));
  },
};
