// F9.1 · 2FA de dueños en las funciones del servidor. Llaman a la base con la clave de servicio, así que el control de
// "segundo paso" lo hacen acá: con el token del usuario (ya verificado por Supabase Auth en /auth/v1/user) y la regla
// de la base (public.owner_mfa_ok_for: aal2, o cuenta sin 2FA mientras "estricto" esté apagado).

/** El nivel de la sesión (aal1 / aal2) que trae el token. Solo se lee después de que Supabase Auth lo aceptó. */
export function aalOf(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1] ?? '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const claims = JSON.parse(atob(b64)) as { aal?: unknown };
    return typeof claims.aal === 'string' ? claims.aal : null;
  } catch { return null; }
}

/** ¿Puede usar poderes de dueño con esta sesión? Ante cualquier error responde que no. */
export async function ownerMfaOk(url: string, serviceKey: string, userId: string, jwt: string): Promise<boolean> {
  const res = await fetch(`${url}/rest/v1/rpc/owner_mfa_ok_for`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_user: userId, p_aal: aalOf(jwt) }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!res?.ok) return false;
  return (await res.json().catch(() => false)) === true;
}

export const MFA_REQUIRED = 'Para esto tenés que entrar con el código de tu app de verificación. Cerrá sesión y volvé a entrar.';
