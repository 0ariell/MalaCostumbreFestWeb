// Revisión en paralelo (láminas 4 y 6): tres ayudantes de Claude, de solo lectura, revisan a la vez el cambio de la rama
// contra main: seguridad y plata (Opus), errores de lógica (Sonnet) y pruebas y guías (Haiku). Cada uno termina con
// "VEREDICTO: OK" o "VEREDICTO: BLOQUEA". Si alguno bloquea, sale con error: se corrige y se vuelve a correr
// (como mucho 3 rondas; después, al dueño). Uso: npm run revisar
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { askClaude, logRun } from './lib/claude.mjs';

const sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
try { sh('git fetch -q origin main'); } catch { /* sin red: compara con lo que haya */ }
// También los archivos nuevos que todavía no están en git (si no, una migración nueva pasaría sin que nadie la lea).
const untracked = sh('git ls-files --others --exclude-standard').trim().split('\n').filter((f) => f && !f.startsWith('.revision/'));
const newDiffs = untracked.map((f) => { try { return execSync(`git diff --no-index -- /dev/null "${f}"`, { encoding: 'utf8' }); } catch (e) { return e.stdout || ''; } }).join('');
const diff = sh('git diff origin/main --') + newDiffs;
if (!diff.trim()) { console.log('revisar: no hay cambios contra main.'); process.exit(0); }
const files = [...sh('git diff origin/main --name-only').trim().split('\n').filter(Boolean), ...untracked];

mkdirSync('.revision', { recursive: true });
writeFileSync('.revision/cambio.diff', diff);
const base = `Sos revisor independiente de la ticketera Mala Costumbre (Astro + React, Supabase con RLS, Mercado Pago). Solo podés leer.
Leé AGENTS.md. El cambio a revisar está en .revision/cambio.diff (diff contra main); los archivos tocados son: ${files.join(', ')}.
Podés abrir cualquier archivo del repo para entender el contexto.`;
const close = `Respondé en castellano, con una lista ordenada por gravedad (crítico, alto, medio, bajo); cada hallazgo con archivo:línea,
el caso concreto que lo rompe y el arreglo. No inventes: si no encontrás nada grave, decilo. La última línea tiene que ser
exactamente "VEREDICTO: OK" si no hay nada crítico ni alto, o "VEREDICTO: BLOQUEA" si hay algo crítico o alto.`;

const reviewers = [
  { name: 'seguridad y plata', model: 'opus', effort: 'high',
    focus: 'Buscá: plata (cobrar dos veces, montos, devoluciones), permisos (security definer, RLS, grant, roles), datos personales expuestos, claves o secretos en el código, inyección, y si la vuelta atrás anotada funciona.' },
  { name: 'errores de lógica', model: 'sonnet', effort: 'medium',
    focus: 'Buscá: errores de lógica, casos borde (vacío, sin señal, dos pedidos a la vez, otra fecha), condiciones de carrera, regresiones en lo que ya andaba y textos o estados incorrectos para el usuario.' },
  { name: 'pruebas y guías', model: 'haiku', effort: 'low',
    focus: 'Buscá: cambios sin su prueba (src/**/*.test.ts, supabase/tests, e2e), pruebas que no prueban lo que dicen, y guías que quedaron desactualizadas (AGENTS.md, docs/, ESTADO, produccion.md si toca producción).' },
];

const started = Date.now();
const results = await Promise.all(reviewers.map(async (r) => {
  const res = await askClaude(`${base}\n\nTu foco: ${r.name}. ${r.focus}\n\n${close}`, { model: r.model, effort: r.effort });
  const verdict = /VEREDICTO:\s*OK\s*$/i.test(res.text.trim()) ? 'OK' : /VEREDICTO:\s*BLOQUEA/i.test(res.text) ? 'BLOQUEA' : 'SIN VEREDICTO';
  writeFileSync(`.revision/${r.name.replace(/\s+/g, '-')}.md`, res.text);
  logRun({ what: `revisión: ${r.name}`, result: res.ok ? verdict : 'FALLÓ', model: res.model, costUsd: res.costUsd, detail: files.slice(0, 6).join(', ') });
  return { ...r, ...res, verdict };
}));

let failed = false;
for (const r of results) {
  const okish = r.ok && r.verdict === 'OK';
  if (!okish) failed = true;
  console.log(`${okish ? '✔' : '✘'} ${r.name} (${r.model}, US$ ${r.costUsd.toFixed(3)}): ${r.ok ? r.verdict : 'no se pudo correr'}`);
}
console.log(`Informes en .revision/ · ${Math.round((Date.now() - started) / 1000)} s · total US$ ${results.reduce((a, r) => a + r.costUsd, 0).toFixed(3)}`);
process.exit(failed ? 1 : 0);
