import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';
import { resetCache } from '../../../worker/cache';

// F6.1: el Worker sirve la portada en /fecha/<día> y /e/<nombre>, con la fecha resuelta en la página.
const HTML = '<html><head><title>Mala Costumbre</title></head><body></body></html>';
const EV = { id: 'e27', name: 'Mala Costumbre Vinicius', venue: 'Vinicius', status: 'en_venta', slug: '27-11', name_slug: 'mala-costumbre-vinicius',
  starts_at: '2026-11-28T04:15:00Z', ends_at: '2026-11-28T22:00:00Z', settings: {} };
const asked: string[] = [];
const env = {
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_KEY: 'k',
  ASSETS: { fetch: async (r: Request) => { asked.push(new URL(r.url).pathname); return new Response(new URL(r.url).pathname === '/' ? HTML : 'no', { status: new URL(r.url).pathname === '/' ? 200 : 404, headers: { 'content-type': 'text/html' } }); } },
};
function base(fechaOk: (f: string | null) => boolean) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = new URL(url);
    if (!u.pathname.endsWith('/public_boot')) throw new Error(`Llamada inesperada: ${url}`);
    const f = u.searchParams.get('p_fecha');
    return Response.json({ home: { brand: null, event: fechaOk(f) ? EV : null, events: [EV], server_now: '2026-11-27T12:00:00Z' }, catalog: [], published: null, waiting: false });
  }));
}
afterEach(() => { vi.unstubAllGlobals(); asked.length = 0; resetCache(); });

describe('Worker: links de fecha', () => {
  it('/fecha/27-11 sirve la portada en esa dirección, con la fecha del link y sin caché largo', async () => {
    base((f) => f === '27-11');
    const res = await worker.fetch(new Request('https://web.test/fecha/27-11'), env);
    expect(res.status).toBe(200);
    expect(asked).toEqual(['/']);
    const html = await res.text();
    expect(html).toContain('"fecha":"27-11"');
    expect(html).toContain('"id":"e27"');
    expect(res.headers.get('cache-control')).toMatch(/s-maxage=([0-9]|[12][0-9]|30)$/);
  });
  it('/e/<nombre> también (en minúsculas)', async () => {
    base((f) => f === 'mala-costumbre-vinicius');
    const res = await worker.fetch(new Request('https://web.test/e/Mala-Costumbre-Vinicius'), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('"fecha":"mala-costumbre-vinicius"');
  });
  it('una fecha que terminó o no existe lleva a la portada, conservando ?r=', async () => {
    base(() => false);
    const res = await worker.fetch(new Request('https://web.test/fecha/20-11?r=juan'), env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://web.test/?r=juan');
  });
  it('si la base falla, igual sirve la portada', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('caída'); }));
    const res = await worker.fetch(new Request('https://web.test/fecha/27-11'), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(HTML);
  });
  it('una ruta que no es de fecha no se toca', async () => {
    base(() => true);
    const res = await worker.fetch(new Request('https://web.test/fecha/a/b'), env);
    expect(res.status).toBe(404);
    expect(asked).toEqual(['/fecha/a/b']);
  });
});
