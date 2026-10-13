import { describe, expect, it } from 'vitest';
import { describeAudit } from './auditText';

const db = { ticketTypes: [{ id: 'tt', name: 'General' }], batches: [{ id: 'b1', name: 'Preventa 1', ticketTypeId: 'tt' }], products: [], rules: [], profiles: [{ id: 'u', name: 'Tomás' }] } as any;

describe('historial en castellano', () => {
  it('cambios de precio con plata formateada', () => {
    const text = describeAudit({ entity: 'batches', action: 'update', entityId: 'b1', detail: JSON.stringify({ cambios: { price: [15000, 18000] } }) }, db);
    expect(text).toMatch(/^Cambió la tanda “Preventa 1” de General: precio: \$\s?15\.000 → \$\s?18\.000$/);
  });
  it('altas, bajas y estados', () => {
    expect(describeAudit({ entity: 'ticket_types', action: 'insert', detail: JSON.stringify({ nuevo: { name: 'VIP' } }) }, db)).toBe('Creó la entrada “VIP”');
    expect(describeAudit({ entity: 'blacklist', action: 'delete', detail: JSON.stringify({ borrado: { dni: '30111222', name: 'Juan' } }) }, db)).toBe('Borró el bloqueo del DNI 30111222 (Juan)');
    expect(describeAudit({ entity: 'events', action: 'update', detail: JSON.stringify({ cambios: { status: ['borrador', 'en_venta'] } }) }, db)).toBe('Cambió los datos del evento: estado: borrador → en venta');
    expect(describeAudit({ entity: 'event_roles', action: 'insert', detail: JSON.stringify({ nuevo: { user_id: 'u', role: 'owner' } }) }, db)).toBe('Creó el acceso de owner de Tomás');
  });
  it('texto viejo se muestra tal cual', () => {
    expect(describeAudit({ entity: 'x', action: 'y', detail: 'Editó algo' }, db)).toBe('Editó algo');
  });
});
