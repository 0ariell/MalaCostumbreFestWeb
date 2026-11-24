import { describe, expect, it } from 'vitest';
import { can, homeFor, ROLE_LABEL, ROLE_PERMISSIONS } from './permissions';
import {
  detailBlocked, detailsOf, GUEST_DETAIL_INFO, GUEST_DETAILS, GUEST_SCOPES, isGuestDetail, isGuestScope,
  guestSummary, parseGuestBuyers, parseGuestList, parseGuestState, parseGuestView, toggleAccess, toggleScope,
} from './guest';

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
  it('son 4 bloques y 11 detalles; los datos personales son los de compradores', () => {
    expect(GUEST_SCOPES).toEqual(['ventas', 'ingreso', 'barra', 'compradores']);
    expect(GUEST_DETAILS).toHaveLength(11);
    expect(GUEST_DETAILS.filter((d) => GUEST_DETAIL_INFO[d].personal)).toEqual(['comp_nombre', 'comp_dni', 'comp_mail', 'comp_tel']);
    expect(detailsOf('barra')).toEqual(['barra_plata', 'barra_pagos', 'barra_productos', 'barra_detalle']);
    expect(isGuestScope('ventas')).toBe(true);
    expect(isGuestScope('todo')).toBe(false);
    expect(isGuestDetail('comp_dni')).toBe(true);
    expect(isGuestDetail('ventas')).toBe(false);
  });
  it('prender y apagar deja la lista sin repetidos y en orden fijo', () => {
    expect(toggleScope([], 'compradores', true)).toEqual(['compradores']);
    expect(toggleScope(['compradores'], 'ventas', true)).toEqual(['ventas', 'compradores']);
    expect(toggleScope(['ventas', 'compradores'], 'ventas', true)).toEqual(['ventas', 'compradores']);
    expect(toggleScope(['ventas', 'barra'], 'ventas', false)).toEqual(['barra']);
    expect(toggleScope([], 'barra', false)).toEqual([]);
  });
  it('apagar un bloque apaga sus detalles; apagar la plata de la barra apaga cómo se pagó', () => {
    const all = { scopes: ['ventas', 'barra'] as const, details: ['ventas_plata', 'barra_plata', 'barra_pagos', 'barra_productos'] as const };
    const st = { scopes: [...all.scopes], details: [...all.details] };
    expect(toggleAccess(st, 'ventas', false)).toEqual({ scopes: ['barra'], details: ['barra_plata', 'barra_pagos', 'barra_productos'] });
    expect(toggleAccess(st, 'barra_plata', false)).toEqual({ scopes: ['ventas', 'barra'], details: ['ventas_plata', 'barra_productos'] });
    expect(toggleAccess({ scopes: ['compradores'], details: [] }, 'comp_dni', true)).toEqual({ scopes: ['compradores'], details: ['comp_dni'] });
    // Sin la plata, "Cómo se pagó" no se puede prender.
    expect(toggleAccess({ scopes: ['barra'], details: [] }, 'barra_pagos', true).details).toEqual([]);
  });
  it('dice por qué un detalle no se puede tocar', () => {
    expect(detailBlocked({ scopes: [], details: [] }, 'ventas_plata')).toMatch(/Prendé Ventas/);
    expect(detailBlocked({ scopes: ['barra'], details: [] }, 'barra_pagos')).toBe('Necesita ver la plata de la barra.');
    expect(detailBlocked({ scopes: ['barra'], details: ['barra_plata'] }, 'barra_pagos')).toBeNull();
  });
});

