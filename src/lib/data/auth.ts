/** Supabase Auth: claves públicas en apikey; sesiones verificadas por el servidor. */
import { supabaseUrl, supabaseKey, activeEventId, FECHA_KEY } from '@/config/supabase';
import type { Profile, Role } from '@/lib/domain/types';
import { recordError } from '@/lib/errorLog';

export type MfaFactor = { id: string; factor_type?: string; status?: string; friendly_name?: string };
type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; factors?: MfaFactor[] };
type Session = { access_token: string; refresh_token: string; expires_at: number; user: AuthUser };
const KEY = 'mc-auth-session';
/**
 * Roles verificados de la última vez (plan 13 · A.8.5): con sesión guardada, la pantalla se muestra
 * al instante con estos roles y la verificación con el servidor corre en paralelo. La autoridad sigue
 * siendo la base (RLS): un rol viejo solo podría mostrar un menú, nunca datos ajenos.
 */
const ROLES_KEY = 'mc-auth-roles';
/** Una sesión verificada hace menos de esto no se vuelve a verificar al cambiar de página. */
const VERIFY_EVERY_MS = 5 * 60e3;
type RolesCache = { userId: string; roles: Role[]; at: number };
function readRolesCache(): RolesCache | null {
  try { const v = JSON.parse(localStorage.getItem(ROLES_KEY) || 'null'); return v && Array.isArray(v.roles) && typeof v.userId === 'string' ? v : null; } catch { return null; }
}
function writeRolesCache(value: RolesCache | null) {
  try { value ? localStorage.setItem(ROLES_KEY, JSON.stringify(value)) : localStorage.removeItem(ROLES_KEY); } catch { /* sin almacenamiento */ }
}
/**
 * El permiso de acceso (token) dura 1 hora y solo se renueva con internet. Un celular de puerta o barra puede pasar
 * más tiempo sin señal: la identidad guardada sigue valiendo (el servidor revalida todo al subir) hasta este margen.
 */
const SESSION_GRACE_S = 48 * 3600;
const RENEW_BEFORE_S = 300;
let verifiedAt = 0;
const listeners = new Set<() => void>();
const EMPTY_ROLES: Role[] = [];
let session: Session | null = null;
let initialized = false;
let cachedProfile: Profile | null = null;
let verifiedRoles = EMPTY_ROLES;
let epoch = 0;
let bootstrapPending: Promise<void> | null = null;
let refreshPending: Promise<boolean> | null = null;
let status = { ready: false, error: '' };
const authConfigured = Boolean(supabaseUrl && supabaseKey);
const emit = () => listeners.forEach(fn => fn());
function setStatus(error = '') { status = { ready: true, error }; emit(); }
function stored(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Session | null;
    return s?.access_token && s.refresh_token && s.user?.id && Number.isFinite(s.expires_at) ? s : null;
  } catch { return null; }
}
function load() {
  if (initialized) return;
  initialized = true;
  if (typeof localStorage === 'undefined') return;
  session = stored();
  const cached = session ? readRolesCache() : null;
  const fresh = session && session.expires_at > Date.now()/1000 + 60;
  // Los roles de la última verificación se usan siempre que sean de esta misma persona: sin señal no hay otra fuente.
  if (cached && session && cached.userId === session.user.id) {
    verifiedRoles = cached.roles;
    verifiedAt = cached.at;
  }
  if (fresh && cached?.userId === session!.user.id) {
    status = { ready: true, error: '' };
  } else if (!session) {
    status = { ready: true, error: '' };   // sin sesión guardada no hay nada que verificar
  }
}
function persist(next: Session | null) {
  initialized = true;
  const sameUser = session?.user.id === next?.user.id;
  session = next;
  cachedProfile = null;
  if (!sameUser || !next) { verifiedRoles = EMPTY_ROLES; verifiedAt = 0; writeRolesCache(null); }
  try { next ? localStorage.setItem(KEY, JSON.stringify(next)) : localStorage.removeItem(KEY); } catch { /* sesión en memoria */ }
  emit();
}
class AuthError extends Error { constructor(message: string, readonly status: number, readonly code = '') { super(message); } }

