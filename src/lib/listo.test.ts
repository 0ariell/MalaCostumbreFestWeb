import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { stepsFor as stepsForJs } from '../../scripts/listo.mjs';

type Step = { name: string; skip: unknown };
const stepsFor = stepsForJs as unknown as (o: { changed: string[]; args?: string[] }) => Step[];

const skipped = (changed: string[], args: string[] = []) =>
  Object.fromEntries(stepsFor({ changed, args }).map((s: Step) => [s.name, Boolean(s.skip)]));

describe('npm run listo: qué controles corren', () => {
  it('siempre corre pruebas, guías, build y pantallas, en ese orden', () => {
    const names = stepsFor({ changed: ['README.md'] }).map((s: Step) => s.name);
    expect(names).toEqual(['Pruebas del código', 'Control de las guías', 'Tipos y build', 'Pruebas de la base', 'Pruebas de pantallas', 'Revisión en paralelo']);
    const s = skipped(['README.md']);
    expect(s['Pruebas del código'] || s['Control de las guías'] || s['Tipos y build'] || s['Pruebas de pantallas']).toBe(false);
  });
  it('la base solo si cambió supabase/', () => {
    expect(skipped(['README.md'])['Pruebas de la base']).toBe(true);
    expect(skipped(['supabase/migrations/x.sql'])['Pruebas de la base']).toBe(false);
  });
  it('la revisión en paralelo si toca plata, permisos, base, pagos o las trabas', () => {
    expect(skipped(['docs/glosario.md'])['Revisión en paralelo']).toBe(true);
    for (const f of ['supabase/x.sql', 'src/lib/data/auth.ts', '.claude/settings.json', 'scripts/hooks/secretos.mjs', 'scripts/lib/claude.mjs', 'scripts/revisar.mjs', 'public/_headers'])
      expect(skipped([f])['Revisión en paralelo'], f).toBe(false);
  });
  it('--sin-e2e saltea solo las pantallas', () => {
    expect(skipped(['README.md'], ['--sin-e2e'])['Pruebas de pantallas']).toBe(true);
  });
  it('si git falla, corta con error en vez de dar verde', () => {
    const r = spawnSync(process.execPath, ['scripts/listo.mjs'], { encoding: 'utf8', env: { ...process.env, MC_LISTO_BASE: 'no-existe-esta-base' } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('NO ESTÁ LISTO');
  }, 60_000);
});
