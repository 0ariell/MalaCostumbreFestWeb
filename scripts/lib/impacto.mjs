// Qué pruebas de pantallas corren según lo que cambió (lo usa scripts/listo.mjs).
// Arquitectura: se arma solo, sin listas a mano que se desactualicen.
//  1. Sigue los import del código (src/, worker/ y supabase/functions/) desde cada archivo cambiado hasta las páginas (src/pages) que lo usan.
//  2. Cada página pertenece a una ZONA: "panel" (/panel), "staff" (/staff: puerta, barra, escáner) o "web" (todo lo
//     público: portada, compra, mi cuenta, login…). Se usa la zona y no la página porque las pruebas pasan de una página a
//     otra con clics (portada → compra → mi cuenta) y eso no se ve leyendo la prueba.
//  3. Corre las pruebas de e2e/ que entran a alguna de esas zonas.
// Red de seguridad (corre TODO): lo que no se puede seguir hasta una página (configuración, public/, datos de prueba de
// e2e/fixtures, un archivo que nadie importa, un import que no se puede resolver), lo que usa el Worker, y cuando no
// queda ninguna prueba elegida. Una prueba que navega a direcciones armadas en el momento corre siempre.
// Los cambios que no llegan a la web (guías, base, scripts, pruebas de código) no corren pantallas: las pantallas corren
// contra el build con la base simulada, así que un cambio de la base lo cubren sus propias pruebas y el --completo.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// supabase/functions no va acá: la web usa parte de ese código (el mail con QR) y se sigue por los import.
const NO_SCREEN = /^(docs\/|supabase\/(?!functions\/)|scripts\/|\.claude\/|\.gitignore$|\.gitattributes$|[^/]+\.md$|src\/.*\.test\.tsx?$|e2e\/tour\/)/;
const CODE = /\.(ts|tsx|astro|css|js|mjs)$/;
const IN_GRAPH = (f) => /^(src|worker|supabase\/functions)\//.test(f) && CODE.test(f) && !/\.test\.tsx?$/.test(f);
const EXT = ['', '.ts', '.tsx', '.astro', '.js', '.mjs', '.css', '/index.ts', '/index.tsx'];
const SPEC = /^e2e\/[^/]+\.spec\.ts$/;
/** La compuerta misma: si cambia cómo se eligen las pruebas o cómo se corren, se corren todas. */
const GATE = /^(scripts\/lib\/impacto\.mjs|scripts\/listo\.mjs|playwright\.config\.ts)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = `${dir}/${name}`;
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

/** Resuelve un import a un archivo del repo. undefined = paquete de npm; null = nuestro pero no se encontró. */
function resolveImport(from, spec, files) {
  const clean = spec.replace(/\?.*$/, ''); // '@/styles/x.css?url' → '@/styles/x.css'
  let base;
  if (clean.startsWith('@/')) base = `src/${clean.slice(2)}`;
  else if (clean.startsWith('.')) base = join(from, '..', clean).replace(/\\/g, '/');
  else return undefined;
  for (const e of EXT) if (files.has(base + e)) return base + e;
  return null;
}

/** Mapa archivo → archivos que lo importan, y los import nuestros que no se pudieron resolver. */
const cache = new Map();
export function reverseImports(root = '.') {
  // Leer todo el código lleva un momento: se hace una vez por corrida.
  if (!cache.has(root)) cache.set(root, buildGraph(root));
  return cache.get(root);
}

