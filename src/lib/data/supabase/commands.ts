import type { Api } from '@/lib/data/api';

/**
 * Implementación real (semana 1–2 del roadmap). Cada método llama a:
 *   - supabase.auth.*                          → login, registro, magic link
 *   - supabase.rpc('<nombre>')                 → lógica transaccional en Postgres (ver 0001_init.sql)
 *   - supabase.functions.invoke('<nombre>')    → lo que necesita secretos (MP, mails, QR)
 * Hasta entonces, si alguien configura PUBLIC_DATA_SOURCE=supabase, falla de forma explícita.
 */
const pending = (name: string) => () => {
  throw new Error(`[supabase] ${name}: pendiente de implementar (docs/roadmap.md, semana 1–2)`);
};

export const supabaseApi = new Proxy({} as Api, {
  get: (_t, prop: string) => pending(prop),
});
