/**
 * Interruptores de etapas del plan maestro (docs/historico/12-plan-maestro.md).
 * Se prenden en la PR que completa cada etapa, nunca a mano en producción.
 */
export const FEATURES = {
  /** Etapa 3: cobro online con Mercado Pago. */
  onlinePayments: Boolean(import.meta.env.PUBLIC_MP_PUBLIC_KEY),
  /** Etapa 4: mails propios con dominio verificado (malacostumbrefest.com.ar en Resend, envío de entradas andando). */
  ownEmail: true,
  /** Etapa 5: términos, privacidad y arrepentimiento validados por abogado. */
  legalReviewed: false,
} as const;

export const PLAN_URL = 'https://github.com/0ariell/MalaCostumbreFestWeb/blob/main/docs/historico/12-plan-maestro.md';
