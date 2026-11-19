/**
 * Avisos al celular de los dueños (una notificación por cada entrada o QR entregado).
 * La llama la base (disparador de compras y cada minuto si quedó algo pendiente) con la misma firma que la de mails.
 * La clave para firmar los avisos (VAPID) se genera acá la primera vez y queda en la base; solo el servidor la lee.
 */
import webpush from 'npm:web-push@3.6.7';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
interface Sub { endpoint: string; p256dh: string; auth: string }
interface Item { id: number; title: string; body: string; url: string; image: string | null; tag: string; subs: Sub[] }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const rpc = async <T>(name: string, body: Record<string, unknown> = {}): Promise<T> => {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`RPC ${name}: ${res.status}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  };
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token || token.length > 200 || !(await rpc<boolean>('mail_worker_authorize', { p_token: token }))) return json({ error: 'Sin permiso.' }, 401);

    let keys = await rpc<{ public_key: string; private_key: string } | null>('push_keys_get');
    if (!keys?.public_key) {
      const fresh = webpush.generateVAPIDKeys();
      keys = await rpc('push_keys_init', { p_public: fresh.publicKey, p_private: fresh.privateKey });
    }
    webpush.setVapidDetails('mailto:hola@malacostumbrefest.com.ar', keys!.public_key, keys!.private_key);

    const items = (await rpc<Item[]>('push_worker_batch')) ?? [];
    let sent = 0;
    for (const item of items) {
      const payload = JSON.stringify({ title: item.title, body: item.body, url: item.url, image: item.image, tag: item.tag });
      let ok = item.subs.length === 0; // sin celulares activos no hay nada que mandar
      let lastError: string | null = null;
      for (const s of item.subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: 'high' });
          await rpc('push_sub_result', { p_endpoint: s.endpoint, p_ok: true });
          ok = true; sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode ?? 0;
          const gone = status === 404 || status === 410;
          if (gone) ok = ok || item.subs.length === 1;
          lastError = `Celular respondió ${status || 'sin respuesta'}`;
          await rpc('push_sub_result', { p_endpoint: s.endpoint, p_ok: false, p_gone: gone }).catch(() => null);
        }
      }
      await rpc('push_worker_done', { p_id: item.id, p_ok: ok, p_error: ok ? null : lastError });
    }
    return json({ ok: true, avisos: items.length, enviados: sent });
  } catch {
    return json({ error: 'No se pudieron enviar los avisos. Se reintenta solo.' }, 503);
  }
});
