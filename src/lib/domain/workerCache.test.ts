import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';
import { resetCache } from '../../../worker/cache';
import { GATE_END, GATE_START, openSiteGate } from './siteGate';

// Memoria corta de la portada (I2), páginas sin "Comprobando acceso…" (I3, F4.1) y /salud (I6).
const PAGE = '<html><head><title>x</title></head><body></body></html>';
const GATED = `<!doctype html><html lang="es-AR" class="site-gate-checking" data-x><head></head><body>${GATE_START}<main id="site-gate-check"></main><script>control()</script>${GATE_END}<div>pago</div></body></html>`;
const PRINCIPAL = 'e0000000-0000-4000-8000-000000000001';
const T0 = Date.parse('2026-12-28T12:00:00Z');
let seen: Request[] = [];
let calls = 0;
let answer: () => unknown;
let work: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { work.push(p); } };
const settle = async () => { while (work.length) await work.shift(); };
const env = {
  SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'k',
  ASSETS: { fetch: async (r: Request) => {
    seen.push(r);
    return new Response(new URL(r.url).pathname === '/' ? PAGE : GATED, { headers: { 'content-type': 'text/html', etag: '"v1"' } });
  } },
};
const event = (over: object = {}) => ({ id: 'e1', name: 'Fiesta', venue: 'Lugar', status: 'en_venta', slug: '16-01', starts_at: '2027-01-17T01:00:00Z', ends_at: '2027-01-17T10:00:00Z', settings: {}, ...over });
const boot = (over: object = {}, ev: object | null = event()) => ({ home: { brand: null, event: ev, events: [], server_now: new Date(Date.now()).toISOString() }, catalog: [{ n: calls }], published: null, waiting: false, principal: PRINCIPAL, ...over });
const get = async (path = '/', init?: RequestInit) => { const r = await worker.fetch(new Request(`https://w.test${path}`, init), env, ctx); return { r, html: await r.text() }; };
const at = (s: number) => vi.setSystemTime(T0 + s * 1000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  calls = 0; seen = []; work = [];
  answer = () => boot();
  vi.stubGlobal('fetch', vi.fn(async () => { calls++; return Response.json(answer()); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); resetCache(); });
const down = () => { answer = () => { throw new Error('caída'); }; };

describe('memoria corta de la portada', () => {
  it('hasta 10 segundos no vuelve a preguntar', async () => {
    await get(); at(9);
    const { r, html } = await get();
    expect(calls).toBe(1);
    expect(html).toContain('mc-boot');
    expect(r.headers.get('cache-control')).toContain('s-maxage=21');
  });
  it('de 10 a 30 segundos contesta lo guardado y renueva por detrás, una sola vez', async () => {
    await get(); await settle(); at(15);
    const a = get(), b = get();
    expect((await a).html).toContain('"n":1');
    expect((await b).html).toContain('"n":1');
    await settle();
    expect(calls).toBe(2);
    expect((await get()).html).toContain('"n":2');
  });
  it('pasados 30 segundos espera el dato nuevo', async () => {
    await get(); at(31);
    expect((await get()).html).toContain('"n":2');
  });
  it('si la base se cae usa lo guardado hasta 60 segundos; después, la página sin datos', async () => {
    await get(); down(); at(45);
    expect((await get()).html).toContain('mc-boot');
    at(61);
    expect((await get()).html).toBe(PAGE);
  });
  it('con la base caída no la golpea en cada visita', async () => {
    down(); await get();
    const before = calls;
    await get(); await get();
    expect(calls).toBe(before);
    at(6); await get();
    expect(calls).toBeGreaterThan(before);
  });
  it('un link inventado no llega a la base ni deja sin datos a los demás', async () => {
    expect((await get('/?fecha=%00')).html).toBe(PAGE);
    expect(calls).toBe(0);
    expect((await get()).html).toContain('mc-boot');
  });
  it('no usa lo guardado si la fecha ya terminó o si se cumplió la pantalla de espera', async () => {
    answer = () => boot({}, event({ ends_at: new Date(T0 + 5000).toISOString() }));
    await get(); at(6); await get();
    expect(calls).toBe(2);
    resetCache(); at(0);
    answer = () => boot({ waiting: true }, event({ settings: { site_gate_enabled: true, site_gate_until: new Date(T0 + 5000).toISOString() } }));
    await get(); at(6); await get();
    expect(calls).toBe(4);
  });
  it('cada fecha tiene lo suyo', async () => {
    await get('/'); await get('/fecha/16-01');
    expect(calls).toBe(2);
  });
  it('usa el caché del centro de datos cuando este Worker arranca vacío', async () => {
    const store = new Map<string, string>();
    const kept: (string | null)[] = [];
    vi.stubGlobal('caches', { default: {
      match: async (r: Request) => store.has(r.url) ? new Response(store.get(r.url)) : undefined,
      put: async (r: Request, x: Response) => { kept.push(x.headers.get('cache-control')); store.set(r.url, await x.text()); },
    } });
    await get(); await settle(); resetCache(); at(5);
    expect(kept).toEqual(['public, max-age=60']);
    expect((await get()).html).toContain('"n":1');
    expect(calls).toBe(1);
  });
});

describe('páginas con control de acceso (F4.1)', () => {
  it('sin ninguna fecha en espera se abren sin control, con la fecha principal y sin que el navegador use su copia vieja', async () => {
    const { r, html } = await get('/checkout?fecha=x', { headers: { 'if-none-match': '"v1"' } });
    expect(html).not.toMatch(/site-gate|control\(\)/);
    expect(html).toContain('<div>pago</div>');
    expect(html).toContain(`<meta name="mc-principal" content="${PRINCIPAL}">`);
    expect(seen[0].headers.get('if-none-match')).toBeNull();
    expect(r.headers.get('etag')).toBeNull();
    expect(r.headers.get('cache-control')).toBe('private, no-cache');
  });
  it('con una fecha en espera, sin saberlo o con la base caída, sigue el control de siempre', async () => {
    answer = () => boot({ waiting: true });
    expect((await get('/checkout')).html).toBe(GATED);
    resetCache(); answer = () => boot({ waiting: undefined });
    expect((await get('/premios')).html).toBe(GATED);
    resetCache(); down();
    expect((await get('/beneficio')).html).toBe(GATED);
  });
  it('si la página no tiene el control entero, no la toca', () => {
    expect(openSiteGate(PAGE)).toBeNull();
    expect(openSiteGate(GATED.replace(GATE_END, ''))).toBeNull();
  });
});

describe('/salud', () => {
  it('200 si la base contesta y 503 si no, sin datos de la fiesta', async () => {
    const ok = await get('/salud');
    expect([ok.r.status, ok.html]).toEqual([200, '{"ok":true}']);
    resetCache(); down();
    const bad = await get('/salud');
    expect([bad.r.status, bad.html]).toEqual([503, '{"ok":false}']);
    expect(bad.r.headers.get('cache-control')).toBe('no-store');
  });
});
