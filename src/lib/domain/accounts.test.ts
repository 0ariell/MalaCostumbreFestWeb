import { describe, expect, it } from 'vitest';
import { blockerText, parseDeletable, sameText } from './accounts';

describe('borrar cuentas', () => {
  it('solo se puede borrar si la base dice que sí y no hay motivos', () => {
    expect(parseDeletable({ deletable: true, reasons: [] })).toEqual({ deletable: true, reasons: [] });
    expect(parseDeletable({ deletable: true, reasons: [{ code: 'caja', text: 'Tiene una caja de barra abierta.' }] }).deletable).toBe(false);
    expect(parseDeletable(null)).toEqual({ deletable: false, reasons: [] });
  });
  it('explica los motivos al dueño y a la persona', () => {
    const reasons = [{ code: 'entradas', text: 'Tiene entradas para una fecha que todavía no pasó.' }, { code: 'raro', text: 'Otro motivo.' }];
    expect(blockerText(reasons)).toBe('Tiene entradas para una fecha que todavía no pasó. Otro motivo.');
    expect(blockerText(reasons, true)).toMatch(/^Tenés entradas para una fecha que todavía no pasó\..*Otro motivo\.$/);
  });
  it('compara el texto de confirmación sin mayúsculas ni espacios de más', () => {
    expect(sameText('  Juana   Pérez ', 'juana pérez')).toBe(true);
    expect(sameText('juana@x.com', 'juana@y.com')).toBe(false);
  });
});
