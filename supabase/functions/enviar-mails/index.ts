import QRCode from 'npm:qrcode@1.5.4';
import { deliverMails, type Rpc, type WorkerConfig } from './worker.ts';
import { decodeRpcResponse } from './rpc.ts';
import { signPending } from '../_shared/qrsign.ts';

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
    // QR firmados (F7.2): firmar lo pendiente antes de armar los mails, así salen con el QR nuevo. Si la firma falla, los
    // mails salen igual con el QR de siempre, salvo que falte firmar entradas de una fecha "solo nuevos" (ahí ese QR no
    // serviría): entonces se espera y se reintenta en el próximo minuto.
    await signPending(rpc).catch(async e => {
      console.error('firma de QR', (e as Error).message);
      if ((await rpc<unknown[]>('qr_worker_pending', { p_limit: 1, p_solo: true })).length) throw e;
    });
    const config = await rpc<WorkerConfig>('mail_worker_config', {});
    return json(await deliverMails(rpc, { ...config, enabled: config.enabled && Deno.env.get('TICKET_EMAIL_ENABLED') !== 'false', apiKey: Deno.env.get('RESEND_API_KEY') },
      async token => (await QRCode.toDataURL(token, { width: 480, margin: 4, errorCorrectionLevel: 'M' })).split(',')[1]));
  } catch {
    return json({ error: 'El envío no pudo completarse. Los pendientes se conservan.' }, 503);
  }
});
