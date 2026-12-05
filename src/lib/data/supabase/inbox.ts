import { activeEventId } from '@/config/supabase';
import { request, rpc } from '@/lib/data/client';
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

export const inbox = {
  async inboxList(limit = 100): Promise<Result<InboundEmail[]>> {
    const query = new URLSearchParams({
      select: 'id,provider_id,message_id,sender,recipients,cc,subject,text_body,received_at,attachment_count,attachments,read_at',
      event_id: `eq.${activeEventId}`,
      order: 'received_at.desc',
      limit: String(Math.min(Math.max(limit, 1), 100)),
    });
    const r = await request<unknown>(`/rest/v1/inbound_emails?${query}`, { method: 'GET' }, { timeoutMs: 15000, failMessage: 'No se pudo cargar la bandeja. Probá de nuevo.' });
    return r.ok ? ok(Array.isArray(r.value) ? r.value.map(camelRow) : []) : r;
  },


  async inboxMarkRead(id: string, read = true): Promise<Result<void>> {
    const r = await rpc('owner_inbound_mail_mark_read', { p_event: activeEventId, p_mail: id, p_read: read }, { timeoutMs: 15000, failMessage: 'No se pudo actualizar el mail.' });
    return r.ok ? ok(undefined) : r;
  },

};
