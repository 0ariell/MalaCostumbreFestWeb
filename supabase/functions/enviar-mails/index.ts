import QRCode from 'npm:qrcode@1.5.4';
import { deliverMails, type Rpc, type WorkerConfig } from './worker.ts';
import { decodeRpcResponse } from './rpc.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const rpc: Rpc = async (name, body) => {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`RPC ${name}: ${res.status}`);
    return await decodeRpcResponse(res);
  };
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token || token.length > 200 || !await rpc<boolean>('mail_worker_authorize', { p_token: token })) return json({ error: 'Sin permiso.' }, 401);
    const config = await rpc<WorkerConfig>('mail_worker_config', {});
    return json(await deliverMails(rpc, { ...config, enabled: config.enabled && Deno.env.get('TICKET_EMAIL_ENABLED') !== 'false', apiKey: Deno.env.get('RESEND_API_KEY') },
      async token => (await QRCode.toDataURL(token, { width: 480, margin: 4, errorCorrectionLevel: 'M' })).split(',')[1]));
  } catch {
    return json({ error: 'El envío no pudo completarse. Los pendientes se conservan.' }, 503);
  }
});