/**
 * Los mensajes de Supabase llegan en inglés y en lenguaje técnico.
 * Acá se traducen a qué pasó y qué hacer (docs/historico/11-investigacion-ux.md §3).
 */
const JUST_SENT = 'Ya te mandamos un mail recién. Esperá un minuto antes de pedir otro.';
export function humanAuthError(status: number, raw: string, code = ''): string {
  const m = `${code} ${raw}`.toLowerCase();
  if (m.includes('invalid login credentials') || code === 'invalid_credentials') return 'El mail o la contraseña no coinciden. Revisalos o recuperá tu contraseña.';
  if (m.includes('email not confirmed') || code === 'email_not_confirmed') return 'Todavía no confirmaste tu mail. Buscá el mail de confirmación (mirá también en Spam o Promociones).';
  if (m.includes('already registered') || m.includes('already been registered') || code === 'user_already_exists') return 'Ya hay una cuenta con ese mail. Ingresá o recuperá tu contraseña.';
  if (m.includes('weak') || m.includes('pwned') || code === 'weak_password') return 'Esa contraseña es muy común o ya apareció en filtraciones. Elegí otra (una frase corta funciona bien).';
  if (m.includes('should be different') || code === 'same_password') return 'La contraseña nueva tiene que ser distinta de la anterior.';
  if (code === 'over_email_send_rate_limit' && /security purposes|seconds/.test(m)) return JUST_SENT;
  if (m.includes('expired') || (m.includes('invalid') && m.includes('token')) || code === 'otp_expired') return 'El link venció o ya se usó. Pedí uno nuevo.';
  if ((m.includes('signup') && m.includes('not allowed')) || code === 'signup_disabled') return 'El registro está cerrado por ahora.';
  if (m.includes('invalid format') || code === 'email_address_invalid') return 'Ese mail no parece válido. Revisalo.';
  // El envío de mails incluido en Supabase tiene un tope bajo por hora en todo el proyecto (se sube con SMTP propio, etapa 4).
  if (code === 'over_email_send_rate_limit' || m.includes('email rate limit')) return 'Se alcanzó el límite de mails por hora del sistema. Probá de nuevo en una hora; si es urgente, escribinos.';
  if (status === 429 || m.includes('rate limit')) return 'Hubo demasiados intentos seguidos. Esperá unos minutos y probá de nuevo.';
  if (status >= 500) return 'El sistema de cuentas no responde. Probá de nuevo en unos minutos.';
  return 'No se pudo completar. Probá de nuevo y, si sigue, escribinos.';
}

