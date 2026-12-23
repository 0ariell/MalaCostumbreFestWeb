/**
 * Carrito y atribución de pública. Viven en el navegador del comprador.
 * La atribución dura 7 días y gana el último link usado (plan 14 · §4.1).
 */
import { activeEventId } from '@/config/supabase';
import { FECHA_PATH } from '@/lib/domain/boot';
import type { Picks } from '@/lib/domain/choices';

// Un carrito por fecha: cambiar de noche no mezcla entradas de una fiesta con otra. Siempre con el id de la fecha
// (la principal cambia con el tiempo: un carrito sin id podía terminar leyéndose en otra fecha).
const PER_EVENT = activeEventId ? `:${activeEventId}` : '';
const CART_KEY = `mc-cart${PER_EVENT}`;
const REF_KEY = `mc-ref${PER_EVENT}`;
const REF_DAYS = 7;

export type Cart = Record<string, number>;

function read<T>(storage: 'local' | 'session', key: string): T | null {
  try {
    const raw = (storage === 'local' ? localStorage : sessionStorage).getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch { return null; }
}
function write(storage: 'local' | 'session', key: string, value: unknown) {
  try { (storage === 'local' ? localStorage : sessionStorage).setItem(key, JSON.stringify(value)); } catch { /* sin storage */ }
}

// El carrito es uno solo para toda la página (la historia de arriba y la lista de entradas de abajo):
// se guarda en la sesión y avisa a quien lo esté mirando.
const EMPTY: Cart = {};
let snapshot: Cart | null = null;
const listeners = new Set<() => void>();

// Además de la pestaña, el carrito se guarda un día para todo el navegador: quien confirma su mail desde el link (otra pestaña)
// o vuelve de Mercado Pago en otra ventana no lo pierde.
const SHARED_CART_KEY = `mc-cart-shared${PER_EVENT}`;
const SHARED_CART_MS = 864e5;
function readShared(): Cart | null {
  const v = read<{ cart: Cart; at: number }>('local', SHARED_CART_KEY);
  return v && v.cart && Date.now() - Number(v.at) < SHARED_CART_MS ? v.cart : null;
}
export const getCart = (): Cart => (snapshot ??= read<Cart>('session', CART_KEY) ?? readShared() ?? {});
export const setCart = (c: Cart) => {
  snapshot = c; write('session', CART_KEY, c);
  if (Object.keys(c).length) write('local', SHARED_CART_KEY, { cart: c, at: Date.now() });
  else try { localStorage.removeItem(SHARED_CART_KEY); } catch { /* sin storage */ }
  listeners.forEach((fn) => fn());
};
export const clearCart = () => { forgetPendingOrder(); setCart({}); setPicks({}); };

/** Lo elegido con cada entrada ("Elegí tu…", decisión 023). Se limpia junto con el carrito. */
const PICKS_KEY = `mc-elegidos${PER_EVENT}`;
export const getPicks = (): Picks => { const v = read<Picks>('session', PICKS_KEY); return v && typeof v === 'object' ? v : {}; };
export const setPicks = (p: Picks) => write('session', PICKS_KEY, p);

/**
 * Al ir a pagar a Mercado Pago el carrito se queda guardado (por si vuelve con "atrás"). Si paga y nunca vuelve al sitio,
 * después el carrito seguiría lleno: se anota qué compra se mandó a pagar para poder vaciarlo cuando ya esté pagada.
 */
const PENDING_KEY = `mc-pending-order${PER_EVENT}`;
export const rememberPendingOrder = (orderId: string) => write('session', PENDING_KEY, orderId);
export const pendingOrderId = (): string | null => { const v = read<string>('session', PENDING_KEY); return typeof v === 'string' && validId(v) ? v : null; };
export function forgetPendingOrder() { try { sessionStorage.removeItem(PENDING_KEY); } catch { /* sin storage */ } }
export function subscribeCart(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
/** Para useSyncExternalStore en el servidor / antes de hidratar. */
export const emptyCart = (): Cart => EMPTY;

function setRef(slug: string) {
  write('local', REF_KEY, { slug: slug.toLowerCase(), at: Date.now() });
}
export function getRef(): string | null {
  const r = read<{ slug: string; at: number }>('local', REF_KEY);
  if (!r || !validRef(r.slug) || !Number.isFinite(r.at)) return null;
  if (Date.now() - r.at > REF_DAYS * 864e5) return null;
  return r.slug;
}
/** La pública dejó de poder vender: se olvida su link para que el cliente pueda comprar sin código. */
export function clearRef() { try { localStorage.removeItem(REF_KEY); } catch { /* sin storage */ } }
/** Lee ?r=slug de la URL (los links /r/slug redirigen acá). */
export function captureRefFromUrl() {
  const url = new URL(location.href);
  const p = url.searchParams.get('r')?.replace(/\/+$/, '');
  if (p && validRef(p)) {
    setRef(p);
    url.searchParams.delete('r');
    // La portada, también en un link de fecha (/fecha/27-11, F6.1): baja directo a las entradas.
    const portada = url.pathname === '/' || FECHA_PATH.test(url.pathname);
    if (portada) url.hash = 'entradas';
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (portada) requestAnimationFrame(() => document.getElementById('entradas')?.scrollIntoView());
  }
}

const validRef = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9-]{2,30}$/i.test(s);
const validId = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9_-]{1,80}$/i.test(s) && !['__proto__', 'constructor', 'prototype'].includes(s);

/** Compartimos selección, nunca precios, reservas ni datos del comprador. */
export function encodeSharedCart(cart: Cart): string {
  const entries = Object.entries(cart).filter(([, q]) => q !== 0);
  const value = JSON.stringify(entries);
  decodeSharedCart(value);
  return value;
}

export function decodeSharedCart(value: string): Cart {
  if (value.length > 2400) throw new Error('El link de compra es inválido.');
  const entries: unknown = JSON.parse(value);
  if (!Array.isArray(entries) || !entries.length || entries.length > 20) throw new Error('El link de compra es inválido.');
  const cart: Cart = {};
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2 || !validId(entry[0]) || !Number.isInteger(entry[1]) || entry[1] < 1 || entry[1] > 100 || Object.hasOwn(cart, entry[0])) throw new Error('El link de compra es inválido.');
    cart[entry[0]] = entry[1];
  }
  return cart;
}

export function buildCheckoutLink(origin: string, ref: string, cart: Cart): string {
  if (!validRef(ref)) throw new Error('Falta el código de la pública.');
  const url = new URL('/checkout', origin);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('El sitio es inválido.');
  url.searchParams.set('r', ref.toLowerCase());
  url.searchParams.set('carrito', encodeSharedCart(cart));
  return url.toString();
}

/** Antes de pedir login: reemplaza el carrito y conserva la atribución al volver. */
export function importCheckoutLink(): { shared: boolean; error?: string } {
  const url = new URL(location.href);
  const encoded = url.searchParams.get('carrito');
  if (encoded === null) { captureRefFromUrl(); return { shared: false }; }
  try {
    const cart = decodeSharedCart(encoded);
    const ref = url.searchParams.get('r');
    if (ref !== null && !validRef(ref)) throw new Error('Código inválido.');
    setCart(cart);
    if (ref) setRef(ref);
    url.searchParams.delete('carrito');
    url.searchParams.delete('r');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    return { shared: true };
  } catch { return { shared: true, error: 'Este link de compra no es válido. Pedile a tu pública uno nuevo o elegí tus entradas.' }; }
}
