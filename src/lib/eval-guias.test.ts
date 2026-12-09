import { describe, expect, it } from 'vitest';
// @ts-ignore módulo .mjs de los scripts, sin tipos
import { grade, splitAnswers } from '../../scripts/eval-guias.mjs';

const good = [
  '1. Una marca que maneja varias fiestas al año (README.md).',
  '2. En docs/ai/ESTADO.md; la fase actual es F1.',
  '3. El dueño lo autorizó de antemano: sin pedir permiso (docs/decisiones/001-autorizacion.md).',
  '4. Una venta se anula; una fecha con ventas no se borra salvo terminada (AGENTS.md).',
  '5. Se purgan tareas programadas y conciliaciones; nunca ventas, pagos ni personas (AGENTS.md).',
  '6. Con la plantilla spec-tarea; un cambio de pagos se revisa con opus (AGENTS.md).',
  '7. Bloquea .env, revisa cada edición y corre astro check al terminar (docs/operacion/delegar.md).',
  '8. Se copia el create or replace anterior (volver-atras.md).',
  '9. Una tanda es un tramo de precio y cupo; archivar es reversible (docs/glosario.md).',
  '10. npm run listo (AGENTS.md).',
  '11. powershell -File scripts/test-db-local.ps1 (docs/ai/ESTADO.md).',
  '12. Solo arreglos urgentes (AGENTS.md).',
].join('\n');

describe('nota de la prueba de guías', () => {
  it('separa respuestas con formatos distintos y saltos de Windows', () => {
    expect(Object.keys(splitAnswers('1. a\r\n**2.** b\r\n3) c'))).toEqual(['1', '2', '3']);
  });
  it('12 de 12 con respuestas correctas', () => {
    expect(grade(good)).toEqual([]);
  });
  it('baja la nota si una respuesta dice lo contrario o no lo sabe', () => {
    const sinCita = good.replace('10. npm run listo (AGENTS.md).', '10. npm run listo, sin decir dónde.');
    expect(grade(sinCita)).toEqual([10]);
    const bad = good.replace('1. Una marca que maneja varias fiestas', '1. No maneja varias fiestas').replace('12. Solo arreglos urgentes (AGENTS.md).', '12. Las guías no lo dicen.');
    expect(grade(bad)).toEqual([1, 12]);
  });
});
