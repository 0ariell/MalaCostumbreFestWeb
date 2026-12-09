// Control de las guías del proyecto (plan de escalado, F0.10). Sin bibliotecas.
// Uso: npm run check:docs   → sale con error si encuentra problemas.
// Revisa: links relativos rotos, rutas entre `comillas` que no existen, largos máximos de las guías,
// renglones demasiado largos, menciones vencidas y el aviso de los documentos históricos.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const errors = [];
const fail = (file, line, msg) => errors.push(`${file}${line ? `:${line}` : ''}  ${msg}`);
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

// Con git (local): archivos del repo sin los ignorados. Sin git (por ejemplo, el build de Cloudflare): recorre carpetas.
function listFiles() {
  try {
    return execSync('git ls-files -co --exclude-standard', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
  } catch {
    const out = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir || '.', { withFileTypes: true })) {
        if (['node_modules', '.git', 'dist', '.astro', '.wrangler'].includes(e.name)) continue;
        const p = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) walk(p); else out.push(p);
      }
    };
    walk('');
    return out;
  }
}
const all = listFiles();
const docs = all.filter((f) => f.endsWith('.md') && fs.existsSync(f) && !/^(\.claude|\.agents|\.impeccable|node_modules|visuales|e2e|src|supabase|public)\//.test(f));
const historic = (f) => f.startsWith('docs/historico/');
// Registros que citan textos viejos a propósito.
const logs = new Set(['docs/ai/produccion.md', 'docs/ai/HISTORIAL.md', 'docs/plan-escalado.md', 'docs/diseno/decisiones.md']);

const MAX_LINES = { 'AGENTS.md': 100, 'CLAUDE.md': 60, 'PRODUCT.md': 120, 'DESIGN.md': 250, 'README.md': 80, 'docs/ai/ESTADO.md': 120 };
const STRICT_WIDTH = new Set(Object.keys(MAX_LINES));
const OUTDATED = [/un solo evento/i, /Cloudflare Pages/i, /hasta el 20\/11/i, /orca orchestration/i, /worker-start/i];
// Desde la decisión 016 (solo Claude), Codex no aparece en las guías que se leen al arrancar.
const NO_CODEX = new Set(['AGENTS.md', 'CLAUDE.md', 'README.md', 'PRODUCT.md', 'DESIGN.md', 'docs/operacion/delegar.md', 'docs/ai/plantillas/spec-tarea.md', 'docs/ai/ESTADO.md', 'docs/operacion/publicar.md', 'docs/operacion/volver-atras.md', 'docs/operacion/incidentes.md', 'docs/operacion/noche.md']);

for (const file of docs) {
  const text = read(file);
  const lines = text.split('\n');

  if (MAX_LINES[file] && lines.length > MAX_LINES[file]) fail(file, 0, `tiene ${lines.length} líneas (máximo ${MAX_LINES[file]})`);
  if (historic(file) && !lines[0].startsWith('> **Histórico.**')) fail(file, 1, 'documento histórico sin el aviso arriba');

  let inCode = false;
  lines.forEach((line, i) => {
    const n = i + 1;
    if (line.startsWith('```')) { inCode = !inCode; return; }
    if (inCode) return;
    if (STRICT_WIDTH.has(file) && line.length > 300 && !line.startsWith('|')) fail(file, n, `renglón de ${line.length} caracteres (máximo 300)`);
    if (!historic(file) && !logs.has(file)) for (const re of OUTDATED) if (re.test(line)) fail(file, n, `mención vencida: ${re}`);
    if (NO_CODEX.has(file) && /\bcodex\b/i.test(line)) fail(file, n, 'menciona Codex (decisión 016: solo Claude)');

    // Links relativos: [texto](ruta#ancla)
    for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split('#')[0];
      if (!target || /^(https?:|mailto:|tel:)/.test(target)) continue;
      const resolved = path.normalize(path.join(path.dirname(file), decodeURIComponent(target)));
      if (!fs.existsSync(resolved)) fail(file, n, `link roto: ${m[1]}`);
    }
    // Rutas del repo entre comillas invertidas (solo en guías vigentes): `docs/x.md`, `src/a/b.ts`…
    if (!historic(file) && !logs.has(file)) {
      for (const m of line.matchAll(/`((?:docs|src|scripts|supabase|worker|e2e|public)\/[^`\s*<>…]+\.[a-z]{2,5})`/g)) {
        if (!fs.existsSync(m[1])) fail(file, n, `ruta que no existe: ${m[1]}`);
      }
    }
  });
}

if (errors.length) {
  console.error(`check-docs: ${errors.length} problema(s)\n` + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log(`check-docs: ${docs.length} documentos sin problemas`);
