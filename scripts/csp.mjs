// F9.2 · CSP sin 'unsafe-inline' en scripts. Corre después de `astro build`:
//  1. lee todas las páginas de dist/ y calcula la huella (sha256) de cada script escrito dentro de la página
//     (los de Astro para las islas y los nuestros `is:inline`; los `application/json` son datos, no se ejecutan);
//  2. pone esas huellas en dist/_headers en lugar de 'unsafe-inline' (el navegador ejecuta solo esos scripts exactos);
//  3. frena el build si alguna página tiene un manejador en el HTML (onclick=…) o un link javascript:, que una CSP sin
//     'unsafe-inline' bloquearía, o si la cabecera pasa el máximo que acepta Cloudflare.
// Las páginas que arma el Worker (portada y links de fecha) solo suman un <script type="application/json">.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_HEADER = 2000; // Cloudflare: máximo por valor de cabecera en _headers.
const EXECUTABLE = /^(|module|text\/javascript|application\/javascript)$/i;

/** Los scripts de una página que el navegador ejecutaría, con su huella `'sha256-…'`. */
export function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]*)/i)?.[1] ?? '').trim();
    if (!EXECUTABLE.test(type)) continue;
    out.push(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return out;
}

/** Lo que una CSP sin 'unsafe-inline' bloquea y no se arregla con una huella. */
export function forbidden(html) {
  const found = [];
  const tags = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
  for (const m of tags.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) found.push(`manejador ${m[1]}=`);
  if (/\b(?:href|src|action)\s*=\s*["']?\s*javascript:/i.test(tags)) found.push('link javascript:');
  return found;
}

/** Cambia 'unsafe-inline' de script-src por las huellas, en la línea de la CSP de `_headers`. */
export function applyHashes(headers, hashes) {
  const lines = headers.split('\n');
  let done = 0;
  const next = lines.map((line) => {
    if (!/^\s*Content-Security-Policy:/i.test(line)) return line;
    const replaced = line.replace(/(script-src [^;]*?)'unsafe-inline' ?/, (_, head) => `${head}${hashes.join(' ')} `);
    if (replaced === line) throw new Error("La CSP de _headers no tiene 'unsafe-inline' en script-src para reemplazar.");
    const value = replaced.replace(/^\s*Content-Security-Policy:\s*/i, '');
    if (value.length > MAX_HEADER) throw new Error(`La CSP queda de ${value.length} caracteres (máximo ${MAX_HEADER}): hay demasiados scripts distintos dentro de las páginas.`);
    done++;
    return replaced;
  });
  if (!done) throw new Error('No encontré la CSP en _headers.');
  return next.join('\n');
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []);
}

export function run(dist = 'dist') {
  const hashes = new Set();
  const problems = [];
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, 'utf8');
    for (const h of inlineScripts(html)) hashes.add(h);
    for (const p of forbidden(html)) problems.push(`${file}: ${p}`);
  }
  if (problems.length) throw new Error(`CSP: esto no anda sin 'unsafe-inline' (pasalo a un script):\n  ${problems.join('\n  ')}`);
  const path = join(dist, '_headers');
  const sorted = [...hashes].sort();
  writeFileSync(path, applyHashes(readFileSync(path, 'utf8'), sorted));
  return sorted.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const n = run(process.argv[2] ?? 'dist');
    console.log(`CSP: ${n} scripts dentro de las páginas, con su huella en dist/_headers (sin 'unsafe-inline').`);
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    process.exit(1);
  }
}
