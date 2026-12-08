// Traba automática (lámina 7, "harness"): antes de que Claude use una herramienta, bloquea cualquier intento de leer,
// editar o mostrar archivos con claves secretas. Regla 3 de AGENTS.md, ahora con candado y no solo de palabra.
// Claude Code le pasa por stdin un JSON con tool_name y tool_input. Salir con código 2 bloquea la herramienta.
import { readFileSync } from 'node:fs';
import { blockReason } from './regla-secretos.mjs';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
const reason = blockReason(input);
if (reason) { process.stderr.write(`${reason}\n`); process.exit(2); }
process.exit(0);
