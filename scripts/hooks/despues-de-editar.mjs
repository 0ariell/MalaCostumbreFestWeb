// Traba automática (lámina 7): después de cada edición de Claude, un control rápido del archivo tocado.
//  - .ts/.tsx/.js/.mjs: que el código se pueda leer (esbuild, medio segundo). Los tipos los revisa al-terminar.mjs.
//  - .md: control de las guías (links, largos, menciones vencidas).
// Si encuentra un problema sale con código 2: Claude lo ve y lo corrige en el momento.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
const file = input?.tool_input?.file_path;
if (typeof file !== 'string' || !existsSync(file)) process.exit(0);
const root = process.cwd();
const bin = (name) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);

function run(cmd, args) {
  try { execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', shell: process.platform === 'win32' }); return null; }
  catch (e) {
    const out = `${e.stdout || ''}${e.stderr || ''}`.trim().split('\n');
    const end = out.findIndex((l) => l.includes('node:child_process'));   // corta la traza interna de node
    return out.slice(0, end > 0 ? end : 25).join('\n').trim();
  }
}

let problem = null;
if (/\.(tsx?|m?js)$/.test(file) && existsSync(bin('esbuild'))) {
  problem = run(bin('esbuild'), [file, '--log-level=error', '--outfile=' + (process.platform === 'win32' ? 'NUL' : '/dev/null')]);
} else if (file.endsWith('.md') && existsSync(path.join(root, 'scripts', 'check-docs.mjs'))) {
  problem = run(process.execPath, [path.join(root, 'scripts', 'check-docs.mjs')]);
}
if (problem) { process.stderr.write(`Control después de editar ${path.basename(file)}:\n${problem}\n`); process.exit(2); }
process.exit(0);
