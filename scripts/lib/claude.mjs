// Ayudantes de Claude sin interfaz (claude -p), siempre de solo lectura, y el registro de cada corrida (lámina 8).
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

/** Corre `claude -p` con herramientas de solo lectura y devuelve { text, costUsd, model, ok }. */
export function askClaude(prompt, { model = 'sonnet', effort = 'medium', timeoutMs = 15 * 60_000 } = {}) {
  return new Promise((resolve) => {
    // Solo lectura y sin herramientas externas (--strict-mcp-config sin servidores = ninguno conectado).
    const args = ['-p', '--model', model, '--effort', effort, '--tools', 'Read,Grep,Glob', '--strict-mcp-config', '--permission-mode', 'default', '--output-format', 'json'];
    // MC_AYUDANTE: las trabas del director (al terminar) no aplican a un ayudante que solo lee y contesta.
    const child = spawn('claude', args, { shell: process.platform === 'win32', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, MC_AYUDANTE: '1' } });
    let out = '', err = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        const models = Object.keys(j.modelUsage || {});
        resolve({ ok: !j.is_error, text: String(j.result ?? ''), costUsd: Number(j.total_cost_usd || 0), model: models.join('+') || model });
      } catch {
        resolve({ ok: false, text: (err || out).slice(0, 2000), costUsd: 0, model });
      }
    });
    child.stdin.end(prompt);
  });
}

/** Lee el veredicto de la última línea que lo diga, sin importar negritas, comillas o punto final. */
export function verdictOf(text) {
  const lines = String(text).split('\n').map((l) => l.replace(/[*`_.]/g, '').trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^VEREDICTO:\s*(OK|BLOQUEA)\b/i);
    if (m) return m[1].toUpperCase();
  }
  return 'SIN VEREDICTO';
}

/** La revisión pasa solo si TODOS los revisores corrieron y dijeron OK. */
export const reviewPasses = (results) => results.length > 0 && results.every((r) => r.ok && r.verdict === 'OK');

/** Agrega una fila al registro de corridas (docs/ai/evals/registro.md). */
export function logRun({ what, result, model, costUsd, detail = '' }) {
  const file = 'docs/ai/evals/registro.md';
  if (!existsSync('docs/ai/evals')) mkdirSync('docs/ai/evals', { recursive: true });
  if (!existsSync(file)) writeFileSync(file, '# Registro de corridas de IA\n\nCada revisión y cada prueba de guías queda anotada: qué, resultado, modelo y costo. Lo más nuevo abajo.\n\n| Fecha | Qué | Resultado | Modelo | Costo (USD) | Detalle |\n|---|---|---|---|---|---|\n');
  const date = new Date().toISOString().slice(0, 16).replace('T', ' ');
  appendFileSync(file, `| ${date} | ${what} | ${result} | ${model} | ${costUsd.toFixed(3)} | ${detail.replace(/\|/g, '/').slice(0, 160)} |\n`);
}