describe('lectura de lo que devuelve la base', () => {
  it('sin interruptores solo trae la fecha', () => {
    const v = parseGuestView({ event: { id: 'e', name: 'Mala', starts_at: '2026-11-28T04:15:00Z', venue: 'Sucht', status: 'en_venta', capacity: 400 }, scopes: [] });
    expect(v.scopes).toEqual([]);
    expect(v.details).toEqual([]);
    expect(v.sales).toBeUndefined();
    expect(v.door).toBeUndefined();
    expect(v.bar).toBeUndefined();
    expect(v.event.name).toBe('Mala');
  });
  it('sin plata no inventa montos en 0: quedan sin definir', () => {
    const v = parseGuestView({
      event: {}, scopes: ['ventas', 'ingreso', 'barra'], details: [],
      ventas: { compras: 2, vendidas: 3, cupo: 10, por_dia: [{ t: 'x', cantidad: 2 }], por_tipo: [{ nombre: 'General', cantidad: 3, personas: 3, vip: false }], por_publica: [{ nombre: 'Ana', cantidad: 1, personas: 2 }] },
      ingreso: { adentro: 2, vendidas: 3 },
      barra: { ventas: 5, anuladas: 1 },
    });
    expect(v.sales!.money).toBeUndefined();
    expect(v.sales!.byDay[0]).toEqual({ t: 'x', count: 2 });
    expect(v.sales!.byType[0]).toEqual({ name: 'General', count: 3, people: 3, vip: false });
    expect(v.sales!.byPromoter[0]).toEqual({ name: 'Ana', count: 1, people: 2 });
    expect(v.door!.byHour).toBeUndefined();
    expect(v.door!.gates).toBeUndefined();
    expect(v.bar).toEqual({ sales: 5, voided: 1 });
  });
  it('con los detalles lee la plata, el gráfico y las puertas', () => {
    const v = parseGuestView({
      event: {}, scopes: ['ventas', 'raro'], details: ['ventas_plata', 'raro'],
      ventas: { recaudado: 1000, por_fuera: 0, devuelto: 0, vendidas: 3, cupo: 10, compras: 2, por_dia: [{ t: 'x', monto: 1000, cantidad: 2 }], por_tipo: [{ nombre: 'General', cantidad: 3, monto: 1000, personas: 3, vip: false }], por_publica: [] },
      ingreso: { adentro: 2, vendidas: 3, por_hora: [{ t: 'h', entraron: 2, rechazos: 1 }], rechazos: 1, lecturas: 4, sin_senal: 0, por_puesto: [] },
      barra: { ventas: 2, anuladas: 0, total: 500, efectivo: 200, transferencia: 0, saldo: 300, beneficios: 0, por_producto: [{ nombre: 'Fernet', cantidad: 2, monto: 500 }] },
    });
    expect(v.scopes).toEqual(['ventas']);
    expect(v.details).toEqual(['ventas_plata']);
    expect(v.sales).toMatchObject({ money: { gross: 1000 }, sold: 3, quota: 10, orders: 2 });
    expect(v.sales!.byType[0]).toMatchObject({ name: 'General', count: 3, people: 3, amount: 1000 });
    expect(v.door).toMatchObject({ inside: 2, sold: 3, gates: { rejected: 1, reads: 4 } });
    expect(v.door!.byHour![0]).toEqual({ t: 'h', ok: 2, rejected: 1 });
    expect(v.bar).toMatchObject({ total: 500, payments: { cash: 200, wallet: 300 } });
    expect(v.bar!.byProduct![0]).toMatchObject({ name: 'Fernet', count: 2, amount: 500 });
  });
  it('compradores: solo los campos que llegan', () => {
    const b = parseGuestBuyers({ total: 1, fields: ['name', 'dni', 'email', 'phone'], rows: [{ id: 'o', code: 'MC-1', name: 'Ana', dni: '40111222', email: 'a@b.c', phone: null, at: 'x', entradas: 2, tipos: 'General' }] });
    expect(b.total).toBe(1);
    expect(b.rows[0]).toMatchObject({ name: 'Ana', dni: '40111222', phone: '', tickets: 2 });
    const sin = parseGuestBuyers({ total: 1, fields: [], rows: [{ id: 'o', code: 'MC-1', at: 'x', entradas: 2, tipos: 'General' }] });
    expect(sin.fields).toEqual([]);
    expect(Object.keys(sin.rows[0]).sort()).toEqual(['at', 'code', 'id', 'tickets', 'types']);
    expect(parseGuestBuyers({ total: 1, rows: [{ id: 'o', dni: '1' }] }).fields).toEqual(['dni']);
    expect(parseGuestBuyers(null)).toEqual({ total: 0, fields: [], rows: [] });
  });
  it('lista del dueño y estado guardado', () => {
    const l = parseGuestList([{ user_id: 'u', name: 'Inv', email: 'i@x', active: true, scopes: ['barra', 'ventas'], details: ['barra_plata', 'ventas_plata', 'x'], updated_at: null }]);
    expect(l[0]).toMatchObject({ userId: 'u', active: true, scopes: ['ventas', 'barra'], details: ['ventas_plata', 'barra_plata'] });
    expect(parseGuestList([{ user_id: 'u', scopes: ['ventas'] }])[0].details).toEqual([]);
    expect(parseGuestState({ scopes: ['compradores'], details: ['comp_dni'] })).toEqual({ scopes: ['compradores'], details: ['comp_dni'] });
  });
});

describe('"Así lo ve" (resumen para el dueño)', () => {
  it('sin nada prendido dice que no ve nada', () => {
    expect(guestSummary({ scopes: [], details: [] })).toEqual({ sees: 'nada todavía (le aparece "Pedíselo a quien te invitó").', hidden: '' });
  });
  it('nombra lo que ve con sus detalles y lo que no ve', () => {
    const r = guestSummary({ scopes: ['ventas', 'compradores'], details: ['ventas_plata', 'comp_nombre', 'comp_dni'] });
    expect(r.sees).toBe('las ventas con la plata y los compradores con nombre y DNI.');
    expect(r.hidden).toBe('No ve el ingreso ni la barra.');
  });
  it('sin plata lo dice, y compradores sin datos personales también', () => {
    const r = guestSummary({ scopes: ['ventas', 'ingreso', 'barra', 'compradores'], details: ['ingreso_hora', 'barra_productos'] });
    expect(r.sees).toBe('las ventas en cantidades (sin plata), el ingreso, también por hora, la barra en cantidades (sin plata), lo más vendido y los compradores sin datos personales (solo el código de cada compra).');
    expect(r.hidden).toBe('');
  });
  it('usa la misma regla que la base: un detalle sin su bloque no cuenta, ni cómo se pagó sin la plata', () => {
    const r = guestSummary({ scopes: ['barra'], details: ['ventas_plata', 'barra_pagos'] });
    expect(r.sees).toBe('la barra en cantidades (sin plata).');
    expect(r.hidden).toBe('No ve las ventas, el ingreso ni los compradores.');
  });
});
