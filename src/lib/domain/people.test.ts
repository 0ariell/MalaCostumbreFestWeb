import { describe, expect, it } from 'vitest';
import { filterPeople, parsePeople, summarizePeople } from './people';

const now = Date.parse('2026-10-27T12:00:00Z');
const raw = [
  { id: 'a', nombre: 'Ana Pérez', email: 'ana@x.com', dni: '40111222', alta: '2026-10-25T10:00:00Z', compras: 1, gastado: 30000, entradas: 2, adentro: 0, pendientes: 0, regalos: 0, roles: [], novedades: true, bando: 'infiel', detalle: [{ tipo: 'General', estado: 'valida', titular: 'Ana' }], saldo: 5000 },
  { id: 'b', nombre: 'Bruno Gómez', email: 'bruno@x.com', alta: '2026-10-01T10:00:00Z', compras: 0, entradas: 0, pendientes: 1, roles: [], novedades: true, bando: 'cornudo' },
  { id: 'c', nombre: 'Carla Ñandú', email: 'carla@x.com', alta: '2026-10-26T10:00:00Z', entradas: 0, regalos: 1, regalos_detalle: ['Trago gratis'], roles: [], novedades: false },
  { id: 'd', nombre: 'Dueño', email: 'd@x.com', alta: '2026-09-01T10:00:00Z', roles: ['owner'], entradas: 0 },
  { nombre: 'sin id' },
];

describe('usuarios registrados', () => {
  const list = parsePeople(raw);
  it('lee la lista del servidor y descarta filas rotas', () => {
    expect(list).toHaveLength(4);
    expect(list[0]).toMatchObject({ name: 'Ana Pérez', tickets: 2, spent: 30000, balance: 5000, news: true, ticketList: [{ type: 'General', holder: 'Ana' }] });
    expect(list[1].balance).toBeNull();
    expect(list[2].giftList).toEqual(['Trago gratis']);
    expect(parsePeople(null)).toEqual([]);
  });
  it('resume sin contar al equipo como "sin entrada"', () => {
    expect(summarizePeople(list, now)).toMatchObject({ total: 4, withTicket: 1, withoutTicket: 2, pending: 1, team: 1, newThisWeek: 2, news: 2 });
    expect(summarizePeople(list, now).conversion).toBeCloseTo(1 / 3);
  });
  it('filtra, busca sin tildes y ordena', () => {
    expect(filterPeople(list, 'con-entrada').map((p) => p.id)).toEqual(['a']);
    expect(filterPeople(list, 'sin-entrada').map((p) => p.id)).toEqual(['c', 'b']);
    expect(filterPeople(list, 'pendiente').map((p) => p.id)).toEqual(['b']);
    expect(filterPeople(list, 'regalos').map((p) => p.id)).toEqual(['c']);
    expect(filterPeople(list, 'cornudos').map((p) => p.id)).toEqual(['b']);
    expect(filterPeople(list, 'infieles').map((p) => p.id)).toEqual(['a']);
    expect(list[2].vibe).toBeNull();
    expect(filterPeople(list, 'equipo').map((p) => p.id)).toEqual(['d']);
    expect(filterPeople(list, 'todos', 'nandu').map((p) => p.id)).toEqual(['c']);
    expect(filterPeople(list, 'todos', '40111').map((p) => p.id)).toEqual(['a']);
    expect(filterPeople(list, 'todos', '', 'gastado')[0].id).toBe('a');
    expect(filterPeople(list, 'todos', '', 'nombre').map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
