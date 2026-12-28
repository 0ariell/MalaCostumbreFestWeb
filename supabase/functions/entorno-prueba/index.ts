/**
 * entorno-prueba: herramientas del dueño para la fiesta de prueba (nunca toca la fiesta real).
 *  - crear_usuario: crea una cuenta ya validada (sin mail de confirmación) con el rol elegido, solo en la prueba.
 *  - entrar_como: devuelve una sesión de un usuario de prueba, para usar la web como esa persona.
 * Siempre verifica que quien pide sea dueño de una fiesta de prueba abierta, y que el usuario sea de prueba.
 */
import { MFA_REQUIRED, ownerMfaOk } from '../_shared/mfa.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://malacostumbrefest.com.ar').replace(/\/$/, '');
const KNOWN = ['https://malacostumbrefest.com.ar', 'https://www.malacostumbrefest.com.ar', 'https://malacostumbrefestweb.arlmp135.workers.dev'];
const ALLOWED = new Set([SITE_URL, ...KNOWN, 'http://localhost:4321', 'http://127.0.0.1:4321', 'http://localhost:4399', ...(Deno.env.get('EXTRA_ORIGINS') || '').split(',').filter(Boolean)]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = ['cliente', 'puerta', 'barra', 'rrpp', 'organizador', 'owner'];

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : SITE_URL,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Vary': 'Origin',
  };
}
const json = (data: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
const admin = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };

async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, { ...init, headers: { ...admin, ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

const pick = (alphabet: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => alphabet[x % alphabet.length]).join('');

async function handle(req: Request, origin: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);

  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }) : null;
  if (!who?.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const me = await who.json() as { id: string };

  let input: { action?: string; eventId?: string; role?: string; name?: string; userId?: string };
  try { input = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400, origin); }
  if (!input.eventId || !UUID_RE.test(input.eventId)) return json({ error: 'Pedido inválido.' }, 400, origin);

  // Solo una fiesta de prueba abierta y solo su dueño.
  const ev = await rest(`/rest/v1/events?id=eq.${input.eventId}&select=is_sandbox,sandbox_closed_at`);
  const event = (ev.data as { is_sandbox: boolean; sandbox_closed_at: string | null }[] | null)?.[0];
  if (!event?.is_sandbox || event.sandbox_closed_at) return json({ error: 'Esto solo funciona en la fiesta de prueba.' }, 403, origin);
  const role = await rest(`/rest/v1/event_roles?select=role&event_id=eq.${input.eventId}&user_id=eq.${me.id}&role=eq.owner&active=eq.true`);
  if (!(role.data as unknown[] | null)?.length) return json({ error: 'Solo un dueño puede usar las herramientas de prueba.' }, 403, origin);
  if (!await ownerMfaOk(SUPABASE_URL, SERVICE_KEY, me.id, jwt)) return json({ error: MFA_REQUIRED }, 403, origin);

  if (input.action === 'crear_usuario') {
    const r = ROLES.includes(input.role ?? '') ? input.role! : 'cliente';
    const name = (input.name || '').trim().slice(0, 60) || `Prueba ${pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 3)}`;
    const email = `prueba-${pick('abcdefghjkmnpqrstuvwxyz23456789', 8)}@prueba.malacostumbrefest.com.ar`;
    const password = `Mala-${pick('abcdefghjkmnpqrstuvwxyz23456789', 8)}`;
    const dni = `9${pick('0123456789', 7)}`;
    const created = await rest('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name } }) });
    const user = created.data as { id?: string } | null;
    if (!created.ok || !user?.id) return json({ error: 'No se pudo crear el usuario de prueba.' }, 502, origin);
    const reg = await rest('/rest/v1/rpc/sandbox_register_account', { method: 'POST', body: JSON.stringify({ p_event: input.eventId, p_user: user.id, p_email: email, p_password: password, p_name: name, p_role: r, p_dni: dni, p_actor: me.id }) });
    if (!reg.ok) return json({ error: (reg.data as { message?: string })?.message || 'No se pudo anotar el usuario de prueba.' }, 400, origin);
    return json({ id: user.id, email, password, name, role: r, dni }, 200, origin);
  }

  if (input.action === 'entrar_como') {
    if (!input.userId || !UUID_RE.test(input.userId)) return json({ error: 'Pedido inválido.' }, 400, origin);
    // Solo usuarios creados como prueba en esta fiesta: nunca una persona real.
    const acc = await rest(`/rest/v1/sandbox_accounts?select=email&user_id=eq.${input.userId}&event_id=eq.${input.eventId}`);
    const email = (acc.data as { email: string }[] | null)?.[0]?.email;
    if (!email) return json({ error: 'Ese usuario no es de la fiesta de prueba.' }, 403, origin);
    const link = await rest('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email }) });
    const hashed = (link.data as { properties?: { hashed_token?: string }; hashed_token?: string } | null);
    const tokenHash = hashed?.properties?.hashed_token ?? hashed?.hashed_token;
    if (!link.ok || !tokenHash) return json({ error: 'No se pudo entrar como ese usuario.' }, 502, origin);
    const session = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
      method: 'POST', headers: { apikey: SERVICE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }), signal: AbortSignal.timeout(15000),
    });
    const data = await session.json().catch(() => null) as { access_token?: string; refresh_token?: string; expires_in?: number; user?: unknown } | null;
    if (!session.ok || !data?.access_token || !data.refresh_token) return json({ error: 'No se pudo entrar como ese usuario.' }, 502, origin);
    return json({ access_token: data.access_token, refresh_token: data.refresh_token, expires_in: data.expires_in ?? 3600, user: data.user }, 200, origin);
  }

  return json({ error: 'Acción desconocida.' }, 400, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  // Una consulta que tarda demasiado o se corta: se contesta con un mensaje claro (sin esto el navegador ve "sin conexión").
  try { return await handle(req, origin); }
  catch (e) {
    console.error('entorno-prueba: corte', e instanceof Error ? e.name : 'error');
    return json({ error: 'El sistema tardó demasiado. Probá de nuevo.' }, 503, origin);
  }
});
