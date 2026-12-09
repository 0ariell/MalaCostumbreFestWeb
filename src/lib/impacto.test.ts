import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { e2eTargets as e2eTargetsJs, routeOf, routesOfSpec } from '../../scripts/lib/impacto.mjs';

type Target = { mode: 'all' | 'some' | 'none'; specs: string[]; reason: string };
const e2eTargets = e2eTargetsJs as unknown as (changed: string[]) => Target;

describe('qué pruebas de pantallas corren según lo que cambió', () => {
  it('la puerta prueba la puerta, no la compra', () => {
    const t = e2eTargets(['src/components/staff/DoorApp.tsx']);
    expect(t.mode).toBe('some');
    expect(t.specs).toContain('e2e/door.spec.ts');
    expect(t.specs).not.toContain('e2e/compra.spec.ts');
    expect(t.specs).not.toContain('e2e/mails.spec.ts');
  });
  it('la portada prueba la portada, no la puerta', () => {
    const t = e2eTargets(['src/components/web/StoryLanding.tsx']);
    expect(t.mode).toBe('some');
    expect(t.specs).toContain('e2e/web.spec.ts');
    expect(t.specs).not.toContain('e2e/door.spec.ts');
  });
  it('algo compartido llega a varias zonas: la lógica de puerta también prueba el panel de barra', () => {
    const t = e2eTargets(['src/lib/door/door.ts']);
    expect(t.specs).toContain('e2e/door.spec.ts');
    expect(t.specs).toContain('e2e/control-barra.spec.ts');
  });
  it('los estilos generales corren todo', () => {
    expect(e2eTargets(['src/styles/global.css']).mode).toBe('all');
  });
  it('lo que no se puede seguir corre todo (red de seguridad)', () => {
    for (const f of ['worker/index.ts', 'e2e/fixtures/catalog.ts', 'package.json', 'astro.config.mjs', 'public/_headers', 'src/lib/no-existe.ts'])
      expect(e2eTargets([f]).mode, f).toBe('all');
  });
  it('guías, base y scripts no corren pantallas', () => {
    expect(e2eTargets(['docs/glosario.md', 'supabase/migrations/x.sql', 'scripts/revisar.mjs', 'src/lib/csv.test.ts']).mode).toBe('none');
  });
  it('una prueba cambiada se corre', () => {
    expect(e2eTargets(['e2e/door.spec.ts']).specs).toContain('e2e/door.spec.ts');
  });
  it('direcciones de páginas y de pruebas', () => {
    expect(routeOf('src/pages/staff/puerta.astro')).toBe('staff');
    expect(routeOf('src/pages/index.astro')).toBe('');
    expect(routeOf('src/pages/panel/[...section].astro')).toBe('panel');
    expect([...(routesOfSpec("await page.goto('/fecha/27-11'); await page.goto(`/checkout?x`)") as Set<string>)]).toEqual(['', 'checkout']);
    expect(routesOfSpec('sin goto')).toBeNull();
  });
});
