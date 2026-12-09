// Qué pruebas de pantallas corren según lo que cambió (lo usa scripts/listo.mjs).
// Arquitectura: se arma solo, sin listas a mano que se desactualicen.
//  1. Sigue los import del código (src/) desde cada archivo cambiado hasta las páginas (src/pages) que lo usan.
//  2. Cada página es una dirección de la web (/, /checkout, /panel, /staff…).
//  3. Corre las pruebas de e2e/ que visitan alguna de esas direcciones.
// Red de seguridad: lo que no se puede deducir corre TODO (configuración, worker, public/, fixtures de e2e, archivos
// nuevos fuera de src/…). Una prueba que no se sabe qué visita corre siempre. Los cambios que no llegan a la web
// (guías, base, scripts, pruebas de código) no corren pantallas.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Cambios que no llegan a lo que ven las pantallas de prueba (corren contra el build, con la base simulada). */
const NO_SCREEN = /^(docs\/|supabase\/|scripts\/|\.claude\/|\.gitignore$|\.gitattributes$|[^/]+\.md$|src\/.*\.test\.tsx?$|e2e\/tour\/)/;
/** Cambios que se siguen por los import. */
const IN_GRAPH = /^src\/.*\.(ts|tsx|astro|css|js|mjs)$/;
const EXT = ['', '.ts', '.tsx', '.astro', '.js', '.mjs', '.css', '/index.ts', '/index.tsx'];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = `${dir}/${name}`;
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

function resolveImport(from, spec, files) {
  let base;
  if (spec.startsWith('@/')) base = `src/${spec.slice(2)}`;
  else if (spec.startsWith('.')) base = join(from, '..', spec).replace(/\\/g, '/');
  else return null; // paquete de npm: no es nuestro código
  for (const e of EXT) if (files.has(base + e)) return base + e;
  return null;
}

/** Mapa archivo → archivos que lo importan (de src/). */
export function reverseImports(root = '.') {
  const files = new Set(walk(join(root, 'src').replace(/\\/g, '/')).map((f) => f.slice(root === '.' ? 0 : root.length + 1)).filter((f) => IN_GRAPH.test(f) && !/.test.tsx?$/.test(f)));
  const users = new Map();
  const re = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(?\s*['"]([^'"]+)['"]/g;
  for (const f of files) {
    const text = readFileSync(join(root, f), 'utf8');
    for (const m of text.matchAll(re)) {
      const dep = resolveImport(f, m[1] || m[2], files);
      if (!dep) continue;
      if (!users.has(dep)) users.set(dep, new Set());
      users.get(dep).add(f);
    }
  }
  return { files, users };
}

/** Dirección de la web de una página: src/pages/staff/puerta.astro → "staff"; src/pages/index.astro → "". */
export function routeOf(page) {
  const rel = page.replace(/^src\/pages\//, '').replace(/\.(astro|ts|tsx)$/, '');
  const first = rel.split('/')[0];
  return first === 'index' ? '' : first.startsWith('[') ? '' : first;
}
// La portada también se sirve como /fecha/<día> y /e/<nombre> (el Worker).
const ROUTE_ALIAS = { fecha: '', e: '' };

/** Direcciones que visita una prueba (por sus page.goto). null = no se sabe: corre siempre. */
export function routesOfSpec(text) {
  const found = [...text.matchAll(/goto\(\s*[`'"]\/([a-z0-9-]*)/gi)].map((m) => (m[1] in ROUTE_ALIAS ? ROUTE_ALIAS[m[1]] : m[1]));
  return found.length ? new Set(found) : null;
}

/**
 * Decide qué pruebas de pantallas correr.
 * @returns {{ mode: 'all' | 'some' | 'none', specs: string[], reason: string }}
 */
export function e2eTargets(changed, root = '.') {
  const screen = changed.filter((f) => !NO_SCREEN.test(f));
  if (!screen.length) return { mode: 'none', specs: [], reason: 'el cambio no llega a las pantallas' };
  const unknown = screen.filter((f) => !IN_GRAPH.test(f) && !/^e2e\/[^/]+\.spec\.ts$/.test(f));
  if (unknown.length) return { mode: 'all', specs: [], reason: `toca ${unknown[0]}${unknown.length > 1 ? ` y ${unknown.length - 1} más` : ''}, que puede afectar a todas` };

  const { files, users } = reverseImports(root);
  // Desde cada archivo cambiado, subir por los import hasta las páginas.
  const routes = new Set();
  const seen = new Set();
  const queue = screen.filter((f) => IN_GRAPH.test(f));
  for (const f of queue) {
    if (seen.has(f)) continue;
    seen.add(f);
    if (f.startsWith('src/pages/')) routes.add(routeOf(f));
    for (const u of users.get(f) || []) queue.push(u);
    // Un archivo borrado o que nadie importa y no es página: no se sabe a quién afecta.
    if (!files.has(f) || (!f.startsWith('src/pages/') && !(users.get(f) || new Set()).size)) {
      return { mode: 'all', specs: [], reason: `no se pudo seguir ${f} hasta una página` };
    }
  }
  const allPages = [...files].filter((f) => f.startsWith('src/pages/'));
  const allRoutes = new Set(allPages.map(routeOf));
  if ([...allRoutes].every((r) => routes.has(r))) return { mode: 'all', specs: [], reason: 'el cambio llega a todas las páginas' };

  const specs = readdirSync(join(root, 'e2e')).filter((n) => n.endsWith('.spec.ts')).map((n) => `e2e/${n}`);
  const chosen = specs.filter((s) => {
    if (changed.includes(s)) return true;
    const visits = routesOfSpec(readFileSync(join(root, s), 'utf8'));
    return visits === null || [...visits].some((r) => routes.has(r));
  });
  const names = [...routes].map((r) => `/${r}`).sort().join(', ');
  return { mode: 'some', specs: chosen, reason: `${chosen.length} de ${specs.length} pruebas (las que visitan ${names || 'lo cambiado'})` };
}

