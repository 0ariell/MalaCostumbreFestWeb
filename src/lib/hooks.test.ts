import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    for (const c of ['cat .env', 'type .env.local', 'grep KEY .dev.vars', 'echo $SUPABASE_SERVICE_ROLE_KEY', 'Get-Content .env', 'cat .env*', 'cat .env.*', 'Get-Content .env*', 'cat ./.env?']) expect(bash(c)).toBeTruthy();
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

// @ts-ignore módulo .mjs de los scripts, sin tipos
import { reviewPasses, verdictOf } from '../../scripts/lib/claude.mjs';

describe('veredicto de los revisores', () => {
  it('lo lee con o sin formato', () => {
    expect(verdictOf('bla\nVEREDICTO: OK')).toBe('OK');
    expect(verdictOf('bla\n**VEREDICTO: OK.**')).toBe('OK');
    expect(verdictOf('bla\n`VEREDICTO: BLOQUEA`\n')).toBe('BLOQUEA');
    expect(verdictOf('sin veredicto')).toBe('SIN VEREDICTO');
  });
  it('la revisión pasa solo si los tres dicen OK', () => {
    expect(reviewPasses([{ ok: true, verdict: 'OK' }, { ok: true, verdict: 'OK' }])).toBe(true);
    expect(reviewPasses([{ ok: true, verdict: 'OK' }, { ok: true, verdict: 'BLOQUEA' }])).toBe(false);
    expect(reviewPasses([{ ok: false, verdict: 'OK' }])).toBe(false);
    expect(reviewPasses([{ ok: true, verdict: 'SIN VEREDICTO' }])).toBe(false);
    expect(reviewPasses([])).toBe(false);
  });
});

const runHook = (script: string, input: string) => spawnSync(process.execPath, [join('scripts', 'hooks', script)], { input, encoding: 'utf8' }).status;

describe('los scripts de las trabas frenan de verdad (código de salida 2)', () => {
  it('secretos: frena .env, deja pasar lo normal y frena una entrada rota', () => {
    expect(runHook('secretos.mjs', JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '.env' } }))).toBe(2);
    expect(runHook('secretos.mjs', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm test' } }))).toBe(0);
    expect(runHook('secretos.mjs', '{esto no es json')).toBe(2);
  });
  it('después de editar: frena un archivo de código roto y deja pasar uno sano', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-hook-'));
    const roto = join(dir, 'roto.ts'); writeFileSync(roto, 'const a = ;\n');
    const sano = join(dir, 'sano.ts'); writeFileSync(sano, 'export const a = 1;\n');
    expect(runHook('despues-de-editar.mjs', JSON.stringify({ tool_input: { file_path: roto } }))).toBe(2);
    expect(runHook('despues-de-editar.mjs', JSON.stringify({ tool_input: { file_path: sano } }))).toBe(0);
  }, 30_000);
  it('al terminar: si ya está corrigiendo por este control, deja cerrar (no entra en bucle)', () => {
    expect(runHook('al-terminar.mjs', JSON.stringify({ stop_hook_active: true }))).toBe(0);
  });
});

describe('los ayudantes de solo lectura no quedan frenados por la traba del director', () => {
  it('al terminar: con MC_AYUDANTE=1 sale sin revisar', () => {
    const r = spawnSync(process.execPath, [join('scripts', 'hooks', 'al-terminar.mjs')], { input: '{}', encoding: 'utf8', env: { ...process.env, MC_AYUDANTE: '1' } });
    expect(r.status).toBe(0);
  });
});
