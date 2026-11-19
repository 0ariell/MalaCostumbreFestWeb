/**
 * Avisos al celular de los dueños: activar, desactivar y probar en este celular.
 * El navegador guarda la suscripción; la base la anota con push_subscribe (solo dueños) y la función
 * enviar-avisos manda una notificación por cada entrada o QR entregado.
 */
import { supabaseKey, supabaseUrl } from '@/config/supabase';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

const SW = '/avisos-sw.js';
const SCOPE = '/panel/';

async function rpc<T>(name: string, body: Record<string, unknown> = {}): Promise<Result<T>> {
  const token = await auth.accessToken();
  if (!token) return fail('Tu sesión venció. Volvé a ingresar.');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) return fail(String(data?.message || 'No se pudo completar. Probá de nuevo.'));
    return ok(data as T);
  } catch { return fail('No hay conexión. Probá de nuevo.'); }
}

/** La clave pública llega en base64 url; el navegador la pide en bytes. */
function keyBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export type PushState = 'sin-soporte' | 'instalar-iphone' | 'bloqueado' | 'apagado' | 'activo';

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const push = {
  /** Qué puede hacer este celular ahora. */
  async state(): Promise<PushState> {
    if (typeof window === 'undefined') return 'sin-soporte';
    // En iPhone los avisos solo andan con el panel agregado a la pantalla de inicio.
    if (isIos() && !isStandalone()) return 'instalar-iphone';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'sin-soporte';
    if (Notification.permission === 'denied') return 'bloqueado';
    const reg = await navigator.serviceWorker.getRegistration(SCOPE);
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'activo' : 'apagado';
  },

  async enable(): Promise<Result> {
    const key = await rpc<string | null>('push_public_key');
    if (!key.ok) return key;
    if (!key.value) return fail('Los avisos se están preparando. Probá de nuevo en un minuto.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return fail(permission === 'denied' ? 'El celular bloqueó los avisos. Habilitalos en los ajustes del navegador.' : 'No diste permiso para los avisos.');
    try {
      const reg = await navigator.serviceWorker.register(SW, { scope: SCOPE });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key.value) as BufferSource });
      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      return rpc('push_subscribe', { p_endpoint: json.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth, p_ua: navigator.userAgent.slice(0, 200) });
    } catch {
      return fail('Este celular no pudo activar los avisos. Probá de nuevo o desde otro navegador.');
    }
  },

  async disable(): Promise<Result> {
    try {
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
      return ok(undefined);
    } catch { return fail('No se pudieron apagar los avisos. Probá de nuevo.'); }
  },

  test: () => rpc<null>('push_test'),
};
