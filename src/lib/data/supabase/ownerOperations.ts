import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';
import { remoteStore } from './store';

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

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch {
    return fail('No hay conexión. No se guardó nada: probá de nuevo.');
  }
}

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
    await remoteStore.refresh(true);
    return ok(camel(result.value));
  },
};
