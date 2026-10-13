/**
 * Cliente de autenticación Supabase GoTrue para el sitio estático.
 * No almacena contraseñas. Los tokens de sesión provienen exclusivamente de Supabase.
 * Sin PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY, todas las acciones fallan cerradas.
 */
import { supabaseUrl, supabaseKey } from '@/config/supabase';
import type { Profile, Role } from '@/lib/domain/types';

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; email_confirmed_at?: string | null };
type Session = { access_token: string; refresh_token: string; expires_at: number; user: AuthUser };
const KEY = 'mc-auth-session';
const listeners = new Set<() => void>();
let session: Session | null = null;
let initialized = false;
let cachedProfile: Profile | null = null;
const EMPTY_ROLES: Role[] = [];
let verifiedRoles: Role[] = EMPTY_ROLES;
let bootstrapRunning = false;
const url = supabaseUrl;
const anon = supabaseKey;
export const authConfigured = Boolean(url && anon);

function emit() { listeners.forEach((l) => l()); }
function load() {
  if (initialized) return;
  initialized = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(KEY);
    session = null;
    if (raw) {
      const saved = JSON.parse(raw) as Session;
      session = saved.access_token && saved.refresh_token && saved.user?.id ? saved : null;
    }
  } catch { session = null; }
}
function persist(next: Session | null) {
  initialized = true;
  session = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch { /* sesión en memoria si storage está deshabilitado */ }
  cachedProfile = null;
  verifiedRoles = EMPTY_ROLES;
  emit();
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    initialized = false;
    load();
    cachedProfile = null;
    verifiedRoles = EMPTY_ROLES;
    emit();
  });
}
export const authStore = {
  rolesSnapshot() { return verifiedRoles; },
  subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
  snapshot(): Profile | null {
    load();
    const u = session?.user;
    if (!u || session!.expires_at <= Date.now() / 1000) return null;
    if (!cachedProfile) cachedProfile = { id: u.id, name: String(u.user_metadata?.name || u.email?.split('@')[0] || 'Usuario'), email: u.email ?? '', dni: String(u.user_metadata?.dni || '') };
    return cachedProfile;
  },
};

async function request(path: string, body: unknown, bearer?: string) {
  if (!authConfigured) throw new Error('El acceso todavía no está configurado. Contactá a la organización.');
  const res = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: anon, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 429 ? 'Demasiados intentos. Volvé a probar más tarde.' : String(data.msg || data.error_description || data.message || 'No se pudo completar la operación.'));
  return data;
}
function saveSession(data: any) {
  if (!data.access_token || !data.refresh_token || !data.user) return false;
  persist({
    access_token: data.access_token, refresh_token: data.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600), user: data.user,
  });
  return true;
}
async function loadRoles() {
  load();
  if (!session || !authConfigured) return;
  const response = await fetch(`${url}/rest/v1/event_roles?select=role&user_id=eq.${encodeURIComponent(session.user.id)}&active=eq.true`, {
    headers: { apikey: anon, Authorization: `Bearer ${session.access_token}` },
  });
  if (!response.ok) throw new Error('No se pudieron verificar tus permisos.');
  const rows = await response.json() as { role: Role }[];
  verifiedRoles = Array.from(new Set(rows.map(r => r.role)));
  emit();
}

let refreshPending: Promise<boolean> | null = null;
export const auth = {
  async accessToken() {
    load();
    if (session && session.expires_at <= Date.now() / 1000 + 60) await auth.refresh();
    return session?.access_token ?? null;
  },
  async bootstrap() {
    if (bootstrapRunning) return;
    bootstrapRunning = true;
    try {
      load();
      if (!session) return;
      if (session.expires_at <= Date.now() / 1000 + 60) await auth.refresh();
      await loadRoles();
    } catch { verifiedRoles = EMPTY_ROLES; emit(); }
    finally { bootstrapRunning = false; }
  },
  async login(email: string, password: string) {
    const data = await request('token?grant_type=password', { email: email.trim(), password });
    if (!saveSession(data)) throw new Error('No se pudo iniciar sesión.');
    try { await loadRoles(); } catch { verifiedRoles = EMPTY_ROLES; emit(); }
  },
  async register(input: { name: string; dni: string; email: string; password: string; birthDate: string; phone?: string }) {
    const data = await request('signup', {
      email: input.email.trim(), password: input.password,
      data: { name: input.name.trim(), dni: input.dni.trim(), birth_date: input.birthDate, phone: input.phone },
    });
    if (saveSession(data)) {
      try { await loadRoles(); } catch { verifiedRoles = EMPTY_ROLES; emit(); }
    }
    return Boolean(data.access_token);
  },
  async recover(email: string) {
    await request(`recover?redirect_to=${encodeURIComponent(location.origin + '/restablecer')}`, { email: email.trim() });
  },
  async refresh() {
    if (refreshPending) return refreshPending;
    load();
    if (!session?.refresh_token) return false;
    const token = session.refresh_token;
    refreshPending = (async () => {
      try { return saveSession(await request('token?grant_type=refresh_token', { refresh_token: token })); }
      catch { persist(null); return false; }
      finally { refreshPending = null; }
    })();
    return refreshPending;
  },
  async updatePassword(password: string, accessToken: string) {
    if (!authConfigured) throw new Error('El acceso no está configurado.');
    const response = await fetch(`${url}/auth/v1/user`, { method: 'PUT', headers: { apikey: anon, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (!response.ok) throw new Error('El enlace venció o no se pudo actualizar la contraseña.');
  },
  async logout() {
    load();
    const token = session?.access_token;
    persist(null);
    if (token && authConfigured) {
      try { await request('logout', {}, token); } catch { /* cierre local garantizado */ }
    }
  },
};

if (typeof window !== 'undefined') {
  window.setInterval(() => { if (session) void auth.bootstrap(); }, 60_000);
  window.addEventListener('focus', () => { void auth.bootstrap(); });
}
