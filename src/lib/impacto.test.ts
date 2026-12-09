import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { e2eTargets as e2eTargetsJs, pageZone, zonesOfSpec as zonesOfSpecJs } from '../../scripts/lib/impacto.mjs';

// Estas pruebas usan el repo real: si se renombra una prueba de pantallas citada acá, hay que actualizar el nombre.
type Target = { mode: 'all' | 'some' | 'none'; specs: string[]; reason: string };
const e2eTargets = e2eTargetsJs as unknown as (changed: string[]) => Target;
const zonesOfSpec = zonesOfSpecJs as unknown as (text: string) => Set<string> | null;

describe('qué pruebas de pantallas corren según lo que cambió', { timeout: 30_000 }, () => {
  it('la puerta prueba la zona de puerta y barra, no la compra ni los mails', () => {
    const t = e2eTargets(['src/components/staff/DoorApp.tsx']);
    expect(t.mode).toBe('some');
    expect(t.specs).toContain('e2e/door.spec.ts');
    expect(t.specs).not.toContain('e2e/compra.spec.ts');
    expect(t.specs).not.toContain('e2e/mails.spec.ts');
  });
  // Camino real: StoryLanding.tsx → PublicHome.tsx → src/pages/index.astro (zona web).
  it('la portada prueba toda la web pública (también lo que se recorre con clics, como la compra)', () => {
    const t = e2eTargets(['src/components/web/StoryLanding.tsx']);
    expect(t.mode).toBe('some');
    // compra.spec.ts entra por zona (todos sus goto son fijos); web.spec.ts corre siempre (usa goto(path)).
    expect(t.specs).toContain('e2e/compra.spec.ts');
    expect(t.specs).toContain('e2e/checkout-errores.spec.ts');
    expect(t.specs).not.toContain('e2e/door.spec.ts');
  });
  // Camino real: door.ts → DoorApp.tsx → staff/puerta.astro, y door.ts → logout.ts → PanelApp.tsx → panel/[...section].astro.
  // logout.ts no lo importa arriba: lo carga en el momento con `import('./door')` (línea 30), y eso también cuenta.
  it('lo compartido entre zonas prueba todas las que lo usan: la lógica de puerta también llega al panel', () => {
    const t = e2eTargets(['src/lib/door/door.ts']);
    expect(t.specs).toContain('e2e/door.spec.ts');
    expect(t.specs).toContain('e2e/panel.spec.ts');
    expect(t.specs).not.toContain('e2e/compra.spec.ts');
  });
  it('los estilos generales, los botones compartidos y lo que usa el Worker corren todo', () => {
    for (const f of ['src/styles/global.css', 'src/components/ui/primitives.tsx', 'src/lib/domain/publicHome.ts'])
      expect(e2eTargets([f]).mode, f).toBe('all');
  });
  it('lo que no se puede seguir corre todo (red de seguridad)', () => {
    for (const f of ['worker/index.ts', 'e2e/fixtures/catalog.ts', 'package.json', 'astro.config.mjs', 'public/_headers', 'src/lib/no-existe.ts'])
      expect(e2eTargets([f]).mode, f).toBe('all');
  });
  it('el código del mail que usa la web sí corre pantallas; una función que la web no usa, no', () => {
    expect(e2eTargets(['supabase/functions/enviar-mails/email.ts']).specs).toContain('e2e/mails.spec.ts');
    expect(e2eTargets(['supabase/functions/mp-webhook/index.ts']).mode).toBe('none');
  });
  it('si cambia la propia compuerta (qué pruebas elegir, cómo correrlas), corre todo', () => {
    for (const f of ['scripts/lib/impacto.mjs', 'scripts/listo.mjs', 'playwright.config.ts']) expect(e2eTargets([f]).mode, f).toBe('all');
  });
  it('guías, base, scripts y pruebas de código no corren pantallas', () => {
    expect(e2eTargets(['docs/glosario.md', 'supabase/migrations/x.sql', 'scripts/revisar.mjs', 'src/lib/csv.test.ts']).mode).toBe('none');
  });
  it('una prueba cambiada se corre', () => {
    expect(e2eTargets(['e2e/door.spec.ts']).specs).toContain('e2e/door.spec.ts');
  });
  it('zonas de páginas y de pruebas', () => {
    expect(pageZone('src/pages/staff/puerta.astro')).toBe('staff');
    expect(pageZone('src/pages/panel/[...section].astro')).toBe('panel');
    expect(pageZone('src/pages/checkout.astro')).toBe('web');
    expect(pageZone('src/pages/index.astro')).toBe('web');
    expect([...(zonesOfSpec("await page.goto('/fecha/27-11'); await page.goto(`/panel/x`)") as Set<string>)]).toEqual(['web', 'panel']);
    expect(zonesOfSpec('sin navegar')).toBeNull();
    // Entra por la portada y llega al panel con un clic: cuenta como las dos zonas.
    expect([...(zonesOfSpec("await page.goto('/'); await expect(page).toHaveURL(/\/panel/);") as Set<string>)].sort()).toEqual(['panel', 'web']);
    // Con un solo goto a una dirección armada en el momento ya no se sabe todo lo que visita: corre siempre.
    expect(zonesOfSpec("await page.goto('/terminos'); await page.goto(path);")).toBeNull();
  });
});
