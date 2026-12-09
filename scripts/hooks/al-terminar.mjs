// Traba automática (lámina 7): cuando Claude da por terminado un turno, si quedó código sin revisar en la carpeta,
// corre el chequeo de tipos (astro check). Si falla, Claude no puede cerrar el turno hasta corregirlo.
// No repite: si ya se está corrigiendo por este mismo control (stop_hook_active), deja terminar.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
if (input.stop_hook_active) process.exit(0);
// Un ayudante de solo lectura (revisión, prueba de guías) no edita nada: no se lo frena al terminar.
if (process.env.MC_AYUDANTE === '1') process.exit(0);
const root = process.cwd();
const sh = (cmd) => { try { return execFileSync(cmd, { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };

const changed = (sh('git diff --name-only HEAD') + sh('git ls-files --others --exclude-standard')).split('\n')
  .filter((f) => /^src\/.*\.(tsx?|astro)$|^worker\/.*\.ts$/.test(f.trim()));
const astro = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'astro.cmd' : 'astro');
if (!changed.length) process.exit(0);
if (!existsSync(astro)) { process.stderr.write('Aviso: no se pudo revisar los tipos (falta node_modules/.bin/astro; corré npm install).\n'); process.exit(0); }

try {
  execFileSync(astro, ['check'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', shell: process.platform === 'win32', timeout: 240_000 });
  process.exit(0);
} catch (e) {
  const out = `${e.stdout || ''}${e.stderr || ''}`.split('\n').filter((l) => /error|Error/.test(l)).slice(0, 20).join('\n');
  process.stderr.write(`astro check encontró errores en el código que quedó cambiado:\n${out}\nCorregilos antes de terminar.\n`);
  process.exit(2);
}
