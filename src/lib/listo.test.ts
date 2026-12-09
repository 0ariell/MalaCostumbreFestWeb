import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { stepsFor as stepsForJs } from '../../scripts/listo.mjs';

type Step = { name: string; skip: unknown; cmd: string };
const stepsFor = stepsForJs as unknown as (o: { changed: string[]; args?: string[] }) => Step[];

const skipped = (changed: string[], args: string[] = []) =>
  Object.fromEntries(stepsFor({ changed, args }).map((s: Step) => [s.name, Boolean(s.skip)]));

describe('npm run listo: qué controles corren', { timeout: 30_000 }, () => {
  it('siempre corre pruebas, guías y build; pantallas si el cambio llega a la web', () => {
    const names = stepsFor({ changed: ['README.md'] }).map((s: Step) => s.name);
    expect(names).toEqual(['Pruebas del código', 'Control de las guías', 'Tipos y build', 'Pruebas de la base', 'Pruebas de pantallas', 'Revisión en paralelo']);
    const s = skipped(['README.md']);
    expect(s['Pruebas del código'] || s['Control de las guías'] || s['Tipos y build']).toBe(false);
    expect(s['Pruebas de pantallas']).toBe(true);
    expect(skipped(['src/components/web/StoryLanding.tsx'])['Pruebas de pantallas']).toBe(false);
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
    expect(skipped(['src/components/web/StoryLanding.tsx'], ['--sin-e2e'])['Pruebas de pantallas']).toBe(true);
  });
  it('pantallas: solo las pruebas de lo tocado, y todas con --completo', () => {
    const e2e = (changed: string[], args: string[] = []) => stepsFor({ changed, args }).find((s) => s.name === 'Pruebas de pantallas')!.cmd;
    expect(e2e(['src/components/staff/DoorApp.tsx'])).toContain('e2e/door.spec.ts');
    expect(e2e(['src/components/staff/DoorApp.tsx'])).not.toContain('e2e/compra.spec.ts');
    expect(e2e(['src/components/staff/DoorApp.tsx'], ['--completo'])).not.toContain('.spec.ts');
  });
  it('--completo corre todo aunque la rama no tenga cambios', () => {
    const r = spawnSync(process.execPath, ['scripts/listo.mjs', '--completo'], { encoding: 'utf8', env: { ...process.env, MC_LISTO_BASE: 'HEAD', MC_LISTO_SOLO_PLAN: '1' } });
    expect(r.stdout).not.toContain('no hay cambios');
    expect(r.stdout).toContain('▶ Pruebas de pantallas');
  }, 60_000);
  it('si git falla, corta con error en vez de dar verde', () => {
    const r = spawnSync(process.execPath, ['scripts/listo.mjs'], { encoding: 'utf8', env: { ...process.env, MC_LISTO_BASE: 'no-existe-esta-base' } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('NO ESTÁ LISTO');
  }, 60_000);
});
