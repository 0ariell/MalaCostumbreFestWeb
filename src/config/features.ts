/**
 * Interruptores de etapas del plan maestro (docs/12-plan-maestro.md).
 * Se prenden en la PR que completa cada etapa, nunca a mano en producción.
 */
export const FEATURES = {
  /** Etapa 2: el owner guarda cambios del catálogo desde el panel (requiere la migración de supabase/pendientes). */
  ownerWrites: false,
  /** Etapa 3: cobro online con Mercado Pago. */
  onlinePayments: Boolean(import.meta.env.PUBLIC_MP_PUBLIC_KEY),
  /** Etapa 4: mails propios con dominio verificado. */
  ownEmail: false,
  /** Etapa 5: términos, privacidad y arrepentimiento validados por abogado. */
  legalReviewed: false,
} as const;

export const PLAN_URL = 'https://github.com/0ariell/MalaCostumbreFestWeb/blob/main/docs/12-plan-maestro.md';
