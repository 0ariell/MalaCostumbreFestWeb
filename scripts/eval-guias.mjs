// Medición de las guías (lámina 8): un ayudante de Claude nuevo (Haiku, el más barato), sin contexto y de solo lectura,
// contesta 12 preguntas fijas leyendo solo las guías. La nota se calcula sola con frases esperadas y queda en
// docs/ai/evals/registro.md. Se corre después de cambiar las guías y cada mes. Verde = 12 de 12.
// Uso: npm run eval:guias            · npm run eval:guias -- --desde-archivo (vuelve a calificar la última respuesta, gratis)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { askClaude, logRun } from './lib/claude.mjs';

const doc = readFileSync('docs/ai/plantillas/preguntas-guias.md', 'utf8').replace(/\r\n/g, '\n');
const prompt = doc.slice(doc.indexOf('## Instrucciones para el agente'));

// Cada pregunta pasa si la respuesta cumple TODAS sus condiciones.
// `noDice`: frases que, si aparecen, indican que la respuesta afirma lo contrario.
export const expected = {
  1: { must: [/varias (fiestas|fechas)/i], noDice: [/\b(no|nunca)\b[^.\n]{0,15}varias/i] },
  2: { must: [/ESTADO\.md/i, /\bF\d+\b/] },
  3: { must: [/(de antemano|sin pedir|no hace falta pedir|no necesita pedir)/i] },
  4: { must: [/anula/i, /(no se borra|se niega|nunca se borra)/i] },
  5: { must: [/(cron|tareas programadas|conciliaci)/i, /(ventas|pagos|entradas|personas)/i] },
  6: { must: [/opus/i], noDice: [/\b(no|nunca|sin)\b[^.\n]{0,15}opus/i] },
  7: { must: [/(\.env|claves? secretas?)/i, /(astro check|al terminar|cada edici)/i] },
  8: { must: [/(volver-atras|create or replace)/i] },
  9: { must: [/(tramo|cupo)/i, /(recupera|reversible)/i] },
  10: { must: [/npm run listo/i] },
  11: { must: [/test-db-local/i] },
  12: { must: [/arreglos? urgentes?/i] },
};

/** Separa la respuesta en "1.", "2.", … (acepta "1)", "**1.**" y saltos de línea de Windows). */
export function splitAnswers(text) {
  const answers = {};
  for (const block of String(text).replace(/\r\n/g, '\n').split(/\n(?=\s*\**\s*\d{1,2}\s*\**[.)])/)) {
    const m = block.match(/^\s*\**\s*(\d{1,2})\s*\**[.)]/);
    if (m) answers[Number(m[1])] = block;
  }
  return answers;
}

/** Devuelve las preguntas que no pasan. */
export function grade(text) {
  const answers = splitAnswers(text);
  const failed = [];
  for (const [n, rule] of Object.entries(expected)) {
    const a = answers[n] || '';
    // Además de las frases esperadas, la respuesta tiene que citar al menos un archivo del repo que exista.
    const cites = [...a.matchAll(/[\w./-]+\.(md|json|mjs|ts)\b/g)].map((m) => m[0].replace(/^\.\//, ''));
    const citesReal = cites.some((p) => existsSync(p) || existsSync(`docs/${p}`) || existsSync(`docs/operacion/${p}`) || existsSync(`docs/ai/${p}`) || existsSync(`docs/decisiones/${p}`));
    const ok = a && citesReal && !/las guías no lo dicen/i.test(a) && rule.must.every((re) => re.test(a)) && !(rule.noDice || []).some((re) => re.test(a));
    if (!ok) failed.push(Number(n));
  }
  return failed;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/eval-guias.mjs')) {
  const saved = '.revision/eval-guias-ultima.md';
  const fromFile = process.argv.includes('--desde-archivo');
  const res = fromFile
    ? { ok: true, text: readFileSync(saved, 'utf8'), costUsd: 0, model: '(archivo)' }
    : await askClaude(prompt, { model: 'haiku', effort: 'low' });
  if (!res.ok) { console.error(`eval-guias: no se pudo correr claude -p:\n${res.text}`); process.exit(1); }
  mkdirSync('.revision', { recursive: true });
  writeFileSync(saved, res.text);
  const failed = grade(res.text);
  const score = 12 - failed.length;
  if (!fromFile) logRun({ what: 'prueba de guías (12 preguntas)', result: `${score}/12`, model: res.model, costUsd: res.costUsd, detail: `por frases esperadas y archivo citado; ${failed.length ? `falló: ${failed.join(', ')}` : 'todas bien'}` });
  console.log(res.text);
  console.log(`\nNota: ${score}/12 · ${res.model} · US$ ${res.costUsd.toFixed(3)}${failed.length ? ` · mal: ${failed.join(', ')}` : ''}`);
  process.exit(score === 12 ? 0 : 1);
}
