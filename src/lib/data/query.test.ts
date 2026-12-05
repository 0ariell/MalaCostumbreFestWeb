import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/auth', () => ({ authStore: { snapshot: () => ({ id: 'u1' }), subscribe: () => () => undefined } }));
vi.mock('@/lib/realtime/changes', () => ({ useLiveRefresh: () => undefined }));
const { clearQueries, fetchQuery, getQuery, invalidate, setDisk, subscribeQuery } = await import('./query');

const memory = () => {
  const m = new Map<string, unknown>();
  return { m, get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => { m.set(k, v); }, clear: async () => { m.clear(); } };
};
const deferred = <T,>() => { let resolve!: (v: T) => void; const p = new Promise<T>((r) => { resolve = r; }); return { p, resolve }; };

beforeEach(() => { clearQueries(); setDisk(null); });

describe('consultas por pantalla (F5.2)', () => {
  it('misma clave en vuelo: un solo pedido', async () => {
    const d = deferred<{ ok: true; value: number }>();
    const fn = vi.fn(() => d.p);
    const a = fetchQuery('k', fn); const b = fetchQuery('k', fn);
    expect(getQuery('k').loading).toBe(true);
    d.resolve({ ok: true, value: 7 });
    await Promise.all([a, b]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(getQuery<number>('k')).toMatchObject({ data: 7, loading: false, error: '', fromDisk: false });
  });

  it('si falla, conserva lo último y muestra el error con su código', async () => {
    await fetchQuery('k', async () => ({ ok: true, value: [1] }));
    await fetchQuery('k', async () => ({ ok: false, error: 'Sin señal.', code: 'OFFLINE' }));
    expect(getQuery('k')).toMatchObject({ data: [1], error: 'Sin señal.', code: 'OFFLINE', loading: false });
  });

  it('una excepción del pedido no queda cargando para siempre', async () => {
    await fetchQuery('k', async () => { throw new Error('x'); });
    expect(getQuery('k')).toMatchObject({ loading: false, error: 'No se pudo cargar. Probá de nuevo.' });
  });

  it('invalidate vuelve a pedir lo que alguien mira; lo demás queda para cuando vuelva', async () => {
    let n = 0;
    const fn = vi.fn(async () => ({ ok: true as const, value: ++n }));
    await fetchQuery('ventas:1', fn); await fetchQuery('ventas:2', fn);
    const off = subscribeQuery('ventas:1', () => undefined);
    await invalidate('ventas:');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(getQuery('ventas:1').data).toBe(3);
    expect(getQuery('ventas:2').at).toBe(0);
    off();
  });

  it('con force durante un pedido, vuelve a pedir apenas termina', async () => {
    const d = deferred<{ ok: true; value: string }>();
    const fn = vi.fn().mockReturnValueOnce(d.p).mockResolvedValueOnce({ ok: true, value: 'nuevo' });
    const first = fetchQuery('k', fn);
    void fetchQuery('k', fn, { force: true });
    d.resolve({ ok: true, value: 'viejo' });
    await first;
    await vi.waitFor(() => expect(getQuery('k').data).toBe('nuevo'));
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('nadie la mira: cancela el pedido sin marcar error', async () => {
    let seen: AbortSignal | undefined;
    const p = fetchQuery('k', (signal) => { seen = signal; return new Promise((r) => signal.addEventListener('abort', () => r({ ok: false, error: 'Cancelado.', code: 'ABORT' }))); });
    const off = subscribeQuery('k', () => undefined);
    off();
    await p;
    expect(seen?.aborted).toBe(true);
    expect(getQuery('k')).toMatchObject({ loading: false, error: '' });
  });

  it('después de cancelar, el próximo que mira pide de nuevo (no se suma al cancelado)', async () => {
    const fn = vi.fn((signal: AbortSignal) => new Promise<{ ok: true; value: number }>((r) => {
      signal.addEventListener('abort', () => r({ ok: true, value: 0 }));
      setTimeout(() => r({ ok: true, value: 1 }), 5);
    }));
    void fetchQuery('k', fn);
    subscribeQuery('k', () => undefined)();   // monta y desmonta (StrictMode)
    const off = subscribeQuery('k', () => undefined);
    await fetchQuery('k', fn);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(getQuery('k')).toMatchObject({ data: 1, loading: false });
    off();
  });

  it('al cambiar de cuenta, una respuesta en vuelo de la anterior se descarta', async () => {
    const vieja = deferred<{ ok: true; value: string }>();
    const nueva = deferred<{ ok: true; value: string }>();
    const fn = vi.fn().mockReturnValueOnce(vieja.p).mockReturnValueOnce(nueva.p); // no respetan la señal
    const off = subscribeQuery('k', () => undefined);   // pantalla abierta: la entrada sigue viva
    void fetchQuery('k', fn);
    clearQueries();                                     // suelta el pedido viejo y vuelve a pedir
    vieja.resolve({ ok: true, value: 'de la cuenta vieja' });
    await vieja.p; await Promise.resolve();
    expect(getQuery('k').data).toBeUndefined();
    nueva.resolve({ ok: true, value: 'de la cuenta nueva' });
    await vi.waitFor(() => expect(getQuery('k').data).toBe('de la cuenta nueva'));
    expect(fn).toHaveBeenCalledTimes(2);
    off();
  });

  it('al borrar todo, la pantalla abierta queda vacía y vuelve a pedir', async () => {
    await fetchQuery('k', async () => ({ ok: true, value: 'viejo' }));
    let n = 0;
    const off = subscribeQuery('k', () => { n++; });
    await fetchQuery('k', async () => ({ ok: true, value: 'nuevo' }));
    clearQueries();
    expect(n).toBeGreaterThan(0);
    await vi.waitFor(() => expect(getQuery('k').data).toBe('nuevo'));
    off();
  });

  it('guarda en el dispositivo por cuenta y fecha; al salir se borra', async () => {
    const disk = memory();
    setDisk(disk);
    await fetchQuery('k', async () => ({ ok: true, value: { a: 1 } }), { persist: true });
    await vi.waitFor(() => expect(disk.m.size).toBe(1));
    expect([...disk.m.keys()][0]).toMatch(/^u1@.+\|k$/);
    clearQueries();
    await vi.waitFor(() => expect(disk.m.size).toBe(0));
  });
});
