/**
 * F9.1 · Qué le falta a esta sesión para usar los poderes de dueño (decisión D9: 2FA obligatorio para dueños).
 * La autoridad es la base (private.owner_mfa_ok): esto solo decide qué pantalla mostrar.
 *  - 'ok': sigue de largo.
 *  - 'verificar': la cuenta tiene el segundo paso activado y esta sesión todavía no escribió el código.
 *  - 'activar': es dueño y todavía no lo activó (en el panel se pide antes de entrar).
 * aal null = no se pudo leer el nivel del token (no pasa con Supabase): no se frena.
 */
export type MfaNeed = 'ok' | 'verificar' | 'activar';

export function mfaNeed(input: { aal: 'aal1' | 'aal2' | null; verifiedFactors: number; owner: boolean; askToActivate: boolean }): MfaNeed {
  if (input.aal !== 'aal1') return 'ok';
  if (input.verifiedFactors > 0) return 'verificar';
  return input.owner && input.askToActivate ? 'activar' : 'ok';
}

/**
 * Nivel de la sesión que trae el token: aal2 = entró con contraseña y código de la app. null = no se puede leer (nunca
 * pasa con Supabase; así se tratan las sesiones simuladas de las pruebas).
 */
export function tokenAal(token: string | undefined): 'aal1' | 'aal2' | null {
  try {
    const part = (token || '').split('.')[1];
    if (!part) return null;
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) as { aal?: unknown };
    return claims.aal === 'aal2' ? 'aal2' : claims.aal === 'aal1' ? 'aal1' : null;
  } catch { return null; }
}

/** Los factores de app de verificación (TOTP) ya activados de la cuenta. */
export function verifiedTotp<T extends { status?: string; factor_type?: string }>(factors: T[] | undefined): T[] {
  return (factors ?? []).filter((f) => f.status === 'verified' && (f.factor_type ?? 'totp') === 'totp');
}

/** Errores de Supabase Auth del segundo paso, en palabras de la noche. */
export function mfaErrorText(code: string, fallback: string): string {
  if (code === 'mfa_verification_failed') return 'El código no coincide. Escribí el que se ve ahora en la app (cambia cada 30 segundos).';
  if (code === 'mfa_challenge_expired') return 'Pasó demasiado tiempo. Escribí el código nuevo que muestra la app.';
  if (code.startsWith('mfa_') && code.includes('not_enabled')) return 'La verificación en dos pasos no está habilitada en el sistema. Avisá a quien maneja la web.';
  return fallback;
}
