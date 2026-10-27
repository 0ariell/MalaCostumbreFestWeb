import { describe, expect, it } from 'vitest';
import { clicksBySection, pageName, parseSiteAnalytics, scrollFor } from './siteAnalytics';
import { deviceOf, scrollSteps, sourceOf } from '@/lib/analytics/describe';

describe('analíticas de la web', () => {
  it('lee el resumen del servidor', () => {
    const a = parseSiteAnalytics({ visitantes: 3, sesiones: 4, vistas: 9, clics: 5, con_cuenta: 1, en_vivo: 2,
      serie: [{ t: '2026-10-27T03:00:00Z', visitantes: 3, vistas: 9 }], paginas: [{ path: '/', vistas: 7, visitantes: 3 }],
      clics_top: [{ target: 'Agregar General', section: 'entradas', path: '/', clics: 3, visitantes: 2 }],
      fuentes: [{ fuente: 'Instagram', visitas: 2 }], dispositivos: { celular: 2, compu: 1 },
      embudo: { entraron: 3, eligieron: 2, checkout: 1, compras: 1, compradores: 1 } });
    expect(a).toMatchObject({ visitors: 3, sessions: 4, live: 2, devices: { celular: 2, compu: 1 }, funnel: { entered: 3, picked: 2, buyers: 1 } });
    expect(a.sources).toEqual([{ name: 'Instagram', visits: 2 }]);
    expect(parseSiteAnalytics(null)).toMatchObject({ visitors: 0, series: [], pages: [] });
  });
  it('suma los clics por parte de la página', () => {
    const rows = [
      { target: 'Agregar General', section: 'entradas', path: '/', clicks: 3, visitors: 2 },
      { target: 'Quitar General', section: 'entradas', path: '/', clicks: 1, visitors: 1 },
      { target: 'Términos', section: 'Pie de página', path: '/', clicks: 2, visitors: 2 },
      { target: 'Algo', section: null, path: '/checkout', clicks: 1, visitors: 1 },
    ];
    expect(clicksBySection(rows)).toEqual([
      { name: 'entradas', path: '/', clicks: 4 }, { name: 'Pie de página', path: '/', clicks: 2 }, { name: 'Sin parte', path: '/checkout', clicks: 1 },
    ]);
  });
  it('hasta dónde bajan, como parte de los que vieron la página', () => {
    expect(scrollFor([{ path: '/', step: 25, visitors: 4 }, { path: '/', step: 50, visitors: 2 }], '/', 4).map((s) => s.share)).toEqual([1, 0.5, 0, 0]);
    expect(scrollFor([], '/', 0)[0].share).toBe(0);
  });
  it('nombra las páginas en castellano', () => {
    expect(pageName('/')).toBe('Portada');
    expect(pageName('/checkout')).toBe('Pago (checkout)');
    expect(pageName('/rara')).toBe('/rara');
  });
  it('de dónde llegó: link de pública, campaña o red social', () => {
    const home = 'https://malacostumbrefest.com.ar/';
    expect(sourceOf(new URL(`${home}?r=juani`), '')).toEqual({ source: 'Link de pública: juani', referrer: null });
    expect(sourceOf(new URL(`${home}?utm_source=flyer`), '')).toEqual({ source: 'flyer', referrer: null });
    expect(sourceOf(new URL(home), 'https://l.instagram.com/?u=x')).toEqual({ source: null, referrer: 'Instagram' });
    expect(sourceOf(new URL(home), 'https://www.malacostumbrefest.com.ar/checkout')).toEqual({ source: null, referrer: null });
    expect(sourceOf(new URL(home), 'https://blog.ejemplo.com/post')).toEqual({ source: null, referrer: 'blog.ejemplo.com' });
  });
  it('dispositivo y escalones de scroll', () => {
    expect(deviceOf(390, true)).toBe('celular');
    expect(deviceOf(900, true)).toBe('tablet');
    expect(deviceOf(1440, false)).toBe('compu');
    expect(scrollSteps(0, 800, 3200)).toEqual([25]);
    expect(scrollSteps(2350, 800, 3200)).toEqual([25, 50, 75, 100]);
    expect(scrollSteps(0, 800, 0)).toEqual([]);
  });
});
