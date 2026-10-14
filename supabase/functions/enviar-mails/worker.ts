import { buildTicketEmail, retryMinutes, type TicketMail } from './email.ts';

export type Rpc = <T>(name: string, body: Record<string, unknown>) => Promise<T>;
export interface WorkerConfig { apiKey?: string; sender?: string; siteUrl?: string; replyTo?: string | null; enabled: boolean }
export interface Claim { id: string; lease: string; attempts: number }
export interface Attachment { filename: string; content: string; content_type: string; content_id: string }

/** Inyectable para probar caídas del proveedor sin mandar correos reales. */
export async function deliverMails(rpc: Rpc, config: WorkerConfig, qr: (token: string) => Promise<string>, send: typeof fetch = fetch) {
  const configured = config.enabled && !!config.apiKey && !!config.sender && !!config.siteUrl && !/resend\.dev|example\./i.test(config.sender);
  if (!configured) {
    const error = !config.apiKey ? 'Falta cargar RESEND_API_KEY en los secretos de Supabase.'
      : !config.sender || !config.siteUrl ? 'Falta configurar el remitente y la URL del sitio.'
      : !config.enabled ? 'El envío de entradas está desactivado.' : 'Revisá el dominio del remitente.';
    await rpc('mail_report', { p_configured: false, p_error: error });
    return { configured: false, sent: 0 };
  }
  // Validar URL antes de reservar: un error de configuración no agota pendientes.
  if (new URL(config.siteUrl!).protocol !== 'https:') throw new Error('MAIL_SITE_URL debe usar HTTPS.');
  let sent = 0;
  let lastError: string | null = null;
  let providerConfigured = true;
  // Claim de a uno: no dejar 10 leases esperando mientras el proveedor se demora.
  for (let n = 0; n < 10; n++) {
    const jobs = await rpc<Claim[]>('mail_claim', { p_limit: 1 });
    if (!jobs.length) break;
    const job = jobs[0];
    let result: { ok: boolean; error?: string; providerId?: string; retry?: number | null };
    try {
      const mail = await rpc<TicketMail | null>('mail_prepare', { p_id: job.id, p_lease: job.lease });
      if (!mail) continue;
      const email = buildTicketEmail(mail, config.siteUrl!, { help: !!config.replyTo });
      const attachments: Attachment[] = [];
      for (const [i, p] of mail.passes.entries()) attachments.push({ filename: `entrada-${i + 1}.png`, content: await qr(p.token), content_type: 'image/png', content_id: `qr-${i}` });
      const body = JSON.stringify({ from: config.sender, to: [mail.to], ...(config.replyTo ? { reply_to: config.replyTo } : {}), ...email, ...(attachments.length ? { attachments } : {}) });
      // El contenido actual puede cambiar tras repartir. Misma versión => misma clave.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
      const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
      const response = await send('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `entrada/${job.id}/${hash}` }, body, signal: AbortSignal.timeout(8000) });
      const data = await response.json().catch(() => null) as { id?: string; name?: string } | null;
      if (response.ok && data?.id) { result = { ok: true, providerId: data.id }; sent++; }
      else {
        // No persistir respuestas crudas del proveedor (pueden incluir datos sensibles).
        const error = `El proveedor no aceptó el correo (HTTP ${response.status}).`;
        lastError = error;
        providerConfigured = ![401, 403].includes(response.status);
        result = { ok: false, error, retry: retryMinutes(job.attempts, response.ok ? 503 : response.status, response.headers.get('Retry-After')) };
      }
    } catch {
      lastError = 'No se pudo completar el envío. Se reintentará automáticamente.';
      result = { ok: false, error: lastError, retry: retryMinutes(job.attempts, 503) };
    }
    // Fuera del catch de envío: si falla guardar el ACK, mantener lease e idempotencia.
    await rpc('mail_done', { p_id: job.id, p_lease: job.lease, p_ok: result.ok, p_error: result.error ?? null, p_provider_id: result.providerId ?? null, p_retry_minutes: result.retry ?? null });
    if (!result.ok) break; // Evitar consumir intentos de toda la cola durante una caída.
    await new Promise(resolve => setTimeout(resolve, 600)); // Respetar el límite de solicitudes del proveedor.
  }
  await rpc('mail_report', { p_configured: providerConfigured, p_error: lastError });
  return { configured: providerConfigured, sent };
}
