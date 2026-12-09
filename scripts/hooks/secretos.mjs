// Traba automática (lámina 7, "harness"): antes de que Claude use una herramienta, bloquea cualquier intento de leer,
// editar o mostrar archivos con claves secretas. Regla 3 de AGENTS.md, ahora con candado y no solo de palabra.
// Claude Code le pasa por stdin un JSON con tool_name y tool_input. Salir con código 2 bloquea la herramienta.
import { readFileSync } from 'node:fs';
import { blockReason } from './regla-secretos.mjs';

let input = {};
// Si la entrada no se puede leer, frena (falla cerrada): mejor un aviso de más que una clave a la vista.
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.stderr.write('Traba de claves: no se pudo leer la herramienta a usar; frenado por las dudas.\n'); process.exit(2); }
const reason = blockReason(input);
if (reason) { process.stderr.write(`${reason}\n`); process.exit(2); }
process.exit(0);
