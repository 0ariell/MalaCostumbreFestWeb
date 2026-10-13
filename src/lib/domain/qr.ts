/**
 * QR anti-captura (docs/seguridad.md §5).
 *
 * Formato:  MC1.<ticketId>.<ventana>.<firma>
 *   ventana = floor(epoch / 30 s) para el QR dinámico, o "S" para el QR fijo del mail.
 *   firma   = primeros 12 hex de HMAC-SHA256(K, "<ticketId>.<ventana>")
 *   K       = clave de verificación = sha256(secreto de la entrada) en hex. La base se la da al dueño de la
 *             entrada (para mostrar el QR) y a la puerta (para verificar sin señal); el secreto crudo no sale.
 *             En línea verifica la base: check_in_token (supabase/migrations/*_qr_verificable.sql).
 *
 * El QR dinámico cambia cada 30 s: una captura deja de valer al minuto.
 * Se acepta la ventana actual y la anterior para tolerar relojes desfasados.
 */

export const QR_PREFIX = 'MC1';
export const ROTATION_SECONDS = 30;

const enc = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const windowAt = (ms: number, seconds = ROTATION_SECONDS) => Math.floor(ms / 1000 / seconds);

export async function signToken(ticketId: string, secret: string, window: number | 'S'): Promise<string> {
  const sig = (await hmacHex(secret, `${ticketId}.${window}`)).slice(0, 12);
  return `${QR_PREFIX}.${ticketId}.${window}.${sig}`;
}

export const dynamicToken = (ticketId: string, secret: string, now = Date.now()) =>
  signToken(ticketId, secret, windowAt(now));
export const staticToken = (ticketId: string, secret: string) => signToken(ticketId, secret, 'S');

export interface ParsedToken {
  ticketId: string;
  window: number | 'S';
  sig: string;
}

export function parseToken(raw: string): ParsedToken | null {
  const parts = raw.trim().split('.');
  if (parts.length !== 4 || parts[0] !== QR_PREFIX) return null;
  const [, ticketId, w, sig] = parts;
  if (!ticketId || !sig) return null;
  if (w === 'S') return { ticketId, window: 'S', sig };
  const n = Number(w);
  return Number.isInteger(n) ? { ticketId, window: n, sig } : null;
}

export type TokenCheck = 'valido' | 'valido_fijo' | 'vencido' | 'firma_invalida';

export async function verifyToken(p: ParsedToken, secret: string, now = Date.now()): Promise<TokenCheck> {
  const expected = (await hmacHex(secret, `${p.ticketId}.${p.window}`)).slice(0, 12);
  if (expected !== p.sig) return 'firma_invalida';
  if (p.window === 'S') return 'valido_fijo';
  const current = windowAt(now);
  return p.window === current || p.window === current - 1 ? 'valido' : 'vencido';
}
