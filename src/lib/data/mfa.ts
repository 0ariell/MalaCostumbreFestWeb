/** F9.1 · Segundo paso con una app de verificación (Google Authenticator, Authy…). Solo lo baja la pantalla DosPasos. */
import { auth, type MfaFactor } from './auth';
import { mfaErrorText } from '@/lib/domain/mfa';

/** Pedido a Supabase Auth con los errores del segundo paso traducidos. */
async function call(path: string, body?: unknown, bearer?: string, method = 'POST') {
  try { return await auth.internals.request(path, body, bearer, method); }
  catch (e) { const err = e as Error & { code?: string }; throw new Error(mfaErrorText(err.code ?? '', err.message)); }
}

/** Empieza a activarlo: devuelve el QR para escanear y la clave para cargar a mano. */
export async function enrollTotp(): Promise<{ id: string; qr: string; secret: string; uri: string }> {
  const token = await auth.accessToken();
  if (!token) throw new Error('Tu sesión venció. Volvé a ingresar.');
  // Un intento anterior que no se terminó deja un factor sin verificar: se borra para empezar limpio.
  const user = await call('user', undefined, token, 'GET') as { factors?: MfaFactor[] };
  for (const f of user.factors ?? []) if (f.status !== 'verified') await call(`factors/${f.id}`, undefined, token, 'DELETE').catch(() => undefined);
  const data = await call('factors', { factor_type: 'totp', friendly_name: `Celular ${new Date().toISOString().slice(0, 16)}`, issuer: 'Mala Costumbre' }, token);
  return { id: String(data.id), qr: String(data.totp?.qr_code ?? ''), secret: String(data.totp?.secret ?? ''), uri: String(data.totp?.uri ?? '') };
}

/** Verifica el código de 6 números: la sesión pasa a aal2 (y, si se estaba activando, queda activado). */
export async function verifyTotp(factorId: string, code: string) {
  const token = await auth.accessToken();
  if (!token) throw new Error('Tu sesión venció. Volvé a ingresar.');
  const attempt = auth.internals.epoch();
  const challenge = await call(`factors/${factorId}/challenge`, {}, token);
  const data = await call(`factors/${factorId}/verify`, { challenge_id: challenge.id, code: code.replace(/\D/g, '') }, token);
  await auth.internals.adopt(data, attempt);
}
