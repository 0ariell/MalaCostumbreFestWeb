import { describe, expect, it } from 'vitest';
import { bootTag, injectBoot, linkFecha, validBoot, type Boot } from './boot';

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
  it('la fecha del link sale de la ruta o de ?fecha= (F6.1)', () => {
    expect(linkFecha('/fecha/27-11', '')).toBe('27-11');
    expect(linkFecha('/fecha/27-11/', '?r=juan')).toBe('27-11');
    expect(linkFecha('/e/Mala-Costumbre-en-Sucht', '')).toBe('mala-costumbre-en-sucht');
    expect(linkFecha('/fecha/27-11', '?fecha=abc')).toBe('abc');
    expect(linkFecha('/', '')).toBeNull();
    expect(linkFecha('/fecha/../panel', '')).toBeNull();
    expect(linkFecha('/fecha/a/b', '')).toBeNull();
    expect(linkFecha('/checkout', '')).toBeNull();
    expect(validBoot(boot('27-11'), '', NOW, '/fecha/27-11')).not.toBeNull();
    expect(validBoot(boot('27-11'), '', NOW, '/fecha/20-11')).toBeNull();
  });
  it('no sirven viejos, con ?ssr=0 ni con forma rara', () => {
    expect(validBoot(boot(null, NOW - 61_000), '', NOW)).toBeNull();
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
