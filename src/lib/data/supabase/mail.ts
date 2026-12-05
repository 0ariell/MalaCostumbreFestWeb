import { activeEventId } from '@/config/supabase';
import { rpc as call } from '@/lib/data/client';

export interface MailStatus {
  configured: boolean; checked_at: string | null; last_error: string | null;
  sent: number; pending: number; failed: number; last_sent_at: string | null;
  last_failure: { to: string; error: string; at: string } | null;
}
export interface MailLog { kind: string; to_email: string; status: string; attempts: number; last_error: string | null; created_at: string; sent_at: string | null }
export const rpc = <T,>(name: string, body: Record<string, unknown>) => call<T>(name, body, { timeoutMs: 15000 });
export const mail = {
  resendTicketMail: (ticket: string) => rpc<string>('resend_ticket_mail', { p_ticket: ticket }),
  mailStatus: () => rpc<MailStatus>('mail_status', { p_event: activeEventId }),
  orderMailHistory: (order: string) => rpc<MailLog[]>('order_mail_history', { p_order: order }),
  mailTest: () => rpc<void>('mail_test', { p_event: activeEventId }),
};
