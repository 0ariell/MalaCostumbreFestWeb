import { describe, expect, it } from 'vitest';
import { blockReason } from '../../scripts/hooks/regla-secretos.mjs';

const read = (file_path: string) => blockReason({ tool_name: 'Read', tool_input: { file_path } });
const bash = (command: string) => blockReason({ tool_name: 'Bash', tool_input: { command } });

describe('traba de claves secretas (hooks de Claude)', () => {
  it('bloquea archivos de claves', () => {
    for (const f of ['.env', 'D:/x/.env.local', '.env.production', '.dev.vars', 'certs/server.pem', 'credentials.json']) expect(read(f)).toBeTruthy();
  });
  it('deja pasar el resto, incluido el ejemplo', () => {
    for (const f of ['.env.example', 'src/config/env.ts', 'docs/operacion/publicar.md', 'environment.md']) expect(read(f)).toBeNull();
  });
  it('bloquea comandos que muestran claves', () => {
    for (const c of ['cat .env', 'type .env.local', 'grep KEY .dev.vars', 'echo $SUPABASE_SERVICE_ROLE_KEY', 'Get-Content .env']) expect(bash(c)).toBeTruthy();
  });
  it('bloquea buscar o listar archivos de claves (Grep y Glob)', () => {
    expect(blockReason({ tool_name: 'Grep', tool_input: { pattern: 'KEY', path: '.env' } })).toBeTruthy();
    expect(blockReason({ tool_name: 'Grep', tool_input: { pattern: 'KEY', glob: '.env*' } })).toBeTruthy();
    expect(blockReason({ tool_name: 'Glob', tool_input: { pattern: '**/.env*' } })).toBeTruthy();
    expect(blockReason({ tool_name: 'Grep', tool_input: { pattern: 'env', path: 'src' } })).toBeNull();
    expect(blockReason({ tool_name: 'Glob', tool_input: { pattern: 'src/**/*.ts' } })).toBeNull();
  });
  it('no molesta a los comandos normales', () => {
    for (const c of ['npm test', 'git status', 'cat .env.example', 'node scripts/check-docs.mjs', 'grep -rn environment src']) expect(bash(c)).toBeNull();
  });
});
