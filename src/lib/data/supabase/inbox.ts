import { activeEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface InboundEmail {
  id: string;
  providerId: string;
  messageId: string | null;
  sender: string;
  recipients: string[];
  cc: string[];
  subject: string;
  textBody: string;
  receivedAt: string;
  attachmentCount: number;
  attachments: Array<{ id?: string; filename: string; contentType?: string }>;
  readAt: string | null;
}

function camelRow(row: Record<string, unknown>): InboundEmail {
  return {
    id: String(row.id),
    providerId: String(row.provider_id),
    messageId: typeof row.message_id === 'string' ? row.message_id : null,
    sender: String(row.sender || ''),
    recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [],
    cc: Array.isArray(row.cc) ? row.cc.map(String) : [],
    subject: String(row.subject || ''),
    textBody: String(row.text_body || ''),
    receivedAt: String(row.received_at),
    attachmentCount: Number(row.attachment_count || 0),
    attachments: Array.isArray(row.attachments) ? row.attachments as InboundEmail['attachments'] : [],
    readAt: typeof row.read_at === 'string' ? row.read_at : null,
  };
}

async function tokenOrFail(): Promise<Result<string>> {
  const token = await auth.accessToken();
  return token ? ok(token) : fail('Tu sesión venció. Volvé a ingresar.');
}

export const inbox = {
  async inboxList(limit = 100): Promise<Result<InboundEmail[]>> {
    const authResult = await tokenOrFail();
    if (!authResult.ok) return authResult;
    try {
      const query = new URLSearchParams({
        select: 'id,provider_id,message_id,sender,recipients,cc,subject,text_body,received_at,attachment_count,attachments,read_at',
        event_id: `eq.${activeEventId}`,
        order: 'received_at.desc',
        limit: String(Math.min(Math.max(limit, 1), 100)),
      });
      const response = await fetch(`${supabaseUrl}/rest/v1/inbound_emails?${query}`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${authResult.value}` },
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) return fail(String(data?.message || 'No se pudo cargar la bandeja. Probá de nuevo.'));
      return ok(Array.isArray(data) ? data.map(camelRow) : []);
    } catch { return fail('No hay conexión. Probá de nuevo.'); }
  },

  async inboxMarkRead(id: string, read = true): Promise<Result<void>> {
    const authResult = await tokenOrFail();
    if (!authResult.ok) return authResult;
    try {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/owner_inbound_mail_mark_read`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${authResult.value}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_event: activeEventId, p_mail: id, p_read: read }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => null);
      return response.ok ? ok(undefined) : fail(String(data?.message || 'No se pudo actualizar el mail.'));
    } catch { return fail('No hay conexión. Probá de nuevo.'); }
  },
};
