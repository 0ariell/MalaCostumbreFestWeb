import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalog, humanDbError, toRow, TYPE_COLS } from './catalog';
import { auth } from '../auth';
import { remoteStore } from './store';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const res = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

describe('escrituras del catálogo', () => {
  it('solo manda columnas permitidas, en snake_case', () => {
    expect(toRow({ name: 'VIP', barCredit: 5000, id: 'x', sold: 99, eventId: 'otro' }, TYPE_COLS)).toEqual({ name: 'VIP', bar_credit: 5000 });
  });
  it('explica los errores de la base en castellano', () => {
    expect(humanDbError(403, { code: '42501' })).toMatch(/Solo el dueño/);
    expect(humanDbError(400, { code: 'MC401', message: 'Tiene que quedar al menos un dueño con acceso.' })).toMatch(/al menos un dueño/);
    expect(humanDbError(400, { code: 'MC402', message: 'No hay cambios para publicar.' })).toBe('No hay cambios para publicar.');
    expect(humanDbError(400, { code: 'MC9', message: 'interno' })).toMatch(/No se pudo guardar/);
    expect(humanDbError(400, { code: '23514', message: 'algo del dueño' })).not.toMatch(/al menos un dueño/);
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
  it('crea el tipo y la primera tanda con una sola operación atómica', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('owner-jwt');
    vi.spyOn(remoteStore, 'refresh').mockResolvedValue();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${new URL(url).pathname}`);
      return res('tt-1');
    }));
    const r = await catalog.createTicketType({ name: 'General', kind: 'general', description: '', peoplePerUnit: 1, barCredit: 0, maxPerOrder: 10 }, { name: 'P1', price: 1000, quota: 100, serviceFee: 0 });
    expect(r.ok).toBe(true);
    expect(calls.filter((call) => call.includes('create_ticket_type_with_batch'))).toEqual(['POST /rest/v1/rpc/create_ticket_type_with_batch']);
  });
  it('al archivar juntos una entrada y su adicional, primero va la entrada', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('owner-jwt');
    vi.spyOn(remoteStore, 'sync').mockResolvedValue(true);
    const db = remoteStore.get();
    vi.spyOn(remoteStore, 'get').mockReturnValue({ ...db, ticketTypes: [{ id: 'vaso', sector: 'extra' }, { id: 'vip', sector: 'vip' }] as typeof db.ticketTypes });
    const ids: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { if (init.method === 'PATCH') ids.push(new URL(url).searchParams.get('id')!); return res([{ id: 'x' }]); }));
    expect((await catalog.archiveTicketTypes(['vaso', 'vip'])).ok).toBe(true);
    expect(ids).toEqual(['in.(vip)', 'in.(vaso)']);
  });
  it('un cambio que RLS filtra (0 filas) se informa como error, no como éxito', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('no-owner-jwt');
    vi.stubGlobal('fetch', vi.fn(async () => res([])));
    const r = await catalog.updateProduct('p1', { price: 5000 });
    expect(r).toMatchObject({ ok: false });
  });
  it('reenvía una invitación llamando a owner_resend_team_invitation y devuelve el email', async () => {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('owner-jwt');
    vi.spyOn(remoteStore, 'sync').mockResolvedValue(true);
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(init.body as string)).toEqual({ p_invitation: 'inv-123' });
      return res({ ok: true, email: 'promoter@fest.com', role: 'rrpp' });
    }));
    const r = await catalog.resendInvitation('inv-123');
    expect(r).toEqual({ ok: true, value: { email: 'promoter@fest.com', role: 'rrpp' } });
  });
  it('humanDbError preserva los mensajes descriptivos de la base con código 22023', () => {
    expect(humanDbError(400, { code: '22023', message: 'Esperá un momento antes de reenviar la invitación.' })).toBe('Esperá un momento antes de reenviar la invitación.');
  });
});
