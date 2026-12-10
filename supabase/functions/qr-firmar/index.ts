/**
 * qr-firmar (plan de escalado F7.2): firma los QR de las entradas nuevas o transferidas (ver _shared/qrsign.ts).
 * La despierta la base (private.qr_kick: al crear o transferir entradas, y cada minuto si quedó algo) con su clave
 * propia de 64 caracteres (private.qr_state.worker_token, verificada por qr_worker_authorize).
 */
import { signPending, type SignRpc } from '../_shared/qrsign.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const rpc: SignRpc = async (name, body) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const text = await r.text();
  return (text ? JSON.parse(text) : null) as never;
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (bearer.length !== 64) return json({ error: 'Sin permiso.' }, 401);
  try {
    if (await rpc('qr_worker_authorize', { p_token: bearer }) !== true) return json({ error: 'Sin permiso.' }, 401);
  } catch { return json({ error: 'No se pudo verificar.' }, 500); }
  try {
    return json({ firmadas: await signPending(rpc) });
  } catch (e) {
    console.error('qr-firmar', (e as Error).message);
    return json({ error: 'No se pudo firmar. Se reintenta en el próximo minuto.' }, 503);
  }
});
