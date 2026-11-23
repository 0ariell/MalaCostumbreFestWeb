import { describe, expect, it } from 'vitest';
import { can, homeFor, ROLE_LABEL, ROLE_PERMISSIONS } from './permissions';
import { GUEST_SCOPE_INFO, GUEST_SCOPES, isGuestScope, parseGuestBuyers, parseGuestList, parseGuestView, toggleScope } from './guest';

describe('rol invitado: permisos', () => {
  it('solo mira: no tiene ningún permiso de operar', () => {
    expect(ROLE_PERMISSIONS.invitado).toEqual(['guest.view']);
    for (const p of ['panel.access', 'sales.view_all', 'sales.view_own', 'buyers.view', 'buyers.manage', 'config.edit', 'users.manage', 'door.scan', 'bar.charge', 'audit.view'] as const)
      expect(can(['invitado'], p)).toBe(false);
    expect(can(['invitado'], 'guest.view')).toBe(true);
  });
  it('va al panel y se llama Invitado', () => {
    expect(homeFor(['invitado'])).toBe('/panel');
    expect(homeFor(['cliente', 'invitado'])).toBe('/panel');
    expect(ROLE_LABEL.invitado).toBe('Invitado');
  });
  it('ningún otro rol tiene la vista del invitado', () => {
    for (const role of ['owner', 'organizador', 'rrpp', 'puerta', 'barra', 'cliente'] as const) expect(can([role], 'guest.view')).toBe(false);
  });
});

describe('interruptores del invitado', () => {
  it('son 4, y compradores es el delicado', () => {
    expect(GUEST_SCOPES).toEqual(['ventas', 'ingreso', 'barra', 'compradores']);
    expect(GUEST_SCOPES.filter((s) => GUEST_SCOPE_INFO[s].sensitive)).toEqual(['compradores']);
    expect(isGuestScope('ventas')).toBe(true);
    expect(isGuestScope('todo')).toBe(false);
  });
  it('prender y apagar deja la lista sin repetidos y en orden fijo', () => {
    expect(toggleScope([], 'compradores', true)).toEqual(['compradores']);
    expect(toggleScope(['compradores'], 'ventas', true)).toEqual(['ventas', 'compradores']);
    expect(toggleScope(['ventas', 'compradores'], 'ventas', true)).toEqual(['ventas', 'compradores']);
    expect(toggleScope(['ventas', 'barra'], 'ventas', false)).toEqual(['barra']);
    expect(toggleScope([], 'barra', false)).toEqual([]);
  });
});

describe('lectura de lo que devuelve la base', () => {
  it('sin interruptores solo trae la fecha', () => {
    const v = parseGuestView({ event: { id: 'e', name: 'Mala', starts_at: '2026-11-28T04:15:00Z', venue: 'Sucht', status: 'en_venta', capacity: 400 }, scopes: [] });
    expect(v.scopes).toEqual([]);
    expect(v.sales).toBeUndefined();
    expect(v.door).toBeUndefined();
    expect(v.bar).toBeUndefined();
    expect(v.event.name).toBe('Mala');
  });
  it('ignora interruptores desconocidos y lee los bloques', () => {
    const v = parseGuestView({
      event: {}, scopes: ['ventas', 'raro'],
      ventas: { recaudado: 1000, vendidas: 3, cupo: 10, compras: 2, por_dia: [{ t: 'x', monto: 1000, cantidad: 2 }], por_tipo: [{ nombre: 'General', cantidad: 3, monto: 1000, personas: 3, vip: false }], por_publica: [] },
      ingreso: { adentro: 2, vendidas: 3, por_hora: [{ t: 'h', entraron: 2, rechazos: 1 }], por_puesto: [] },
      barra: { total: 500, efectivo: 200, por_producto: [{ nombre: 'Fernet', cantidad: 2, monto: 500 }] },
    });
    expect(v.scopes).toEqual(['ventas']);
    expect(v.sales).toMatchObject({ gross: 1000, sold: 3, quota: 10, orders: 2 });
    expect(v.sales!.byType[0]).toMatchObject({ name: 'General', count: 3, people: 3 });
    expect(v.door).toMatchObject({ inside: 2, sold: 3 });
    expect(v.door!.byHour[0]).toEqual({ t: 'h', ok: 2, rejected: 1 });
    expect(v.bar).toMatchObject({ total: 500, cash: 200 });
    expect(v.bar!.byProduct[0]).toMatchObject({ name: 'Fernet', count: 2, amount: 500 });
  });
  it('compradores y lista del dueño', () => {
    const b = parseGuestBuyers({ total: 1, rows: [{ id: 'o', code: 'MC-1', name: 'Ana', dni: '40111222', email: 'a@b.c', phone: null, at: 'x', entradas: 2, tipos: 'General' }] });
    expect(b.total).toBe(1);
    expect(b.rows[0]).toMatchObject({ name: 'Ana', dni: '40111222', phone: '', tickets: 2 });
    expect(parseGuestBuyers(null)).toEqual({ total: 0, rows: [] });
    const l = parseGuestList([{ user_id: 'u', name: 'Inv', email: 'i@x', active: true, scopes: ['barra', 'ventas'], updated_at: null }]);
    expect(l[0]).toMatchObject({ userId: 'u', active: true, scopes: ['ventas', 'barra'] });
  });
});
