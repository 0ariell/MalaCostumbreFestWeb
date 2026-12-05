import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const token = { value: 'jwt' as string | null };
vi.mock('@/lib/data/auth', () => ({ auth: { accessToken: async () => token.value } }));
const { rpc, request, select, SESSION_EXPIRED } = await import('./client');

const res = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? '' : JSON.stringify(body), { status, headers });

beforeEach(() => { token.value = 'jwt'; vi.useRealTimers(); });
afterEach(() => vi.unstubAllGlobals());

describe('cliente de datos (F5.1)', () => {
  it('rpc: manda la sesión y devuelve el resultado', async () => {
    const f = vi.fn(async () => res(200, { a: 1 }));
    vi.stubGlobal('fetch', f);
    expect(await rpc('algo', { p: 1 })).toEqual({ ok: true, value: { a: 1 } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/rest\/v1\/rpc\/algo$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt');
    expect(init.body).toBe('{"p":1}');
  });

  it('respuesta vacía (204) da null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    expect(await rpc('algo')).toEqual({ ok: true, value: null });
  });

  it('sin sesión no llama y avisa con su código', async () => {
    token.value = null;
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await rpc('algo')).toEqual({ ok: false, error: SESSION_EXPIRED, code: 'PGRST301' });
    expect(f).not.toHaveBeenCalled();
  });

  it('anónimo usa la clave pública', async () => {
    token.value = null;
    const f = vi.fn(async () => res(200, true));
    vi.stubGlobal('fetch', f);
    expect((await rpc('publica', {}, { anon: true })).ok).toBe(true);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect((init.headers as Record<string, string>).apikey).toMatch(/^sb_publishable_/);
  });

  it('error de la base: su mensaje y su código', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(400, { code: 'MC401', message: 'Tiene que quedar al menos un dueño.' })));
    expect(await rpc('algo')).toEqual({ ok: false, error: 'Tiene que quedar al menos un dueño.', code: 'MC401' });
  });

  it('403 sin texto usa el mensaje de permiso; sin texto ni 403, el genérico', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(403, { code: '42501' })));
    expect(await rpc('algo', {}, { forbiddenMessage: 'Sin permiso.' })).toEqual({ ok: false, error: 'Sin permiso.', code: '42501' });
    vi.stubGlobal('fetch', vi.fn(async () => res(500, 'x')));
    expect(await rpc('algo', {}, { failMessage: 'No se pudo cargar.' })).toEqual({ ok: false, error: 'No se pudo cargar.', code: 'SERVER' });
    vi.stubGlobal('fetch', vi.fn(async () => res(403, '')));
    expect(await rpc('algo')).toMatchObject({ ok: false, code: '42501' });
    vi.stubGlobal('fetch', vi.fn(async () => res(400, {})));
    expect(await rpc('algo')).toEqual({ ok: false, error: 'No se pudo completar. Probá de nuevo.' });
  });

  it('401 o PGRST303: sesión vencida', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(401, { message: 'JWT expired' })));
    expect(await rpc('algo')).toEqual({ ok: false, error: SESSION_EXPIRED, code: 'PGRST301' });
    vi.stubGlobal('fetch', vi.fn(async () => res(401, { code: 'PGRST303', message: 'JWT expired' })));
    expect(await rpc('algo')).toEqual({ ok: false, error: SESSION_EXPIRED, code: 'PGRST301' });
  });

  it('sin conexión: mensaje propio; reintenta solo si se pide', async () => {
    const f = vi.fn(async () => { throw new TypeError('net'); });
    vi.stubGlobal('fetch', f);
    expect(await rpc('algo', {}, { offlineMessage: 'Sin señal.' })).toEqual({ ok: false, error: 'Sin señal.', code: 'OFFLINE' });
    expect(f).toHaveBeenCalledTimes(1);
    const g = vi.fn().mockRejectedValueOnce(new TypeError('net')).mockResolvedValueOnce(res(200, 5));
    vi.stubGlobal('fetch', g);
    expect(await rpc('algo', {}, { retry: 2 })).toEqual({ ok: true, value: 5 });
    expect(g).toHaveBeenCalledTimes(2);
  });

  it('no reintenta un error de la base (4xx)', async () => {
    const f = vi.fn(async () => res(400, { message: 'no' }));
    vi.stubGlobal('fetch', f);
    await rpc('algo', {}, { retry: 3 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('tiempo agotado: su propio mensaje, código OFFLINE', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => new Promise((_, rej) => {
      init.signal!.addEventListener('abort', () => rej(new DOMException('timeout', 'TimeoutError')));
    })));
    expect(await rpc('algo', {}, { timeoutMs: 30, timeoutMessage: 'Tardó demasiado.', offlineMessage: 'Sin señal.' }))
      .toEqual({ ok: false, error: 'Tardó demasiado.', code: 'OFFLINE' });
  });

  it('cancelada por la pantalla: no es falta de conexión', async () => {
    const ctrl = new AbortController();
    // Como el fetch real: si ya está cancelada, falla en el acto; si no, al cancelar.
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => new Promise((_, rej) => {
      if (init.signal!.aborted) rej(new DOMException('aborted', 'AbortError'));
      init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    })));
    const p = rpc('algo', {}, { signal: ctrl.signal, retry: 2 });
    ctrl.abort();
    expect(await p).toEqual({ ok: false, error: 'Cancelado.', code: 'ABORT' });
  });

  it('request: otras rutas; el error de una Edge Function viene en `error`', async () => {
    const f = vi.fn(async () => res(403, { error: 'Solo un dueño puede borrar cuentas.' }));
    vi.stubGlobal('fetch', f);
    expect(await request('/functions/v1/borrar-cuenta', { method: 'POST', body: '{}' }))
      .toEqual({ ok: false, error: 'Solo un dueño puede borrar cuentas.', code: '42501' });
    expect((f.mock.calls[0] as unknown as [string])[0]).toMatch(/\/functions\/v1\/borrar-cuenta$/);
    vi.stubGlobal('fetch', vi.fn(async () => res(200, [{ id: 1 }])));
    expect(await request('/rest/v1/benefits?select=id', { method: 'GET' })).toEqual({ ok: true, value: [{ id: 1 }] });
  });

  it('select: pide el rango y dice desde dónde sigue', async () => {
    const f = vi.fn(async () => res(200, [{ id: 1 }, { id: 2 }], { 'Content-Range': '0-1/5' }));
    vi.stubGlobal('fetch', f);
    expect(await select('orders', 'select=id', { size: 2 })).toEqual({ ok: true, value: { rows: [{ id: 1 }, { id: 2 }], total: 5, next: 2 } });
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Range).toBe('0-1');
    vi.stubGlobal('fetch', vi.fn(async () => res(200, [{ id: 5 }], { 'Content-Range': '4-4/5' })));
    expect(await select('orders', 'select=id', { from: 4, size: 2 })).toEqual({ ok: true, value: { rows: [{ id: 5 }], total: 5, next: null } });
    // La base cortó antes (su propio máximo): con el total, igual sigue.
    vi.stubGlobal('fetch', vi.fn(async () => res(200, [{ id: 1 }], { 'Content-Range': '0-0/5' })));
    expect(await select('orders', 'select=id', { size: 3 })).toMatchObject({ ok: true, value: { next: 1 } });
  });
});
