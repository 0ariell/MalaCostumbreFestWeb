// Anuncia en el HTML todos los archivos de código que cada página va a usar (plan de infraestructura I4). Corre después de `astro build`.
// Sin esto el navegador los descubre de a uno: baja la isla, ve qué importa, lo baja, ve qué importa… (unos 150 ms por salto en 4G).
// Solo cuenta los `import` fijos de las islas que cargan enseguida y los de DYNAMIC, que la portada pide siempre.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Código que una página pide apenas arranca con `import()`: Vite no lo cuenta como fijo. */
export const DYNAMIC = { 'index.html': ['StoryLanding', 'AccountLink'] };

/** Los `import` fijos de un archivo de código ya armado (`import"./a.js"`, `from"./b.js"`); no los `import()`. */
export const staticImports = (code) => [...code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"'/]+\.js)["']/g)].map((m) => m[1]);

/** Los archivos con los que arranca una página: islas que cargan enseguida y módulos sueltos. */
export function entries(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<astro-island\b[^>]*>/g)) {
    if (!/\bclient="(?:only|load)"/.test(tag)) continue;
    for (const m of tag.matchAll(/(?:component|renderer)-url="\/_astro\/([^"]+\.js)"/g)) out.push(m[1]);
  }
  for (const m of html.matchAll(/<script type="module"[^>]*\bsrc="\/_astro\/([^"]+\.js)"/g)) out.push(m[1]);
  return [...new Set(out)];
}

/** Todo lo que se alcanza desde esos archivos, en orden de cercanía. */
export function graph(start, importsOf) {
  const seen = new Set(start);
  for (const f of seen) for (const next of importsOf(f)) seen.add(next);
  return [...seen];
}

/**
 * La lista va como datos y un script (igual en todas las páginas: una sola huella en la CSP) la anuncia. Al final del <head>, el navegador
 * lo ejecuta recién cuando bajaron los estilos: así el código no les saca lugar y el primer dibujo no se demora (medido: +0,45 s con <link> directos).
 */
export const LOADER = `JSON.parse(document.getElementById('mc-codigo').textContent).forEach(function(u){var l=document.createElement('link');l.rel='modulepreload';l.href=u;document.head.appendChild(l)})`;
export function addPreloads(html, files) {
  if (!files.length || html.includes('id="mc-codigo"')) return html;
  const list = JSON.stringify(files.map((f) => `/_astro/${f}`));
  return html.replace('</head>', () => `<script type="application/json" id="mc-codigo">${list}</script><script>${LOADER}</script></head>`);
}

function htmlFiles(dir, base = '') {
  return readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(dir, join(base, e.name)) : e.name.endsWith('.html') ? [join(base, e.name)] : []);
}

export function run(dist = 'dist') {
  const assets = join(dist, '_astro');
  const names = readdirSync(assets);
  const cache = new Map();
  const importsOf = (f) => {
    if (!cache.has(f)) cache.set(f, existsSync(join(assets, f)) ? staticImports(readFileSync(join(assets, f), 'utf8')) : []);
    return cache.get(f);
  };
  let total = 0;
  for (const page of htmlFiles(dist)) {
    const path = join(dist, page);
    const html = readFileSync(path, 'utf8');
    const extra = (DYNAMIC[page] ?? []).map((name) => {
      const found = names.filter((n) => n.startsWith(`${name}.`) && n.endsWith('.js'));
      if (found.length !== 1) throw new Error(`preload: esperaba un solo archivo ${name}.*.js y hay ${found.length} (revisá DYNAMIC en scripts/preload.mjs)`);
      return found[0];
    });
    const start = entries(html);
    if (!start.length) continue;
    const files = graph([...start, ...extra], importsOf);
    writeFileSync(path, addPreloads(html, files));
    total++;
  }
  return total;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { console.log(`Preload: código anunciado en ${run(process.argv[2] ?? 'dist')} páginas.`); }
  catch (e) { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); }
}
