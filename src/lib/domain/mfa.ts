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