function buildGraph(root) {
  const rel = (p) => p.replace(/\\/g, '/').slice(root === '.' ? 0 : root.replace(/\\/g, '/').length + 1);
  const files = new Set(['src', 'worker', 'supabase/functions'].flatMap((d) => walk(join(root, d).replace(/\\/g, '/'))).map(rel).filter(IN_GRAPH));
  const users = new Map();
  const unresolved = [];
  const re = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(?\s*['"]([^'"]+)['"]/g;
  for (const f of files) {
    const text = readFileSync(join(root, f), 'utf8');
    if (/import\.meta\.glob/.test(text)) unresolved.push(`${f} (import.meta.glob)`);
    for (const m of text.matchAll(re)) {
      const dep = resolveImport(f, m[1] || m[2], files);
      if (dep === undefined) continue;
      if (dep === null) { unresolved.push(`${f} → ${m[1] || m[2]}`); continue; }
      if (!users.has(dep)) users.set(dep, new Set());
      users.get(dep).add(f);
    }
  }
  return { files, users, unresolved };
}

/** Zona de una dirección: "panel", "staff" o "web" (todo lo público). */
export function zoneOf(route) {
  return route === 'panel' || route === 'staff' ? route : 'web';
}

/** Zona de una página: src/pages/staff/puerta.astro → "staff"; src/pages/checkout.astro → "web". */
export function pageZone(page) {
  return zoneOf(page.replace(/^src\/pages\//, '').split('/')[0].replace(/\.(astro|ts|tsx)$/, ''));
}

/** Zonas a las que entra una prueba. null = no se sabe (navega a direcciones armadas en el momento): corre siempre. */
export function zonesOfSpec(text) {
  const all = (text.match(/\bgoto\s*\(/g) || []).length;
  const literal = [...text.matchAll(/\bgoto\s*\(\s*[`'"]\/([a-z0-9-]*)/gi)];
  // Alcanza con un solo goto(variable) para no poder saber todo lo que visita.
  if (!all || literal.length < all) return null;
  const zones = new Set(literal.map((m) => zoneOf(m[1])));
  // Si en cualquier parte menciona /panel o /staff (un clic que lleva ahí, un toHaveURL), también entra a esa zona.
  if (/\/panel\b/.test(text)) zones.add('panel');
  if (/\/staff\b/.test(text)) zones.add('staff');
  return zones;
}

/**
 * Decide qué pruebas de pantallas correr.
 * @returns {{ mode: 'all' | 'some' | 'none', specs: string[], reason: string }}
 */
export function e2eTargets(changed, root = '.') {
  const all = (reason) => ({ mode: 'all', specs: [], reason });
  const gate = changed.find((f) => GATE.test(f));
  if (gate) return all(`cambió ${gate}, que decide qué pruebas corren`);
  const screen = changed.filter((f) => !NO_SCREEN.test(f));
  if (!screen.length) return { mode: 'none', specs: [], reason: 'el cambio no llega a las pantallas' };
  const unknown = screen.filter((f) => !IN_GRAPH(f) && !SPEC.test(f));
  if (unknown.length) return all(`toca ${unknown[0]}${unknown.length > 1 ? ` y ${unknown.length - 1} más` : ''}, que puede afectar a todas`);

  const { files, users, unresolved } = reverseImports(root);
  if (unresolved.length) return all(`hay un import que no se puede seguir (${unresolved[0]})`);

  const zones = new Set();
  const seen = new Set();
  const queue = screen.filter(IN_GRAPH);
  for (const f of queue) {
    if (seen.has(f)) continue;
    seen.add(f);
    if (f.startsWith('worker/')) return all(`llega al Worker (${f}), que sirve todas las páginas`);
    if (f.startsWith('src/pages/')) zones.add(pageZone(f));
    const us = users.get(f) || new Set();
    // Código de una función del servidor que la web no usa: no llega a las pantallas.
    if (f.startsWith('supabase/functions/') && files.has(f) && !us.size) continue;
    if (!files.has(f) || (!f.startsWith('src/pages/') && !us.size)) return all(`no se pudo seguir ${f} hasta una página`);
    for (const u of us) queue.push(u);
  }
  if (['web', 'panel', 'staff'].every((z) => zones.has(z))) return all('el cambio llega a las tres zonas');

  const changedSpecs = changed.filter((f) => SPEC.test(f));
  if (!zones.size && !changedSpecs.length) return { mode: 'none', specs: [], reason: 'el cambio no llega a las pantallas' };
  const specs = readdirSync(join(root, 'e2e')).filter((n) => n.endsWith('.spec.ts')).map((n) => `e2e/${n}`);
  const chosen = specs.filter((s) => {
    if (changed.includes(s)) return true;
    const visits = zonesOfSpec(readFileSync(join(root, s), 'utf8'));
    return visits === null || [...visits].some((z) => zones.has(z));
  });
  if (!chosen.length) return all('ninguna prueba entra a lo cambiado');
  const where = zones.size ? `zona ${[...zones].sort().join(' y ')}` : 'las pruebas cambiadas';
  return { mode: 'some', specs: chosen, reason: `${chosen.length} de ${specs.length} pruebas (${where} y las que corren siempre)` };
}
