import { Webhook } from 'standardwebhooks';
import { buildAuthEmail } from './email.ts';
const json = (data: unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
Deno.serve(async req => {
  if (req.method !== 'POST') return json({error:{http_code:405,message:'Método no permitido.'}},405);
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const secret = Deno.env.get('SEND_EMAIL_HOOK_SECRET');
  const sender = Deno.env.get('MAIL_FROM');
  const replyTo = Deno.env.get('MAIL_REPLY_TO');
  const siteUrl = Deno.env.get('AUTH_SITE_URL');
  if (Deno.env.get('AUTH_EMAIL_ENABLED') !== 'true' || !apiKey || !secret || !sender || !siteUrl || /resend\.dev|example\./i.test(sender)) {
    return json({error:{http_code:503,message:'Envío de correo pendiente de configuración.'}},503);
  }
  const payload = await req.text();
  if (payload.length > 65536) return json({error:{http_code:413,message:'Solicitud demasiado grande.'}},413);
  let data: {user:{email:string};email_data:{email_action_type:string;token_hash:string}};
  try {
    data = new Webhook(secret.replace(/^v1,whsec_/, '')).verify(payload,Object.fromEntries(req.headers)) as typeof data;
  } catch { return json({error:{http_code:401,message:'Firma inválida.'}},401); }
  try {
    const email = buildAuthEmail(data.email_data.email_action_type,data.email_data.token_hash,Deno.env.get('SUPABASE_URL') || '',siteUrl);
    const response = await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':req.headers.get('webhook-id')!},
      body:JSON.stringify({from:sender,to:[data.user.email],...(replyTo ? {reply_to:replyTo} : {}),...email}),signal:AbortSignal.timeout(8000),
    });
    if (!response.ok) return json({error:{http_code:503,message:'El proveedor no pudo aceptar el correo. Volvé a intentar más tarde.'}},503);
    return json({});
  } catch { return json({error:{http_code:500,message:'No se pudo preparar el correo.'}},500); }
});
