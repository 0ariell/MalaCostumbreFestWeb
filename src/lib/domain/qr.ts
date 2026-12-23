/**
 * QR anti-captura (docs/seguridad.md §5).
 *
 * Formato:  MC1.<ticketId>.<ventana>.<firma>
 *   ventana = floor(epoch / 30 s) para el QR dinámico, o "S" para el QR fijo del mail.
 *   firma   = primeros 12 hex de HMAC-SHA256(K, "<ticketId>.<ventana>")
 *   K       = clave de verificación = sha256(secreto de la entrada) en hex. La base se la da al dueño de la
 *             entrada (para mostrar el QR) y a la puerta (para verificar sin señal); el secreto crudo no sale.
 *             En línea verifica la base: check_in_token (supabase/archivo/*_qr_verificable.sql).
 *
 * Hoy la web y el mail muestran el mismo QR fijo ("S"). La puerta sigue aceptando el dinámico (ventana actual
 * y anterior) por compatibilidad, pero ya no se genera.
 *
 * QR firmado (F7.2):  MC2.<ticketId>.<generación>.<firma>
 *   generación = 8 hex de sha256("gen." + secreto): cambia al transferir o repartir (la puerta la trae en su lista).
 *   firma      = Ed25519 de "MC2.<ticketId>.<generación>" con la clave privada del servidor, en base64url (86 letras).
 *   La puerta lo comprueba sin señal con la clave pública (door_qr_config). Lo arma el servidor: la web solo lo muestra.
 */

const QR_PREFIX = 'MC1';
const ROTATION_SECONDS = 30;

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

interface ParsedToken {
  ticketId: string;
  window: number | 'S';
  sig: string;
}

/** QR firmado por el servidor (MC2). */
export interface SignedToken {
  ticketId: string;
  gen: string;
  sig: string;
}

export const isSignedToken = (raw: string) => raw.startsWith('MC2.');

export function parseSigned(raw: string): SignedToken | null {
  const parts = raw.trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'MC2') return null;
  const [, ticketId, gen, sig] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(ticketId) || !/^[0-9a-f]{8}$/.test(gen) || !/^[A-Za-z0-9_-]{86}$/.test(sig)) return null;
  return { ticketId, gen, sig };
}

const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

const keyCache = new Map<string, Promise<CryptoKey | null>>();

/** Importa la clave pública (32 bytes en base64url). null si el navegador no sabe Ed25519. */
export function importPublicKey(b64: string): Promise<CryptoKey | null> {
  let k = keyCache.get(b64);
  if (!k) {
    k = crypto.subtle.importKey('raw', fromB64url(b64), { name: 'Ed25519' }, false, ['verify']).catch(() => null);
    keyCache.set(b64, k);
  }
  return k;
}

/**
 * Comprueba la firma Ed25519 de un MC2. 'sin_soporte' si el navegador no sabe Ed25519 (celulares viejos): la puerta
 * compara entonces la huella de la firma que trae su lista (door_list_v5.qr_check).
 */
export async function verifySigned(t: SignedToken, publicKey: string): Promise<'valido' | 'firma_invalida' | 'sin_soporte'> {
  const key = await importPublicKey(publicKey);
  if (!key) return 'sin_soporte';
  try {
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, fromB64url(t.sig), enc.encode(`MC2.${t.ticketId}.${t.gen}`));
    return ok ? 'valido' : 'firma_invalida';
  } catch {
    return 'firma_invalida';
  }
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

type TokenCheck = 'valido' | 'valido_fijo' | 'vencido' | 'firma_invalida';

export async function verifyToken(p: ParsedToken, secret: string, now = Date.now()): Promise<TokenCheck> {
  const expected = (await hmacHex(secret, `${p.ticketId}.${p.window}`)).slice(0, 12);
  if (expected !== p.sig) return 'firma_invalida';
  if (p.window === 'S') return 'valido_fijo';
  const current = windowAt(now);
  return p.window === current || p.window === current - 1 ? 'valido' : 'vencido';
}
