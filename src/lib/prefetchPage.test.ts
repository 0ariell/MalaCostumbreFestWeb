import { describe, expect, it } from 'vitest';
import { pageScripts } from './prefetchPage';

describe('prefetch de una página', () => {
  it('saca los scripts propios de la página (islas y módulos), sin repetir ni salir del sitio', () => {
    const html = `<link rel="modulepreload" href="/_astro/a.js"><script type="module" src="/_astro/b.js"></script>
      <astro-island component-url="/_astro/CheckoutApp.x.js" renderer-url="/_astro/client.y.js"></astro-island>
      <script src="https://challenges.cloudflare.com/t.js"></script><link href="/_astro/a.js"><link href="/_astro/s.css">`;
    expect(pageScripts(html, 'https://w.example')).toEqual([
      'https://w.example/_astro/a.js', 'https://w.example/_astro/b.js',
      'https://w.example/_astro/CheckoutApp.x.js', 'https://w.example/_astro/client.y.js',
    ]);
  });
});
