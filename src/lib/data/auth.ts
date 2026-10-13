/**
 * Cliente de autenticación Supabase GoTrue para el sitio estático.
 * No almacena contraseñas. Los tokens de sesión provienen exclusivamente de Supabase.
 * Sin PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY, todas las acciones fallan cerradas.
 */
import type { Profile } from '@/lib/domain/types';

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; email_confirmed_at?: string | null };
type Session = { access_token: string; refresh_token: string; expires_at: number; user: AuthUser };
const KEY = 'mc-auth-session';
const listeners = new Set<() => void>();
let session: Session | null = null;
let initialized = false;
let cachedProfile: Profile | null = null;
const url = (import.meta.env.PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const anon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '';
export const authConfigured = Boolean(url && anon);

function emit() { listeners.forEach((l) => l()); }
function load() {
  if (initialized) return;
  initialized = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Session;
      if (saved.access_token && saved.refresh_token && saved.user?.id) session = saved;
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
  emit();
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    initialized = false;
    load();
    cachedProfile = null;
    emit();
  });
}
export const authStore = {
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
    headers: { apikey: anon, Authorization: `Bearer ${bearer || anon}`, 'Content-Type': 'application/json' },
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
export const auth = {
  async login(email: string, password: string) {
    const data = await request('token?grant_type=password', { email: email.trim(), password });
    if (!saveSession(data)) throw new Error('No se pudo iniciar sesión.');
  },
  async register(input: { name: string; dni: string; email: string; password: string; birthDate: string; phone?: string }) {
    const data = await request('signup', {
      email: input.email.trim(), password: input.password,
      data: { name: input.name.trim(), dni: input.dni.trim(), birth_date: input.birthDate, phone: input.phone },
    });
    saveSession(data);
    return Boolean(data.access_token);
  },
  async recover(email: string) {
    await request('recover', { email: email.trim() });
  },
  async refresh() {
    load();
    if (!session?.refresh_token) return false;
    try { return saveSession(await request('token?grant_type=refresh_token', { refresh_token: session.refresh_token })); }
    catch { persist(null); return false; }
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