async function request(path: string, body?: unknown, bearer?: string, method = 'POST') {
  if (!authConfigured) throw new Error('El acceso todavía no está configurado.');
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/auth/v1/${path}`, {
      method, headers: { apikey: supabaseKey, ...(bearer ? {Authorization:`Bearer ${bearer}`} : {}), 'Content-Type':'application/json' },
      ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(15000),
    });
  } catch {
    throw new AuthError('No hay conexión o el sistema tardó demasiado. Revisá tu internet y probá de nuevo.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(data.error_code || data.code || '');
    throw new AuthError(humanAuthError(response.status, String(data.msg || data.error_description || data.message || ''), code), response.status, code);
  }
  return data;
}
function saveSession(data: any, expectedEpoch: number) {
  if (expectedEpoch !== epoch || !data.access_token || !data.refresh_token || !data.user?.id) return false;
  const expiry = Number(data.expires_in ?? 3600);
  if (!Number.isFinite(expiry) || expiry <= 0) return false;
  persist({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+expiry,user:data.user});
  return true;
}
/**
 * Cuenta que ya estaba registrada y se confirma recién ahora, con el código. Alguien pudo registrarla antes con el mail de otra
 * persona y una contraseña suya: al confirmarla el dueño del mail, esa contraseña empezaría a servir. Se reemplaza por una al azar
 * (quien la quiera elige otra con "Olvidé mi contraseña"). No se tocan las ya confirmadas ni la que se acaba de crear con el código.
 */
function staleUnconfirmed(u: { created_at?: string; email_confirmed_at?: string; last_sign_in_at?: string; user_metadata?: { via?: string } } | undefined, since: number | null) {
  const created = Date.parse(u?.created_at ?? ''), confirmed = Date.parse(u?.email_confirmed_at ?? ''), now = Date.parse(u?.last_sign_in_at ?? '');
  // `since`: un intento anterior quedó sin respuesta y pudo confirmarla él (10 min de margen por si el reloj del celular está mal).
  const justNow = Math.abs(now - confirmed) < 60e3 || (since !== null && confirmed > since - 10 * 60e3);
  return justNow && (u?.user_metadata?.via !== 'codigo' || confirmed - created > 15 * 60e3);
}
/** Intento de confirmar un mail que no terminó: si se corta la señal, el próximo sabe que esa cuenta pudo confirmarse a medias. */
const TRY_KEY = 'mc-codigo-intento';
const lastTry = (mail: string): number | null => {
  try { const v = JSON.parse(localStorage.getItem(TRY_KEY) ?? 'null') as { mail?: string; at?: number } | null; return v?.mail === mail && typeof v.at === 'number' ? v.at : null; } catch { return null; }
};
const saveTry = (mail: string | null) => { try { if (mail) localStorage.setItem(TRY_KEY,JSON.stringify({mail,at:Date.now()})); else localStorage.removeItem(TRY_KEY); } catch { /* sin almacenamiento */ } };
async function dropOldPassword(token: string) {
  const random = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2,'0')).join('');
  // Un corte de señal acá no puede dejar sirviendo la contraseña vieja: se prueba dos veces y, si no, no se entra.
  const change = () => request('user',{password:`Mc1!${random}`},token,'PUT');
  // Si el primer cambio entró y solo se perdió la respuesta, el segundo dice que la clave es la misma: ya está.
  await change().catch(() => change().catch((e) => { if (!(e instanceof AuthError && e.code === 'same_password')) throw e; }));
}
async function loadRoles(expectedEpoch: number) {
  const token = session?.access_token;
  const userId = session?.user.id;
  if (!token || !userId) return;
  const query = new URLSearchParams({select:'role',user_id:`eq.${userId}`,event_id:`eq.${activeEventId}`,active:'eq.true'});
  const response = await fetch(`${supabaseUrl}/rest/v1/event_roles?${query}`,{headers:{apikey:supabaseKey,Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('No se pudieron verificar tus permisos. Intentá nuevamente.');
  const rows = await response.json() as {role:Role}[];
  if (epoch !== expectedEpoch || session?.access_token !== token) return;
  const valid = new Set<Role>(['owner','organizador','rrpp','puerta','barra','cliente','invitado']);
  const next = Array.from(new Set(rows.map(r => r.role).filter(r => valid.has(r))));
  if (next.length !== verifiedRoles.length || next.some((r) => !verifiedRoles.includes(r))) verifiedRoles = next;
  verifiedAt = Date.now();
  writeRolesCache({ userId, roles: verifiedRoles, at: verifiedAt });
  emit();
}
/**
 * Anti-bots (plan 13 · B.5): con Cloudflare Turnstile activo en Supabase Auth (pendiente externo E.5),
 * registro, ingreso y recuperar contraseña mandan el token del desafío. Sin clave, no cambia nada.
 */
export const TURNSTILE_SITE_KEY = (import.meta.env.PUBLIC_TURNSTILE_SITE_KEY as string | undefined) || '';
const captcha = (token?: string) => (token ? { gotrue_meta_security: { captcha_token: token } } : {});
const redirectOrigin = () => typeof location !== 'undefined' ? location.origin : 'https://malacostumbrefest.com.ar';
async function consumeConfirmation() {
  if (typeof location === 'undefined') return;
  const params = new URLSearchParams(location.hash.slice(1));
  if (!['signup', 'magiclink'].includes(params.get('type') || '')) return;
  const token = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!token || !refreshToken) return;
  const attempt = ++epoch;
  try {
    const user = await request('user',undefined,token,'GET');
    if (!saveSession({access_token:token,refresh_token:refreshToken,expires_in:Number(params.get('expires_in') || 3600),user},attempt)) throw new Error('No se pudo confirmar la sesión.');
  } finally {
    // El fragmento contiene credenciales: quitarlo aun si la verificación falla.
    history.replaceState(null,'',location.pathname + location.search);
  }
}
export const authStore = {
  /** F9.1: la sesión tal cual (token y factores), para la pantalla del segundo paso. */
  sessionSnapshot: () => { load(); return session; },
  rolesSnapshot: () => { load(); return verifiedRoles; },
  statusSnapshot: () => { load(); return status; },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  snapshot(): Profile | null {
    load();
    const u = session?.user;
    // Con el token vencido y sin señal, la persona sigue siendo la misma: se la reconoce un tiempo para no sacarla de la puerta o la barra.
    if (!u || session!.expires_at + SESSION_GRACE_S <= Date.now()/1000) return null;
    if (!cachedProfile) cachedProfile = {id:u.id,name:String(u.user_metadata?.name || u.email?.split('@')[0] || 'Usuario'),email:u.email || '',dni:String(u.user_metadata?.dni || '')};
    return cachedProfile;
  },
};
export const auth = {
  async accessToken() {
    load();
    if (session && session.expires_at <= Date.now()/1000+60) await auth.refresh();
    return session && session.expires_at > Date.now()/1000 ? session.access_token : null;
  },
  /** Verifica la sesión con el servidor. Si se verificó hace menos de 5 min (en esta u otra página), no repite. */
  async bootstrap(force = false): Promise<void> {
    if (bootstrapPending) return bootstrapPending;
    load();
    const hasConfirmation = typeof location !== 'undefined' && /(?:^|&)type=(?:signup|magiclink)(?:&|$)/.test(location.hash.slice(1));
    const fresh = !!session && session.expires_at > Date.now()/1000 + 60;
    if (!force && !hasConfirmation && status.ready && (!session || (fresh && Date.now() - verifiedAt < VERIFY_EVERY_MS))) return;
    bootstrapPending = (async () => {
      let attempt = epoch;
      try {
        await consumeConfirmation();
        attempt = epoch;
        const token = await auth.accessToken();
        if (attempt !== epoch) return;
        if (token) {
          const user = await request('user',undefined,token,'GET') as AuthUser;
          if (attempt !== epoch) return;
          if (!user?.id || !session) throw new Error('No se pudo verificar la sesión.');
          if (JSON.stringify(user) !== JSON.stringify(session.user)) persist({...session,user});
          await loadRoles(attempt);
        }
        if (attempt === epoch) setStatus();
      } catch (error) {
        if (attempt !== epoch) return;
        recordError(error, { area: 'autenticación', source: 'supabase auth' });
        // GoTrue devuelve tanto 401 como 403 para sesiones inválidas o revocadas.
        // Conservar una sesión rechazada provoca redirecciones y reintentos infinitos.
        if (error instanceof AuthError && [401,403].includes(error.status)) { verifiedRoles = EMPTY_ROLES; epoch++; persist(null); }
        // Sin señal (o el servidor caído) no se pierden los roles de la última verificación: la puerta y la barra tienen que seguir andando.
        setStatus(error instanceof Error ? error.message : 'No se pudo verificar la sesión.');
      } finally { bootstrapPending = null; }
    })();
    return bootstrapPending;
  },
  async login(email: string,password: string,captchaToken?: string) {
    const attempt = ++epoch;
    const data = await request('token?grant_type=password',{email:email.trim(),password,...captcha(captchaToken)});
    if (!saveSession(data,attempt)) throw new Error('La solicitud de acceso fue reemplazada. Intentá nuevamente.');
    try { await loadRoles(attempt); if (attempt === epoch) setStatus(); }
    catch { if (attempt === epoch) { verifiedRoles = EMPTY_ROLES; setStatus('No se pudieron verificar tus permisos.'); } }
    if (attempt !== epoch) throw new Error('La solicitud de acceso fue reemplazada.');
  },
  async register(input: {name:string;dni:string;email:string;password:string;birthDate:string;phone?:string;news?:boolean;captchaToken?:string}) {
    const attempt = ++epoch;
    const data = await request(`signup?redirect_to=${encodeURIComponent(redirectOrigin()+'/login')}`,{
      email:input.email.trim(),password:input.password,data:{name:input.name.trim(),dni:input.dni.trim(),birth_date:input.birthDate,phone:input.phone,...(input.news ? {marketing_opt_in:true} : {})},
      ...captcha(input.captchaToken),
    });
    const signedIn = saveSession(data,attempt);
    if (signedIn) { try { await loadRoles(attempt); } catch { if (attempt === epoch) verifiedRoles = EMPTY_ROLES; } }
    if (attempt === epoch) setStatus();
    return signedIn;
  },
  /**
   * Compra e ingreso sin contraseña (decisión 028): manda un código por mail. Con `person`, si no hay cuenta se crea con esos
   * datos; sin `person` (pantalla de ingreso) solo entra quien ya tiene una. Si la cuenta existe, sus datos no se tocan.
   * `codigo=1` le avisa al mail que mande solo el código, sin link. Devuelve false si hace menos de un minuto ya salió uno: sirve ese.
   */
  async sendCode(email: string, opts: { person?: {name:string;dni:string;birthDate:string;news?:boolean}; captchaToken?: string } = {}): Promise<boolean> {
    const p = opts.person;
    const sent = request(`otp?redirect_to=${encodeURIComponent(redirectOrigin()+'/login?codigo=1')}`,{
      email:email.trim(),create_user:!!p,
      ...(p ? {data:{name:p.name.trim(),dni:p.dni.trim(),birth_date:p.birthDate,via:'codigo',...(p.news ? {marketing_opt_in:true} : {})}} : {}),
      ...captcha(opts.captchaToken),
    });
    // Igual que "Olvidé mi contraseña": no se cuenta si ese mail tiene cuenta o no.
    try { await sent; }
    catch (e) {
      if (e instanceof AuthError && e.message === JUST_SENT) return false;
      if (p || !(e instanceof AuthError && e.code === 'otp_disabled')) throw e;
    }
    return true;
  },
  /** Cambia el código por la sesión. Si algo falla no se crea ninguna sesión a medias. */
  async verifyCode(email: string,code: string) {
    const attempt = ++epoch;
    const mail = email.trim().toLowerCase(), since = lastTry(mail);
    if (since === null) saveTry(mail);
    let data: any;
    try { data = await request('verify',{type:'email',email:email.trim(),token:code}); }
    catch (e) {
      if (e instanceof AuthError && (e.code === 'otp_expired' || e.status === 403)) {
        if (since === null) saveTry(null);
        throw new Error('Ese código no es correcto o ya venció. Revisalo o pedí uno nuevo.');
      }
      throw e;
    }
    if (data.access_token && staleUnconfirmed(data.user,since)) await dropOldPassword(data.access_token);
    saveTry(null);
    if (!saveSession(data,attempt)) throw new Error('No se pudo ingresar con ese código. Pedí uno nuevo.');
    try { await loadRoles(attempt); if (attempt === epoch) setStatus(); }
    catch { if (attempt === epoch) { verifiedRoles = EMPTY_ROLES; setStatus('No se pudieron verificar tus permisos.'); } }
  },
  /** Acepta (o deja de aceptar) novedades de próximas fechas en la propia cuenta. La fecha la anota la base. */
  async setNews(on: boolean): Promise<boolean> {
    const token = await auth.accessToken(); const id = session?.user.id;
    if (!token || !id) return false;
    try {
      const r = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${id}`,{method:'PATCH',headers:{apikey:supabaseKey,Authorization:`Bearer ${token}`,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({marketing_opt_in:on}),keepalive:true,signal:AbortSignal.timeout(10000)});
      return r.ok;
    } catch { return false; }
  },
  /** ¿Esta cuenta ya acepta novedades? null: no se pudo saber. */
  async news(): Promise<boolean | null> {
    const token = await auth.accessToken(); const id = session?.user.id;
    if (!token || !id) return null;
    try {
      const r = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${id}&select=marketing_opt_in`,{headers:{apikey:supabaseKey,Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10000)});
      const rows = r.ok ? await r.json() as {marketing_opt_in?:boolean}[] : [];
      return rows[0] ? rows[0].marketing_opt_in === true : null;
    } catch { return null; }
  },
  /** Reenvía el mail de confirmación de la cuenta. */
  async resendConfirmation(email: string) { await request(`resend?redirect_to=${encodeURIComponent(redirectOrigin()+'/login')}`,{type:'signup',email:email.trim()}); },
  async recover(email: string,captchaToken?: string) { await request(`recover?redirect_to=${encodeURIComponent(redirectOrigin()+'/restablecer')}`,{email:email.trim(),...captcha(captchaToken)}); },
  async refresh(): Promise<boolean> {
    if (refreshPending) return refreshPending;
    load();
    if (!session?.refresh_token) return false;
    const token = session.refresh_token, user = session.user.id;
    // F9.3 · Con varias pestañas, renueva una a la vez. Si otra ya la renovó (la clave de renovación sirve una sola
    // vez), se usa esa en vez de pedir otra o, peor, cerrar la sesión de todas por una clave ya usada.
    const renewedElsewhere = () => {
      const s = stored();
      if (!s || s.user.id !== user || s.refresh_token === token || s.expires_at <= Date.now()/1000 + 60) return false;
      persist(s); return true;
    };
    const run = async () => {
      if (renewedElsewhere()) return true;
      if (session?.user.id !== user) return false;   // cerró sesión mientras esperaba su turno
      const attempt = epoch;
      try { return saveSession(await request('token?grant_type=refresh_token',{refresh_token:token}),attempt); }
      catch (error) {
        if (renewedElsewhere()) return true;
        if (attempt === epoch && error instanceof AuthError && [400,401,403].includes(error.status)) { epoch++; persist(null); }
        return false;
      }
    };
    refreshPending = (async () => {
      let locked: Promise<unknown> | null = null;
      try { locked = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('mc-auth-refresh', run) : null; } catch { /* sin candado */ }
      // Si el navegador no da el candado (algunos navegadores dentro de apps), sigue sin él: `run` nunca falla.
      try { return (locked ? await locked.catch(run) : await run()) === true; }
      finally { refreshPending = null; }
    })();
    return refreshPending;
  },
  /** F9.1 · Para `mfa.ts` (baja solo con la pantalla del segundo paso). */
  internals: { request, epoch: () => epoch, adopt(data: any, attempt: number) { if (!saveSession(data, attempt)) throw new Error('Intentá nuevamente.'); return auth.bootstrap(true); } },
  async updatePassword(password: string,token: string) { await request('user',{password},token,'PUT'); },
  async logout() {
    load(); const token = session?.access_token;
    epoch++; persist(null); setStatus();
    // Al volver a entrar se pregunta de nuevo con qué fecha trabajar.
    try { localStorage.removeItem(FECHA_KEY); localStorage.removeItem(`${FECHA_KEY}-elegida`); localStorage.removeItem('mc-fechas-cache'); } catch { /* sin almacenamiento */ }
    if (token) { try { await request('logout',{},token); } catch { /* cierre local garantizado */ } }
  },
};
if (typeof window !== 'undefined') {
  window.addEventListener('storage',e => {
    if (e.key !== KEY && e.key !== null) return;
    epoch++; session = null; initialized = false; cachedProfile = null; verifiedRoles = EMPTY_ROLES; load(); emit(); const running = bootstrapPending; void Promise.resolve(running).then(() => auth.bootstrap());
  });
  // Re-verificación espaciada: cada 5 min con la pantalla visible y al volver a la pestaña (si ya pasaron 5 min).
  window.setInterval(() => { if (session && document.visibilityState === 'visible') void auth.bootstrap(); },VERIFY_EVERY_MS);
  window.addEventListener('focus',() => { void auth.bootstrap(); });
  // F9.3 · Renovación antes de vencer (5 min antes), con la pantalla a la vista y señal: ningún pedido sale con un
  // permiso vencido ni espera a renovarlo. Sin señal no insiste; vuelve a mirar al recuperarla o al volver a la pestaña.
  const renewSoon = () => { if (session && document.visibilityState === 'visible' && navigator.onLine !== false && session.expires_at - Date.now()/1000 < RENEW_BEFORE_S) void auth.refresh(); };
  window.setInterval(renewSoon, 60e3);
  window.addEventListener('visibilitychange', renewSoon);   // sale del documento y llega a la ventana
  window.addEventListener('online', renewSoon);
}
