import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { addPreloads, entries, graph, staticImports } from '../../scripts/preload.mjs';
import { pageScripts } from './prefetchPage';

// I4: el HTML anuncia todo el código de la página para bajarlo en un solo salto.
describe('código anunciado en la página', () => {
  it('sigue los import fijos y no los que se piden más tarde', () => {
    expect(staticImports('import{a as b}from"./a.js";import"./b.js";export*from"./c.js";const x=()=>import("./tarde.js");import r from"react"')).toEqual(['a.js', 'b.js', 'c.js']);
  });
  it('arranca de las islas que cargan enseguida y de los módulos sueltos', () => {
    const html = '<astro-island client="only" component-url="/_astro/A.js" renderer-url="/_astro/R.js"></astro-island>'
      + '<astro-island component-url="/_astro/Lejos.js" client="visible"></astro-island><script type="module" src="/_astro/M.js"></script>';
    expect(entries(html)).toEqual(['A.js', 'R.js', 'M.js']);
  });
  it('recorre todo una sola vez, aunque haya vueltas', () => {
    const deps: Record<string, string[]> = { a: ['b', 'c'], b: ['c'], c: ['a'] };
    expect(graph(['a'], (f: string) => deps[f] ?? [])).toEqual(['a', 'b', 'c']);
  });
  it('agrega la lista una sola vez y el adelanto de la página siguiente la aprovecha', () => {
    const html = addPreloads('<head></head><body></body>', ['a.js', 'b.js']);
    expect(addPreloads(html, ['a.js'])).toBe(html);
    expect(pageScripts(html, 'https://w.test')).toEqual(['https://w.test/_astro/a.js', 'https://w.test/_astro/b.js']);
  });
});
