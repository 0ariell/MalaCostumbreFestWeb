import { Webhook } from 'standardwebhooks';
import { buildAuthEmail } from './email.ts';
import { hookSecrets } from './hook.ts';
const json = (data: unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

/** Reutiliza la configuración no secreta y el reply-to de la bandeja de entradas. */
async function mailConfig(): Promise<{ sender?: string; siteUrl?: string; replyTo?: string | null } | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/mail_worker_config`, {
      method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000),
    });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({error:{http_code:405,message:'Método no permitido.'}},405);
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const secret = Deno.env.get('SEND_EMAIL_HOOK_SECRET');
  if (Deno.env.get('AUTH_EMAIL_ENABLED') === 'false' || !apiKey || !secret) {
    return json({error:{http_code:503,message:'Envío de correo pendiente de configuración.'}},503);
  }
  const payload = await req.text();
  if (payload.length > 65536) return json({error:{http_code:413,message:'Solicitud demasiado grande.'}},413);
  let data: {user:{email:string;user_metadata?:{name?:string}};email_data:{email_action_type:string;token_hash:string}};
  try {
    const headers = Object.fromEntries(req.headers);
    const secrets = hookSecrets(secret);
    if (!secrets.length) throw new Error('Falta el secreto del hook.');
    let verified: typeof data | undefined;
    for (const candidate of secrets) {
      try { verified = new Webhook(candidate).verify(payload,headers) as typeof data; break; }
      catch { /* probar el secreto anterior durante una rotación */ }
    }
    if (!verified) throw new Error('Firma inválida.');
    data = verified;
  } catch { return json({error:{http_code:401,message:'Firma inválida.'}},401); }
  // Consultar la configuración privada solamente después de autenticar el hook.
  const db = await mailConfig();
  const sender = Deno.env.get('MAIL_FROM') || db?.sender;
  const replyTo = Deno.env.get('MAIL_REPLY_TO') || db?.replyTo || null;
  const siteUrl = Deno.env.get('AUTH_SITE_URL') || db?.siteUrl;
  if (!sender || !siteUrl || /resend\.dev|example\./i.test(sender)) {
    return json({error:{http_code:503,message:'Envío de correo pendiente de configuración.'}},503);
  }
  try {
    const email = buildAuthEmail(data.email_data.email_action_type,data.email_data.token_hash,Deno.env.get('SUPABASE_URL') || '',siteUrl,{name:data.user.user_metadata?.name,help:!!replyTo});
    const response = await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':req.headers.get('webhook-id')!},
      body:JSON.stringify({from:sender,to:[data.user.email],...(replyTo ? {reply_to:replyTo} : {}),...email}),signal:AbortSignal.timeout(8000),
    });
    if (!response.ok) return json({error:{http_code:503,message:'El proveedor no pudo aceptar el correo. Volvé a intentar más tarde.'}},503);
    return json({});
  } catch { return json({error:{http_code:500,message:'No se pudo preparar el correo.'}},500); }
});
