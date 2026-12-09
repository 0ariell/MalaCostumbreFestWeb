import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCheckoutLink, decodeSharedCart, encodeSharedCart } from './cart';

describe('links de compra', () => {
  it('transporta varias entradas con la atribución y sin precios ni datos personales', () => {
    const url = new URL(buildCheckoutLink('https://malacostumbrefest.com.ar', 'Juana', { general: 3, mesa: 1, vacio: 0 }));
    expect(url.pathname).toBe('/checkout');
    expect(url.searchParams.get('r')).toBe('juana');
    expect(decodeSharedCart(url.searchParams.get('carrito')!)).toEqual({ general: 3, mesa: 1 });
    expect([...url.searchParams.keys()]).toEqual(['r', 'carrito']);
  });
  it.each(['null', '{}', '[]', '[["x",0]]', '[["x",-1]]', '[["x",1.5]]', '[["x",101]]', '[["x","2"]]', '[["__proto__",1]]', '[["x",1],["x",2]]', '[["x",1,10000]]'])('rechaza un carrito inválido: %s', (value) => {
    expect(() => decodeSharedCart(value)).toThrow();
  });
  it('rechaza links sin código y selecciones vacías', () => {
    expect(() => buildCheckoutLink('https://example.com', '', { general: 1 })).toThrow();
    expect(() => encodeSharedCart({ general: 0 })).toThrow();
  });
});

describe('importación y vuelta desde login', () => {
  beforeEach(() => {
    vi.resetModules();
    const storage = () => { const entries = new Map<string, string>(); return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, val: string) => entries.set(key, val) }; };
    vi.stubGlobal('localStorage', storage());
    vi.stubGlobal('sessionStorage', storage());
    vi.stubGlobal('history', { replaceState: vi.fn() });
  });
  it('reemplaza una selección vieja, guarda el código y sobrevive una recarga', async () => {
    vi.stubGlobal('location', { href: buildCheckoutLink('https://example.com', 'juana', { mesa: 1 }) });
    const cart = await import('./cart');
    cart.setCart({ vieja: 2 });
    expect(cart.importCheckoutLink()).toEqual({ shared: true });
    expect(cart.getCart()).toEqual({ mesa: 1 });
    expect(cart.getRef()).toBe('juana');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/checkout');
    vi.resetModules();
    const reloaded = await import('./cart');
    expect(reloaded.getCart()).toEqual({ mesa: 1 });
    expect(reloaded.getRef()).toBe('juana');
  });
  it('un link roto no pisa el carrito ni la atribución', async () => {
    vi.stubGlobal('location', { href: 'https://example.com/checkout?r=juana&carrito=invalid' });
    const cart = await import('./cart');
    cart.setCart({ vieja: 2 });
    expect(cart.importCheckoutLink().error).toBeTruthy();
    expect(cart.getCart()).toEqual({ vieja: 2 });
    expect(cart.getRef()).toBeNull();
  });
  it('recorta barras finales del slug sin perder el retorno del pago', async () => {
    vi.stubGlobal('location', { href: 'https://example.com/checkout?r=juani///&orden=order-id' });
    const cart = await import('./cart');
    cart.captureRefFromUrl();
    expect(cart.getRef()).toBe('juani');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/checkout?orden=order-id');
  });
  it('capturar una pública conserva los parámetros de retorno del pago', async () => {
    vi.stubGlobal('location', { href: 'https://example.com/checkout?orden=order-id&r=juana&estado=aprobado' });
    const cart = await import('./cart');
    cart.captureRefFromUrl();
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/checkout?orden=order-id&estado=aprobado');
    expect(cart.getRef()).toBe('juana');
  });
});

describe('carrito entre pestañas', () => {
  const store = () => { const entries = new Map<string, string>(); return { entries, getItem: (k: string) => entries.get(k) ?? null, setItem: (k: string, v: string) => { entries.set(k, v); }, removeItem: (k: string) => { entries.delete(k); } }; };
  beforeEach(() => { vi.resetModules(); vi.useRealTimers(); });
  it('una pestaña nueva (link del mail de confirmación) recupera el carrito de la anterior', async () => {
    const shared = store();
    vi.stubGlobal('localStorage', shared);
    vi.stubGlobal('sessionStorage', store());
    const first = await import('./cart');
    first.setCart({ entrada: 2 });
    vi.resetModules();
    vi.stubGlobal('sessionStorage', store());          // pestaña nueva: sin la sesión de la anterior
    const second = await import('./cart');
    expect(second.getCart()).toEqual({ entrada: 2 });
  });
  it('pasado un día ya no se recupera, y vaciarlo lo borra de todas las pestañas', async () => {
    const shared = store();
    vi.stubGlobal('localStorage', shared);
    vi.stubGlobal('sessionStorage', store());
    const first = await import('./cart');
    first.setCart({ entrada: 1 });
    shared.entries.set('mc-cart-shared:e0000000-0000-4000-8000-000000000001', JSON.stringify({ cart: { entrada: 1 }, at: Date.now() - 25 * 3600e3 }));
    vi.resetModules(); vi.stubGlobal('sessionStorage', store());
    expect((await import('./cart')).getCart()).toEqual({});
    vi.resetModules(); vi.stubGlobal('sessionStorage', store());
    const again = await import('./cart');
    again.setCart({ entrada: 3 }); again.clearCart();
    expect(shared.entries.has('mc-cart-shared:e0000000-0000-4000-8000-000000000001')).toBe(false);
  });
});
