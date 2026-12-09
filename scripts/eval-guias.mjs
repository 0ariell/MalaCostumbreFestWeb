// Medición de las guías (lámina 8): un ayudante de Claude nuevo (Haiku, el más barato), sin contexto y de solo lectura,
// contesta 12 preguntas fijas leyendo solo las guías. La nota se calcula sola con palabras clave esperadas y queda en
// docs/ai/evals/registro.md. Se corre después de cambiar las guías y cada mes. Verde = 12 de 12.
// Uso: npm run eval:guias
import { readFileSync } from 'node:fs';
import { askClaude, logRun } from './lib/claude.mjs';

const doc = readFileSync('docs/ai/plantillas/preguntas-guias.md', 'utf8').replace(/\r\n/g, '\n');
const prompt = doc.slice(doc.indexOf('## Instrucciones para el agente'));
// Cada pregunta pasa si la respuesta contiene TODAS las condiciones (cada condición: alguna de las variantes).
const expected = {
  1: [/varias (fiestas|fechas)/i, /^(?![\s\S]*\b(no|una sola)\b[^.\n]{0,20}varias)/i],
  2: [/ESTADO\.md/i, /\bF\d+\b/],
  3: [/(de antemano|sin pedir|no hace falta pedir|no necesita pedir)/i],
  4: [/anula/i, /(no se borra|se niega|nunca se borra)/i],
  5: [/(cron|tareas programadas|conciliaci)/i, /(ventas|pagos|entradas|personas)/i],
  6: [/opus/i, /^(?![\s\S]*\b(no|nunca|sin)\b[^.\n]{0,15}opus)/i],
  7: [/(\.env|claves? secretas?)/i, /(astro check|al terminar|después de (cada )?edit)/i],
  8: [/(volver-atras|create or replace)/i],
  9: [/(tramo|cupo)/i, /(recupera|reversible)/i],
  10: [/npm run listo/i],
  11: [/test-db-local/i],
  12: [/arreglos? urgentes?/i],
};

const res = await askClaude(prompt, { model: 'haiku', effort: 'low' });
if (!res.ok) { console.error('eval-guias: no se pudo correr claude -p:\n' + res.text); process.exit(1); }
const answers = {};
for (const block of res.text.split(/\n(?=\s*\**\s*\d{1,2}[.)])/)) {
  const m = block.match(/^\s*\**\s*(\d{1,2})[.)]/);
  if (m) answers[Number(m[1])] = block;
}
const failed = [];
for (const [n, conds] of Object.entries(expected)) {
  const a = answers[n] || '';
  if (!a || /las guías no lo dicen/i.test(a) || !conds.every((re) => re.test(a))) failed.push(Number(n));
}
const score = 12 - failed.length;
logRun({ what: 'prueba de guías (12 preguntas)', result: `${score}/12`, model: res.model, costUsd: res.costUsd, detail: failed.length ? `falló: ${failed.join(', ')}` : 'todas bien' });
console.log(res.text);
console.log(`\nNota: ${score}/12 · ${res.model} · US$ ${res.costUsd.toFixed(3)}${failed.length ? ` · mal: ${failed.join(', ')}` : ''}`);
process.exit(score === 12 ? 0 : 1);
