import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';

// El worker de la portada (Cloudflare): vista previa por fecha, pantalla de espera y nunca romper la web.
const HTML = `<head><title>Mala Costumbre · 20/11 · Sucht</title>
<meta name="description" content="Mala Costumbre by TTF · Viernes 20 de noviembre en Sucht.">
<meta property="og:title" content="Mala Costumbre · 20/11 · Sucht">
<meta property="og:description" content="Mala Costumbre by TTF · Viernes 20 de noviembre en Sucht.">
<meta property="og:image" content="https://malacostumbrefest.com.ar/brand/board.jpg"></head>`;
const env = (status = 200) => ({
  ASSETS: { fetch: async () => new Response(HTML, { status, headers: { 'content-type': 'text/html; charset=utf-8' } }) },
  SUPABASE_URL: 'https://db.example', SUPABASE_KEY: 'k', EVENT_ID: 'e20',
});
const LIST = [
  { id: 'e20', starts_at: '2099-11-21T02:00:00Z', venue: 'Sucht', settings: {} },
  { id: 'e27', starts_at: '2099-11-28T02:00:00Z', venue: 'Vinicius', settings: { cover: 'https://x.example/p.jpg' } },
];
function db(gate = false, fail = false) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (fail) throw new Error('caída');
    if (url.includes('select=settings')) return Response.json([{ settings: gate ? { site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' } : {} }]);
    return Response.json(gate ? LIST.map((e) => ({ ...e, settings: { ...e.settings, site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' } })) : LIST);
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe('worker de la portada', () => {
  it('usa la marca publicada para compartir y convierte sus imágenes locales en URLs absolutas', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('/rpc/web_public')
      ? { marca: { identity: { name: 'Club & Norte', description: 'Noches de Norte', shareImage: '/brand/norte.webp' } } }
      : LIST)));
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    expect(html).toContain('<title>Club &amp; Norte · 20/11 · Sucht</title>');
    expect(html).toContain('Noches de Norte');
    expect(html).toContain('content="https://w.example/brand/norte.webp"');
    expect(html).not.toContain('Mala Costumbre');
  });

  it('sin fecha en el link: la próxima fiesta', async () => {
    db();
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    expect(html).toContain('<title>Mala Costumbre · 20/11 · Sucht</title>');
  });
  it('con el link de una fecha: esa noche, con su portada', async () => {
    db();
    const res = await worker.fetch(new Request('https://w.example/?fecha=27-11'), env());
    const html = await res.text();
    expect(html).toContain('<title>Mala Costumbre · 27/11 · Vinicius</title>');
    expect(html).toContain('content="https://x.example/p.jpg"');
    expect(res.headers.get('cache-control')).toContain('s-maxage=60');
  });
  it('con la web cerrada no dice fecha ni lugar', async () => {
    db(true);
    const html = await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text();
    expect(html).not.toMatch(/Vinicius|Sucht|27\/11|20\/11/);
  });
  it('la pantalla de espera es de cada fecha', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('select=settings')
      ? [{ settings: {} }]
      : [LIST[0], { ...LIST[1], settings: { site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' } }])));
    expect(await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text()).not.toMatch(/Vinicius|27\/11/);
    expect(await (await worker.fetch(new Request('https://w.example/'), env())).text()).toContain('20/11 · Sucht');
  });
  it('si la base falla, responde la página tal cual', async () => {
    db(false, true);
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    expect(html).toBe(HTML);
  });
});

