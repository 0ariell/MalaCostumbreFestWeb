import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { applyHashes, forbidden, inlineScripts, MAX_HEADER } from '../../scripts/csp.mjs';

// F9.2: el build reemplaza 'unsafe-inline' de script-src por la huella de cada script dentro de las páginas.
const sha = (s: string) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

describe('F9.2 · huellas de los scripts dentro de las páginas', () => {
  it('cuenta los que se ejecutan y deja afuera los de archivo y los de datos', () => {
    const html = `<script>a()</script><script type="module">b()</script><script src="/x.js"></script>
      <script type="application/json" id="mc-boot">{"v":1}</script><script type="application/ld+json">{}</script>
      <script is:inline type="text/javascript">c()</script><script>á</script>`;
    expect(inlineScripts(html)).toEqual([sha('a()'), sha('b()'), sha('c()'), sha('á')]);
  });

  it('marca lo que una CSP sin unsafe-inline bloquearía', () => {
    expect(forbidden('<button onclick="x()">a</button>')).toEqual(['manejador onclick=']);
    expect(forbidden('<a href="javascript:void(0)">a</a>')).toEqual(['link javascript:']);
    expect(forbidden('<p>online=si</p><script>if (a.onload = 1) {}</script><div data-x="1">')).toEqual([]);
  });

  it('cambia unsafe-inline solo en script-src y deja style-src como está', () => {
    const headers = "/*\n  X-Frame-Options: SAMEORIGIN\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'\n";
    const out = applyHashes(headers, ["'sha256-AAA='", "'sha256-BBB='"]);
    expect(out).toContain("script-src 'self' 'sha256-AAA=' 'sha256-BBB=' https://challenges.cloudflare.com;");
    expect(out).toContain("style-src 'self' 'unsafe-inline'");
    expect(out).toContain('X-Frame-Options: SAMEORIGIN');
  });

  it('frena si no hay nada que reemplazar o si la cabecera se pasa de largo', () => {
    expect(() => applyHashes("  Content-Security-Policy: script-src 'self'", ["'sha256-A='"])).toThrow(/unsafe-inline/);
    expect(() => applyHashes('  X-Frame-Options: DENY', [])).toThrow(/No encontré/);
    const many = Array.from({ length: 60 }, (_, i) => `'sha256-${String(i).padStart(43, 'x')}='`);
    expect(() => applyHashes("  Content-Security-Policy: script-src 'self' 'unsafe-inline'", many)).toThrow(String(MAX_HEADER));
  });

  it('public/_headers sigue trayendo el unsafe-inline que el build reemplaza', () => {
    const csp = readFileSync('public/_headers', 'utf8').split('\n').find((l) => l.includes('Content-Security-Policy')) ?? '';
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline' /);
    expect(csp).not.toMatch(/'unsafe-eval'/);
  });
});
