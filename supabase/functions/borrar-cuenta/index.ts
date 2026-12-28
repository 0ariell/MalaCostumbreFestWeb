/**
 * borrar-cuenta: borra una cuenta para siempre (decisión del dueño, 23/11/2026; Ley 25.326, derecho a borrar los datos).
 *  - { user_id, confirm }: un dueño de una fecha real borra la cuenta de otra persona. confirm = su mail o su nombre.
 *  - { confirm }:          la persona borra su propia cuenta. confirm = su mail.
 *  - event_id (opcional):  la fecha abierta en el panel o la web, para que el registro aparezca en su historial.
 * Pasos: verifica quién pide con su sesión → la base borra los datos personales y reapunta compras, entradas y
 * movimientos a "Cuenta eliminada" (anonymize_and_detach_user, solo service role; se niega si hay plata a cargo)
 * → se borra el login con la Admin API (el perfil se va por cascade). Si el último paso falla, se puede reintentar.
 * Nunca escribe datos personales en los registros.
 */
import { MFA_REQUIRED, ownerMfaOk } from '../_shared/mfa.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://malacostumbrefest.com.ar').replace(/\/$/, '');
const KNOWN = ['https://malacostumbrefest.com.ar', 'https://www.malacostumbrefest.com.ar', 'https://malacostumbrefestweb.arlmp135.workers.dev'];
const ALLOWED = new Set([SITE_URL, ...KNOWN, 'http://localhost:4321', 'http://127.0.0.1:4321', 'http://localhost:4399', ...(Deno.env.get('EXTRA_ORIGINS') || '').split(',').filter(Boolean)]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DELETED_ID = '00000000-0000-0000-0000-00000000dead';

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
  const res = await fetch(`${SUPABASE_URL}${path}`, { ...init, headers: { ...admin, ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

/** Igual que en el panel: sin espacios de más y sin mayúsculas. */
const norm = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

async function handle(req: Request, origin: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, origin);

  // 1) Quién pide (con su sesión, no con lo que diga el cuerpo)
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(10000) }).catch(() => null) : null;
  if (!who?.ok) return json({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401, origin);
  const me = await who.json() as { id: string; email?: string };

  let input: { user_id?: string; confirm?: string; event_id?: string };
  try { input = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400, origin); }
  if (input.user_id != null && !UUID_RE.test(String(input.user_id))) return json({ error: 'Pedido inválido.' }, 400, origin);
  const eventId = input.event_id && UUID_RE.test(String(input.event_id)) ? String(input.event_id) : null;
  const target = input.user_id ? String(input.user_id) : me.id;
  const self = target === me.id;
  if (target === DELETED_ID) return json({ error: 'Esa cuenta no se puede borrar.' }, 400, origin);

  // 2) Permiso y confirmación
  if (self) {
    if (!me.email || norm(input.confirm) !== norm(me.email)) {
      return json({ error: 'Para confirmar, escribí tu mail tal cual.' }, 400, origin);
    }
  } else {
    // Solo un dueño activo de una fecha real (un "dueño" de la fiesta de prueba no cuenta).
    const roles = await rest(`/rest/v1/event_roles?select=event_id,events!inner(is_sandbox)&user_id=eq.${me.id}&role=eq.owner&active=eq.true&events.is_sandbox=eq.false&limit=1`);
    if (!roles.ok || !(roles.data as unknown[] | null)?.length) return json({ error: 'Solo un dueño puede borrar cuentas de otras personas.' }, 403, origin);
    if (!await ownerMfaOk(SUPABASE_URL, SERVICE_KEY, me.id, jwt)) return json({ error: MFA_REQUIRED }, 403, origin);
    const prof = await rest(`/rest/v1/profiles?select=name,email&id=eq.${target}`);
    const p = (prof.data as { name: string; email: string }[] | null)?.[0];
    if (!p) return json({ error: 'Esa cuenta ya no existe.' }, 404, origin);
    // Si un intento anterior ya borró los datos (el perfil dice "Cuenta eliminada"), vale también el mail del login.
    const login = await rest(`/auth/v1/admin/users/${target}`);
    const loginEmail = (login.data as { email?: string } | null)?.email ?? '';
    const typed = norm(input.confirm);
    if (!typed || ![p.email, p.name, loginEmail].some((x) => x && norm(x) === typed)) {
      return json({ error: 'Para confirmar, escribí su mail o su nombre tal cual.' }, 400, origin);
    }
  }

  // 3) La base borra los datos personales y reapunta todo (se niega si hay plata a cargo)
  const anon = await rest('/rest/v1/rpc/anonymize_and_detach_user', { method: 'POST', body: JSON.stringify({ p_user: target, p_actor: me.id, p_event: eventId }) });
  if (!anon.ok) {
    // Solo los mensajes escritos para la persona (motivos, permisos, cuenta inexistente); nunca un error crudo de la base.
    const err = (anon.data as { message?: string; code?: string } | null) ?? {};
    // MC###: errores de negocio con mensaje para la persona (docs/errores.md), como MC401 (último dueño).
    const shown = ['23514', '42501', 'P0002'].includes(String(err.code)) || /^MC\d{3}$/.test(String(err.code)) ? err.message : null;
    console.error('borrar-cuenta: la base no borró los datos', anon.status, err.code ?? '');
    return json({ error: shown || 'No se pudo borrar la cuenta. Probá de nuevo en un rato.' }, err.code === 'P0002' ? 404 : 409, origin);
  }

  // 4) El login (el perfil, ya sin datos, se va por cascade)
  const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${target}`, { method: 'DELETE', headers: admin, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!del?.ok && del?.status !== 404) {
    console.error('borrar-cuenta: no se pudo borrar el login', del?.status ?? 0);
    return json({ error: 'Los datos ya se borraron, pero no pudimos cerrar el acceso. Volvé a tocar "Borrar" en un rato: se puede reintentar sin problema.' }, 502, origin);
  }
  return json({ ok: true, self }, 200, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  // Una consulta que tarda demasiado o se corta: se contesta con un mensaje claro (sin esto el navegador ve "sin conexión").
  try { return await handle(req, origin); }
  catch (e) {
    console.error('borrar-cuenta: corte', e instanceof Error ? e.name : 'error');
    return json({ error: 'El sistema tardó demasiado. Volvé a intentar en un rato: se puede repetir sin problema.' }, 503, origin);
  }
});
