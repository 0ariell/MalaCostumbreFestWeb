import { Webhook } from 'npm:standardwebhooks@1.0.0';

const MAILBOX = 'entradas@malacostumbrefest.com.ar';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

async function principalEvent(supabaseUrl: string, serviceKey: string): Promise<string | null> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/principal_event`, {
    method: 'POST', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: '{}', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`supabase_principal_${response.status}`);
  const id = await response.json();
  return typeof id === 'string' ? id : null;
}

function textFromHtml(value: unknown): string {
  return String(value || '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+\n/g, '\n')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean).slice(0, 50) : [];
}

function attachments(value: unknown): Array<Record<string, string>> {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 25).map((item) => {
    const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    return {
      id: String(row.id || ''),
      filename: String(row.filename || 'adjunto'),
      content_type: String(row.content_type || 'application/octet-stream'),
      content_disposition: String(row.content_disposition || ''),
    };
  });
}

function webhookSecrets(value: string): string[] {
  return value.split('|').map((secret) => secret.trim()).filter(Boolean)
    .map((secret) => secret.replace(/^['"]|['"]$/g, '').replace(/^(?:v1,)?whsec_/, ''));
}

async function verify(payload: string, req: Request): Promise<Record<string, unknown>> {
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET');
  if (!secret) throw new Error('Falta RESEND_WEBHOOK_SECRET.');
  const headers = Object.fromEntries(req.headers);
  // Resend entrega firmas Svix; standardwebhooks@1.0.0 solo lee webhook-*.
  // Normalizamos ambos nombres para que los reintentos y futuras versiones
  // del proveedor sigan funcionando.
  if (!headers['webhook-id'] && headers['svix-id']) headers['webhook-id'] = headers['svix-id'];
  if (!headers['webhook-timestamp'] && headers['svix-timestamp']) headers['webhook-timestamp'] = headers['svix-timestamp'];
  if (!headers['webhook-signature'] && headers['svix-signature']) headers['webhook-signature'] = headers['svix-signature'];
  for (const candidate of webhookSecrets(secret)) {
    try { return new Webhook(candidate).verify(payload, headers) as Record<string, unknown>; }
    catch { /* permite rotar el secreto sin perder eventos */ }
  }
  throw new Error('Firma inválida.');
}

async function receivedEmail(emailId: string, apiKey: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
    headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Resend devolvió ${response.status}.`);
  const value = await response.json();
  if (!value || typeof value !== 'object') throw new Error('Resend devolvió un mail inválido.');
  return value as Record<string, unknown>;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const payload = await req.text();
  if (payload.length > 131072) return json({ error: 'Solicitud demasiado grande.' }, 413);

  let event: Record<string, unknown>;
  try { event = await verify(payload, req); } catch { return json({ error: 'Firma inválida.' }, 401); }
  if (event.type !== 'email.received') return new Response(null, { status: 204 });

  const data = event.data && typeof event.data === 'object' ? event.data as Record<string, unknown> : {};
  const providerId = String(data.email_id || '');
  const recipients = list(data.to);
  if (!providerId || !recipients.some((recipient) => recipient.toLowerCase() === MAILBOX)) return new Response(null, { status: 204 });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!apiKey || !supabaseUrl || !serviceKey) return json({ error: 'La recepción no está configurada.' }, 503);

  try {
    const email = await receivedEmail(providerId, apiKey);
    const rawAttachments = attachments(email.attachments);
    const text = String(email.text || '') || textFromHtml(email.html);
    // La fecha del buzón: la que diga INBOUND_EVENT_ID o, si no, la fecha principal que decide la base (F6.2).
    const eventId = Deno.env.get('INBOUND_EVENT_ID') || await principalEvent(supabaseUrl, serviceKey);
    if (!eventId) throw new Error('sin_fecha_principal');
    const record = {
      event_id: eventId,
      provider_id: providerId,
      message_id: typeof email.message_id === 'string' ? email.message_id : (typeof data.message_id === 'string' ? data.message_id : null),
      sender: String(email.from || data.from || ''),
      recipients: list(email.to || data.to),
      cc: list(email.cc || data.cc),
      subject: String(email.subject || data.subject || ''),
      text_body: text.slice(0, 200000),
      html_body: typeof email.html === 'string' ? email.html.slice(0, 500000) : null,
      received_at: String(email.created_at || data.created_at || event.created_at || new Date().toISOString()),
      attachment_count: rawAttachments.length,
      attachments: rawAttachments,
    };
    const response = await fetch(`${supabaseUrl}/rest/v1/inbound_emails?on_conflict=provider_id`, {
      method: 'POST', headers: {
        apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      }, body: JSON.stringify(record), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`supabase_insert_${response.status}`);
    return new Response(null, { status: 204 });
  } catch (error) {
    const stage = error instanceof Error ? error.message : 'unknown';
    console.error(`recibir-mail failed: ${stage}`);
    return json({ error: 'No se pudo procesar el mail recibido.' }, 503);
  }
});
