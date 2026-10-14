/**
 * Carrito y atribución de pública. Viven en el navegador del comprador.
 * La atribución dura 7 días y gana el último link usado (plan 14 · §4.1).
 */
const CART_KEY = 'mc-cart';
const REF_KEY = 'mc-ref';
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

export const getCart = (): Cart => (snapshot ??= read<Cart>('session', CART_KEY) ?? {});
export const setCart = (c: Cart) => { snapshot = c; write('session', CART_KEY, c); listeners.forEach((fn) => fn()); };
export const clearCart = () => setCart({});
export function subscribeCart(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
/** Para useSyncExternalStore en el servidor / antes de hidratar. */
export const emptyCart = (): Cart => EMPTY;

export function setRef(slug: string) {
  write('local', REF_KEY, { slug: slug.toLowerCase(), at: Date.now() });
}
export function getRef(): string | null {
  const r = read<{ slug: string; at: number }>('local', REF_KEY);
  if (!r) return null;
  if (Date.now() - r.at > REF_DAYS * 864e5) return null;
  return r.slug;
}
/** Lee ?r=slug de la URL (los links /r/slug redirigen acá). */
export function captureRefFromUrl() {
  const p = new URLSearchParams(location.search).get('r');
  if (p && /^[a-z0-9-]{2,30}$/i.test(p)) {
    setRef(p);
    // Link de pública: el cliente llega directo a las entradas (plan 14 · §4.1).
    history.replaceState(null, '', location.pathname + '#entradas');
    requestAnimationFrame(() => document.getElementById('entradas')?.scrollIntoView());
  }
}
