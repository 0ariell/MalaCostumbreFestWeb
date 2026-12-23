/**
 * Mercado Pago: lógica pura (sin APIs de Deno) para poder probarla con vitest.
 * La usan las funciones crear-pago y mp-webhook.
 */

export interface OrderForPreference {
  id: string;
  total: number;
  reservedUntil: string;
  buyerEmail: string;
  buyerName: string;
  /** `extra`: adicional (bus, vaso…), no cuenta como entrada. */
  lines: { title: string; quantity: number; extra?: boolean }[];
}

/**
 * Preferencia de Checkout Pro. Un solo ítem por el TOTAL de la orden (que ya
 * incluye cargos y cupón), así lo que cobra MP es exactamente lo que dice la base.
 */
export function buildPreference(o: OrderForPreference, siteUrl: string, webhookUrl: string) {
  const units = o.lines.reduce((a, l) => a + (l.extra ? 0 : l.quantity), 0), extras = o.lines.some((l) => l.extra);
  const what = [units ? `${units} ${units === 1 ? 'entrada' : 'entradas'}` : '', extras ? 'adicionales' : ''].filter(Boolean).join(' y ');
  const back = (estado: string) => `${siteUrl}/checkout?orden=${o.id}&estado=${estado}`;
  return {
    items: [{
      id: o.id,
      title: `Mala Costumbre · ${what}`,
      description: o.lines.map((l) => `${l.quantity} × ${l.title}`).join(', ').slice(0, 250),
      quantity: 1,
      unit_price: o.total,
      currency_id: 'ARS',
    }],
    payer: { email: o.buyerEmail, name: o.buyerName },
    external_reference: o.id,
    metadata: { order_id: o.id },
    back_urls: { success: back('aprobado'), failure: back('rechazado'), pending: back('pendiente') },
    auto_return: 'approved',
    notification_url: `${webhookUrl}?source_news=webhooks`,
    // Solo aprobado o rechazado: nada de pagos "pendientes" que retienen cupo días.
    binary_mode: true,
    statement_descriptor: 'MALACOSTUMBRE',
    expires: true,
    expiration_date_from: new Date(Date.now() - 60_000).toISOString(),
    expiration_date_to: o.reservedUntil,
    // Sin efectivo en Rapipago/Pago Fácil ni cajero: se acreditan tarde y la reserva vence.
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
  };
}

/** "ts=1704908010,v1=618c85…" → { ts, v1 } */
export function parseSignature(header: string | null): { ts: string; v1: string } | null {
  if (!header) return null;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=', 2) as [string, string]));
  return parts.ts && parts.v1 ? { ts: parts.ts, v1: parts.v1 } : null;
}

/** Plantilla oficial: id:[data.id];request-id:[x-request-id];ts:[ts]; (se omite lo que no venga). */
export function signatureManifest(dataId: string | null, requestId: string | null, ts: string): string {
  let m = '';
  if (dataId) m += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) m += `request-id:${requestId};`;
  return m + `ts:${ts};`;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Verifica que el aviso venga de Mercado Pago (firma HMAC con la clave secreta del webhook). */
export type SignatureInput = {
  xSignature: string | null; xRequestId: string | null; dataId: string | null; secret: string; now?: number; toleranceMs?: number;
};

/** Diagnóstico sin registrar claves, hashes, cabeceras ni datos del comprador. */
export async function signatureFailure(input: SignatureInput): Promise<string | null> {
  const sig = parseSignature(input.xSignature);
  if (!sig) return input.xSignature ? 'firma_malformada' : 'sin_firma';
  if (!input.secret) return 'sin_configuracion';
  const ts = Number(sig.ts);
  const tsMs = ts < 1e12 ? ts * 1000 : ts;   // MP manda milisegundos; por las dudas se aceptan segundos
  if (!/^\d+$/.test(sig.ts) || !Number.isFinite(tsMs)) return 'timestamp_invalido';
  if (Math.abs((input.now ?? Date.now()) - tsMs) > (input.toleranceMs ?? 15 * 60_000)) return 'firma_fuera_de_plazo';
  const expected = await hmacHex(input.secret, signatureManifest(input.dataId, input.xRequestId, sig.ts));
  return safeEqual(expected, sig.v1.toLowerCase()) ? null : 'firma_no_coincide';
}

export async function verifySignature(input: SignatureInput): Promise<boolean> {
  return await signatureFailure(input) === null;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Clave para no procesar dos veces el mismo aviso (F3.2): el id de la notificación que manda MP en el cuerpo (se repite
 * igual en cada reintento) junto con la acción y el pago, para que un cambio de estado distinto nunca cuente como
 * repetido; o, si no viene (avisos viejos por query), el x-request-id. Sin ninguno: null (no se deduplica; igual es
 * seguro porque confirmar un pago es idempotente). Solo se usa con la firma verificada (la firma no cubre el cuerpo).
 */
export function webhookEventKey(body: { id?: unknown; action?: unknown } | null | undefined, requestId: string | null, dataId: string | null = null): string | null {
  const ok = (v: unknown): v is string | number => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^[\w.-]{1,100}$/.test(v));
  const id = body?.id;
  if (ok(id)) return `n:${id}:${ok(body?.action) ? body.action : ''}:${ok(dataId) ? dataId : ''}`;
  return requestId && /^[\w-]{1,100}$/.test(requestId) ? `r:${requestId}` : null;
}

export interface CheckoutItem { ticketTypeId: string; quantity: number; choices?: { rule: string; ticketTypeId: string; quantity: number }[] }
/** Pedido de la web -> pedido a la base. Lo elegido con cada entrada (decisión 023) lo revisa la base: regla, cantidad y precio. */
export const orderItems = (items: CheckoutItem[]) => items.slice(0, 20).map((i) => ({
  ticket_type_id: i.ticketTypeId, quantity: i.quantity,
  ...(Array.isArray(i.choices) ? { choices: i.choices.slice(0, 100).map((c) => ({ rule: String(c?.rule ?? ''), ticket_type_id: String(c?.ticketTypeId ?? ''), quantity: Number(c?.quantity) })) } : {}),
}));
