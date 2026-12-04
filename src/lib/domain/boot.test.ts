import { describe, expect, it } from 'vitest';
import { bootTag, injectBoot, validBoot, type Boot } from './boot';

// F4.4: los datos que el Worker mete en la portada solo se usan si son de la fecha pedida y recientes.
const NOW = Date.parse('2026-12-04T03:00:00Z');
const boot = (fecha: string | null, at = NOW): Boot => ({
  v: 1, fecha, home: { brand: null, event: null, events: [], server_now: new Date(at).toISOString() },
});

describe('datos de la portada en la página', () => {
  it('sirven para la misma fecha pedida', () => {
    expect(validBoot(boot(null), '', NOW)).not.toBeNull();
    expect(validBoot(boot('27-11'), '?fecha=27-11&r=juan', NOW)).not.toBeNull();
  });
  it('no sirven si son de otra fecha (el caché de Cloudflare no mira el "?")', () => {
    expect(validBoot(boot(null), '?fecha=27-11', NOW)).toBeNull();
    expect(validBoot(boot('27-11'), '', NOW)).toBeNull();
    expect(validBoot(boot('20-11'), '?fecha=27-11', NOW)).toBeNull();
  });
  it('no sirven viejos, con ?ssr=0 ni con forma rara', () => {
    expect(validBoot(boot(null, NOW - 121_000), '', NOW)).toBeNull();
    expect(validBoot(boot(null), '?ssr=0', NOW)).toBeNull();
    expect(validBoot({ v: 2 }, '', NOW)).toBeNull();
    expect(validBoot(null, '', NOW)).toBeNull();
  });
  it('el bloque no puede cerrar la etiqueta y va antes de </head>', () => {
    const b = { ...boot(null), catalog: ['</script><script>alert(1)</script> '] };
    const tag = bootTag(b);
    expect(tag.replace(/^<script[^>]*>/, '').slice(0, -9)).not.toMatch(/[<\u2028]/);
    expect(JSON.parse(tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''))).toEqual(b);
    expect(injectBoot('<head></head><body></body>', b)).toMatch(/^<head><script[^>]*>.*<\/script><\/head><body><\/body>$/);
  });
});
