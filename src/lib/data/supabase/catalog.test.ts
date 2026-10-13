import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalog, humanDbError, toRow, TYPE_COLS } from './catalog';
import { auth } from '../auth';
import { remoteStore } from './store';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const res = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });

describe('escrituras del catálogo', () => {
  it('solo manda columnas permitidas, en snake_case', () => {
    expect(toRow({ name: 'VIP', barCredit: 5000, id: 'x', sold: 99, eventId: 'otro' }, TYPE_COLS)).toEqual({ name: 'VIP', bar_credit: 5000 });
  });
  it('explica los errores de la base en castellano', () => {
    expect(humanDbError(403, { code: '42501' })).toMatch(/Solo el dueño/);
    expect(humanDbError(400, { code: '23514', message: 'violates check constraint "batches_check" sold reserved quota' })).toMatch(/cupo no puede ser menor/);
    expect(humanDbError(409, { code: '23505' })).toMatch(/Ya existe/);
    expect(humanDbError(409, { code: '23505' }, 'ticket_types')).toMatch(/otro dueño/);
  });
  it('valida antes de llamar a la base', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect((await catalog.createTicketType({ name: 'General', kind: 'general', description: '', peoplePerUnit: 1, barCredit: 0, maxPerOrder: 10 }, { name: 'P1', price: 0, quota: 100, serviceFee: 0 })).ok).toBe(false);
    expect((await catalog.updateEvent({ capacity: 0 })).ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('si la tanda falla, deshace el tipo de entrada para no dejarlo a medias', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('owner-jwt');
    vi.spyOn(remoteStore, 'refresh').mockResolvedValue();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const table = new URL(url).pathname.split('/').pop();
      calls.push(`${init.method} ${table}`);
      if (init.method === 'POST' && table === 'ticket_types') return res([{ id: 'tt-1' }], 201);
      if (init.method === 'POST' && table === 'batches') return res({ code: '23514', message: 'price' }, 400);
      return res([{ id: 'tt-1' }]);
    }));
    const r = await catalog.createTicketType({ name: 'General', kind: 'general', description: '', peoplePerUnit: 1, barCredit: 0, maxPerOrder: 10 }, { name: 'P1', price: 1000, quota: 100, serviceFee: 0 });
    expect(r.ok).toBe(false);
    expect(calls).toEqual(['POST ticket_types', 'POST batches', 'DELETE ticket_types']);
  });
  it('un cambio que RLS filtra (0 filas) se informa como error, no como éxito', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('no-owner-jwt');
    vi.stubGlobal('fetch', vi.fn(async () => res([])));
    const r = await catalog.updateProduct('p1', { price: 5000 });
    expect(r).toMatchObject({ ok: false });
  });
});
