import { Webhook } from 'standardwebhooks';
import { buildAuthEmail, wantsCodeOnly } from './email.ts';
import { hookSecrets } from './hook.ts';

type HookPayload = {
  user: { email: string; new_email?: string; user_metadata?: { name?: string } };
  email_data: {
    email_action_type: string;
    token?: string;
    token_hash?: string;
    token_new?: string;
    token_hash_new?: string;
    redirect_to?: string;
  };
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const defaultRedirectOrigins = [
  'https://malacostumbrefest.com.ar',
  'https://www.malacostumbrefest.com.ar',
  'https://malacostumbrefestweb.arlmp135.workers.dev',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
];

async function mailConfig(): Promise<{ sender?: string; siteUrl?: string; replyTo?: string | null } | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/mail_worker_config`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function verifyPayload(payload: string, headers: Record<string, string>, secret: string): HookPayload | null {
  for (const candidate of hookSecrets(secret)) {
    try { return new Webhook(candidate).verify(payload, headers) as HookPayload; } catch { /* probar el secreto anterior durante una rotación */ }
  }
  return null;
}

function emailJobs(data: HookPayload, projectUrl: string, siteUrl: string, help: boolean) {
  const action = data.email_data.email_action_type;
  const base = { name: data.user.user_metadata?.name, help, redirectTo: data.email_data.redirect_to, allowedRedirectOrigins: defaultRedirectOrigins };
  if (action !== 'email_change') {
    const code = ['signup', 'magiclink'].includes(action) ? data.email_data.token : undefined;
    const codeOnly = wantsCodeOnly(action, data.email_data.redirect_to);
    const content = buildAuthEmail(action, data.email_data.token_hash || '', projectUrl, siteUrl, { ...base, code, codeOnly });
    return [{ to: data.user.email, content }];
  }

  // Con Secure Email Change hay dos pares de tokens. Supabase usa nombres
  // invertidos por compatibilidad: token_hash_new pertenece al mail actual.
  const jobs: { to: string; content: ReturnType<typeof buildAuthEmail> }[] = [];
  if (data.email_data.token_hash_new && data.email_data.token && data.user.email) {
    jobs.push({ to: data.user.email, content: buildAuthEmail(action, data.email_data.token_hash_new, projectUrl, siteUrl, { ...base, emailChangeRecipient: 'current' }) });
  }
  if (data.user.new_email && data.email_data.token_hash) {
    jobs.push({ to: data.user.new_email, content: buildAuthEmail(action, data.email_data.token_hash, projectUrl, siteUrl, { ...base, emailChangeRecipient: 'new' }) });
  }
  if (!jobs.length) {
    const hash = data.email_data.token_hash || data.email_data.token_hash_new || '';
    const to = data.user.new_email || data.user.email;
    jobs.push({ to, content: buildAuthEmail(action, hash, projectUrl, siteUrl, { ...base, emailChangeRecipient: 'new' }) });
  }
  return jobs;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: { http_code: 405, message: 'Método no permitido.' } }, 405);
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const secret = Deno.env.get('SEND_EMAIL_HOOK_SECRET');
  if (Deno.env.get('AUTH_EMAIL_ENABLED') === 'false' || !apiKey || !secret) return json({ error: { http_code: 503, message: 'Envío de correo pendiente de configuración.' } }, 503);

  const payload = await req.text();
  if (payload.length > 65536) return json({ error: { http_code: 413, message: 'Solicitud demasiado grande.' } }, 413);
  const verified = verifyPayload(payload, Object.fromEntries(req.headers), secret);
  if (!verified?.user?.email || !verified.email_data?.email_action_type) return json({ error: { http_code: 401, message: 'Firma inválida.' } }, 401);

  // La configuración privada se consulta solamente después de autenticar el hook.
  const db = await mailConfig();
  const sender = Deno.env.get('MAIL_FROM') || db?.sender;
  const replyTo = Deno.env.get('MAIL_REPLY_TO') || db?.replyTo || null;
  const siteUrl = Deno.env.get('AUTH_SITE_URL') || db?.siteUrl;
  if (!sender || !siteUrl || /resend\.dev|example\./i.test(sender)) return json({ error: { http_code: 503, message: 'Envío de correo pendiente de configuración.' } }, 503);

  try {
    const jobs = emailJobs(verified, Deno.env.get('SUPABASE_URL') || '', siteUrl, !!replyTo);
    const webhookId = req.headers.get('webhook-id') || crypto.randomUUID();
    for (const [index, job] of jobs.entries()) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `auth/${webhookId}/${index}` },
        body: JSON.stringify({ from: sender, to: [job.to], ...(replyTo ? { reply_to: replyTo } : {}), ...job.content }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return json({ error: { http_code: 503, message: 'El proveedor no pudo aceptar el correo. Volvé a intentar más tarde.' } }, 503);
    }
    return json({});
  } catch (error) {
    const message = error instanceof Error && /Tipo de correo|enlace|redirección|HTTPS/.test(error.message) ? error.message : 'No se pudo preparar el correo.';
    return json({ error: { http_code: 500, message } }, 500);
  }
});
