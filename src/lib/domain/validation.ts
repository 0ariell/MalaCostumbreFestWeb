/**
 * Validaciones de formularios (docs/historico/11-investigacion-ux.md §3).
 * Devuelven un mensaje que dice cómo arreglarlo, o '' si está bien.
 */

export const MIN_PASSWORD = 12;

export function emailIssue(v: string): string {
  const s = v.trim();
  if (!s) return 'Escribí tu mail.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return 'Revisá el mail: tiene que ser como nombre@gmail.com.';
  return '';
}

/** "40.123.456" o "40 123 456" → "40123456". */
export const normalizeDni = (v: string) => v.replace(/[.\s-]/g, '');

export function dniIssue(v: string): string {
  const s = normalizeDni(v);
  if (!s) return 'Escribí tu DNI.';
  if (!/^\d{7,8}$/.test(s)) return 'El DNI tiene 7 u 8 números, sin puntos.';
  return '';
}

export function nameIssue(v: string): string {
  const s = v.trim();
  if (!s) return 'Escribí tu nombre y apellido.';
  if (s.split(/\s+/).length < 2) return 'Poné nombre y apellido, como figura en tu DNI.';
  return '';
}

/** Mientras se escribe: "2003199" → "20/03/199". Solo números; las barras se ponen solas. */
export function maskDate(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/');
}

/** "20/03/1999" → "1999-03-20" si es una fecha real; si no, null. */
export function parseBirthDate(v: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const date = new Date(Date.UTC(+yyyy!, +mm! - 1, +dd!));
  if (date.getUTCFullYear() !== +yyyy! || date.getUTCMonth() !== +mm! - 1 || date.getUTCDate() !== +dd!) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** Edad ese día en hora argentina (una fiesta de las 22 h ya es el día siguiente en UTC). */
export function ageOn(isoBirth: string, at: Date): number {
  const on = new Date(at.getTime() - 3 * 3600e3);
  const [y, m, d] = isoBirth.split('-').map(Number) as [number, number, number];
  let age = on.getUTCFullYear() - y;
  if (on.getUTCMonth() + 1 < m || (on.getUTCMonth() + 1 === m && on.getUTCDate() < d)) age--;
  return age;
}

export function birthDateIssue(v: string, eventDate: Date): string {
  if (!v.trim()) return 'Escribí tu fecha de nacimiento.';
  const iso = parseBirthDate(v);
  if (!iso) return 'Usá el formato día/mes/año, por ejemplo 20/03/1999.';
  const age = ageOn(iso, eventDate);
  if (age > 100 || age < 0) return 'Revisá el año.';
  if (age < 18) return 'La fiesta es para mayores de 18 el día del evento.';
  return '';
}

/** NIST SP 800-63B: lo que importa es el largo, no mezclar símbolos. */
export function passwordIssue(v: string): string {
  if (!v) return 'Elegí una contraseña.';
  if (v.length < MIN_PASSWORD) return `Le faltan ${MIN_PASSWORD - v.length} caracteres (mínimo ${MIN_PASSWORD}). Una frase corta es fácil de recordar.`;
  return '';
}
