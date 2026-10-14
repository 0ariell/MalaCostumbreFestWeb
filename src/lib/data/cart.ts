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

export const getCart = (): Cart => read<Cart>('session', CART_KEY) ?? {};
export const setCart = (c: Cart) => write('session', CART_KEY, c);
export const clearCart = () => setCart({});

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
