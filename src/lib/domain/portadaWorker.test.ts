import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';
import { resetCache } from '../../../worker/cache';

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
const SERVER_NOW = '2098-01-01T00:00:00Z';
function db(gate = false, fail = false, brand: unknown = null, onlySecondGate = false, empty = false) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (fail) throw new Error('caída');
    const date = new URL(url).searchParams.get('p_fecha');
    const selected = date === '27-11' ? LIST[1] : LIST[0];
    const settings = gate || (onlySecondGate && date === '27-11')
      ? { ...selected.settings, site_gate_enabled: true, site_gate_until: '2099-01-01T00:00:00Z' }
      : selected.settings;
    const event = empty ? null : { ...selected, settings, status: 'en_venta', ends_at: '2099-11-28T10:00:00Z' };
    const home = { brand, event, events: [], server_now: SERVER_NOW };
    const waiting = event?.settings === settings && 'site_gate_enabled' in settings;
    return Response.json({ home, waiting, ...(event && !waiting ? { catalog: [{ id: event.id, name: 'x</script><b>' }], published: null } : {}) });
  }));
}
afterEach(() => { vi.unstubAllGlobals(); resetCache(); });

describe('worker de la portada', () => {
  it('usa la marca publicada para compartir y convierte sus imágenes locales en URLs absolutas', async () => {
    db(false, false, { identity: { name: 'Club & Norte', description: 'Noches de Norte', shareImage: '/brand/norte.webp' } });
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
    expect(res.headers.get('cache-control')).toContain('s-maxage=30');
  });
  it('con la web cerrada no dice fecha ni lugar', async () => {
    db(true);
    const html = await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text();
    expect(html).not.toMatch(/Vinicius|Sucht|27\/11|20\/11/);
  });
  it('la pantalla de espera es de cada fecha', async () => {
    db(false, false, null, true);
    expect(await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text()).not.toMatch(/Vinicius|27\/11/);
    expect(await (await worker.fetch(new Request('https://w.example/'), env())).text()).toContain('20/11 · Sucht');
  });
  it('sin fiesta vigente conserva solamente la identidad de marca', async () => {
    db(false, false, { identity: { name: 'Mala Costumbre' } }, false, true);
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    expect(html).toContain('<title>Mala Costumbre</title>');
    expect(html).not.toMatch(/Sucht|20\/11/);
  });

  it('si la base falla, responde la página tal cual', async () => {
    db(false, true);
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    expect(html).toBe(HTML);
  });

  it('mete la portada, el catálogo y lo publicado de esa fecha en la página (F4.4)', async () => {
    db();
    const html = await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text();
    const raw = html.match(/<script type="application\/json" id="mc-boot">(.*?)<\/script>/)?.[1];
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('</script');
    const boot = JSON.parse(raw!);
    expect(boot).toMatchObject({ v: 1, fecha: '27-11', home: { event: { id: 'e27' } }, catalog: [{ id: 'e27' }], published: null });
    expect(boot.catalog[0].name).toBe('x</script><b>');
    expect(html.indexOf('id="mc-boot"')).toBeLessThan(html.indexOf('</head>'));
  });
  it('con la web cerrada o con ?ssr=0 no mete datos en la página', async () => {
    db(true);
    expect(await (await worker.fetch(new Request('https://w.example/?fecha=27-11'), env())).text()).not.toContain('mc-boot');
    resetCache();
    db();
    expect(await (await worker.fetch(new Request('https://w.example/?ssr=0'), env())).text()).not.toContain('mc-boot');
  });
  it('si la consulta única falla o todavía no existe, usa la de antes (la web pide el catálogo sola)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!url.includes('/rpc/public_home')) return new Response('{}', { status: 404 });
      return Response.json({ brand: null, event: { ...LIST[0], status: 'en_venta', ends_at: '2099-11-28T10:00:00Z' }, events: [], server_now: SERVER_NOW });
    }));
    const html = await (await worker.fetch(new Request('https://w.example/'), env())).text();
    const boot = JSON.parse(html.match(/id="mc-boot">(.*?)<\/script>/)![1]);
    expect(boot.home.event.id).toBe('e20');
    expect('catalog' in boot).toBe(false);
    expect('published' in boot).toBe(false);
  });
});
