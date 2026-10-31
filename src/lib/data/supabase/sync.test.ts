import { describe, expect, it } from 'vitest';
import { mergeRows, nextDelay, AUDIT_LIMIT } from './store';

describe('sincronización incremental', () => {
  it('combina por clave primaria sin duplicar', () => {
    const merged = mergeRows('tickets', [{ id: 'a', status: 'valida' }, { id: 'b', status: 'valida' }], [{ id: 'b', status: 'usada' }, { id: 'c', status: 'valida' }]);
    expect(merged.map((r) => `${r.id}:${r.status}`).sort()).toEqual(['a:valida', 'b:usada', 'c:valida']);
  });
  it('usa claves compuestas donde corresponde', () => {
    const merged = mergeRows('roles', [{ userId: 'u', eventId: 'e', role: 'rrpp', active: true }], [{ userId: 'u', eventId: 'e', role: 'rrpp', active: false }, { userId: 'u', eventId: 'e', role: 'puerta', active: true }]);
    expect(merged).toHaveLength(2);
    expect(merged.find((r) => r.role === 'rrpp')!.active).toBe(false);
  });
  it('una orden que cambió de estado conserva sus ítems', () => {
    const merged = mergeRows('orders', [{ id: 'o', status: 'pendiente', items: [{ quantity: 2 }] }], [{ id: 'o', status: 'pagada' }]);
    expect(merged[0]).toMatchObject({ status: 'pagada', items: [{ quantity: 2 }] });
  });
  it('el historial queda ordenado y acotado', () => {
    const many = Array.from({ length: AUDIT_LIMIT + 50 }, (_, i) => ({ id: String(i + 1) }));
    const merged = mergeRows('audit', [], many);
    expect(merged).toHaveLength(AUDIT_LIMIT);
    expect(merged[0]!.id).toBe(String(AUDIT_LIMIT + 50));
  });
  it('consulta seguido con actividad y espacia sin actividad', () => {
    expect(nextDelay(0)).toBe(5000);
    expect(nextDelay(30)).toBe(15000);
    expect(nextDelay(100)).toBe(30000);
    expect(nextDelay(0, true)).toBe(60000); // con el canal en vivo, solo un control por minuto
  });
});
