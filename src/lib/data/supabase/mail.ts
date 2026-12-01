import { supabaseKey, supabaseUrl, activeEventId } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface MailStatus {
  configured: boolean; checked_at: string | null; last_error: string | null;
  sent: number; pending: number; failed: number; last_sent_at: string | null;
  last_failure: { to: string; error: string; at: string } | null;
}
export interface MailLog { kind: string; to_email: string; status: string; attempts: number; last_error: string | null; created_at: string; sent_at: string | null }
export async function rpc<T>(name: string, body: Record<string, unknown>): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => null);
    return res.ok ? ok(data as T) : fail(data?.message || 'No se pudo completar. Probá de nuevo.');
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}
export const mail = {
  resendTicketMail: (ticket: string) => rpc<string>('resend_ticket_mail', { p_ticket: ticket }),
  mailStatus: () => rpc<MailStatus>('mail_status', { p_event: activeEventId }),
  orderMailHistory: (order: string) => rpc<MailLog[]>('order_mail_history', { p_order: order }),
  mailTest: () => rpc<void>('mail_test', { p_event: activeEventId }),
};
