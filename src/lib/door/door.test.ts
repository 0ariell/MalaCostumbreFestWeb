import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeEventId } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { door } from './door';

const queued = (ticket: string) => ({ ticket_id: ticket, at: '2026-10-15T03:00:00.000Z', gate: 'Puerta 1' });
const saved = (userId: string | undefined, ticket: string, gate: string) => ({
  eventId: activeEventId,
  userId,
  savedAt: 1,
  entries: [],
  queue: [queued(ticket)],
  conflicts: [],
  device: 'cel-prueba',
  gate,
});

function storage(values: Map<string, string>) {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
}

describe('estado offline de puerta por cuenta', () => {
  afterEach(() => {
    door.bindUser(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('conserva cada cola al cambiar A → B → A', () => {
    const values = new Map<string, string>([
      [`mc-door-v1:${activeEventId}:user-a`, JSON.stringify(saved('user-a', 'ticket-a', 'Puerta A'))],
      [`mc-door-v1:${activeEventId}:user-b`, JSON.stringify(saved('user-b', 'ticket-b', 'Puerta B'))],
    ]);
    storage(values);

    door.bindUser('user-a');
    expect(door.get()).toMatchObject({ userId: 'user-a', gate: 'Puerta A', queue: [{ ticket_id: 'ticket-a' }] });
    door.bindUser('user-b');
    expect(door.get()).toMatchObject({ userId: 'user-b', gate: 'Puerta B', queue: [{ ticket_id: 'ticket-b' }] });
    door.bindUser('user-a');
    expect(door.get()).toMatchObject({ userId: 'user-a', gate: 'Puerta A', queue: [{ ticket_id: 'ticket-a' }] });
  });

  it('sin usuario vinculado no intenta sincronizar', async () => {
    storage(new Map());
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    door.bindUser(null);
    expect(await door.syncNow()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('una cuenta no sincroniza pendientes de otra', async () => {
    const values = new Map<string, string>([
      [`mc-door-v1:${activeEventId}:user-a`, JSON.stringify(saved('user-a', 'ticket-a', 'Puerta A'))],
    ]);
    storage(values);
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-b', name: 'B', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token-b');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    door.bindUser('user-b');
    expect(await door.syncNow()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    door.bindUser('user-a');
    expect(door.get().queue).toEqual([queued('ticket-a')]);
  });

  it('con la sesión vigente pero sin poder renovar el token, escanea con la lista del celular y no dice "sin permiso"', async () => {
    storage(new Map());
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue(null);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    door.bindUser('user-a');
    const verdict = await door.scan('MC1.aaaaaaaa-0000-0000-0000-000000000001.S.123456789abc');
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) { expect(verdict.reason).not.toBe('sin_permiso'); expect(verdict.offline).toBe(true); }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('un ingreso escaneado con señal mientras se baja la lista no se pierde cuando llega la lista', async () => {
    const T1 = 'aaaaaaaa-0000-0000-0000-000000000001';
    const entry = { ticketId: T1, holderName: 'Ana', holderDni: '30111222', typeName: 'General', status: 'valida', blocked: false, verifyKey: 'k', usedAt: null, passId: T1, vip: false, deadline: null, balanceDue: 0 };
    const values = new Map<string, string>([[`mc-door-v1:${activeEventId}:user-a`, JSON.stringify({ ...saved('user-a', 'otro', 'Puerta 1'), queue: [], entries: [entry] })]]);
    storage(values);
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    let releaseList!: () => void;
    const listReady = new Promise<void>((r) => { releaseList = r; });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/door_list_v5')) {
        await listReady;   // el servidor armó la lista ANTES del escaneo: trae el ticket como válido
        return new Response(JSON.stringify([{ ticket_id: T1, holder_name: 'Ana', holder_dni: '30111222', type_name: 'General', status: 'valida', blocked: false, verify_key: 'k', used_at: null }]));
      }
      return new Response(JSON.stringify({ ok: true, name: 'Ana', dni: '30111222' }));   // pass_check
    }));
    door.bindUser('user-a');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5 * 60e3);      // pasó la espera de "sin señal" que dejó otra prueba
    const bajando = door.download();
    await door.scan(`MC1.${T1}.58123456.123456789abc`);   // entra con señal mientras baja
    releaseList();
    expect(await bajando).toMatchObject({ ok: true });
    expect(door.get().entries.find((e) => e.ticketId === T1)).toMatchObject({ status: 'usada' });
    vi.useRealTimers();
  });

  it('retiro: algo comprado después de bajar la lista igual dice qué entregar', async () => {
    storage(new Map([[`mc-door-v1:${activeEventId}:user-a`, JSON.stringify({ ...saved('user-a', 'otro', 'Retiro'), queue: [] })]]));
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, name: 'Ana', dni: '30111222', type: 'Remera M' }))));
    door.bindUser('user-a');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 10 * 60e3);
    expect(await door.scan('MC1.aaaaaaaa-0000-0000-0000-000000000009.58123456.123456789abc')).toMatchObject({ ok: true, typeName: 'Remera M' });
    vi.useRealTimers();
  });

  it('si le sacaron el permiso, subir los ingresos avisa del problema en vez de decir "sin señal"', async () => {
    const values = new Map<string, string>([[`mc-door-v1:${activeEventId}:user-a`, JSON.stringify(saved('user-a', 'ticket-a', 'Puerta 1'))]]);
    storage(values);
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    let permiso = false;
    vi.stubGlobal('fetch', vi.fn(async () => permiso ? new Response(JSON.stringify({ message: 'Sin permiso' }), { status: 403 }) : new Response(JSON.stringify({ ok: 1, conflicts: [] }))));
    door.bindUser('user-a');
    permiso = true;
    expect(await door.syncNow()).toBe(0);
    expect(door.problem()).toMatch(/ya no tiene permiso de puerta/);
    expect(door.get().queue).toHaveLength(1);          // no se pierde nada
    permiso = false;
    expect(await door.syncNow()).toBe(1);              // cuando se arregla, el aviso se va solo
    expect(door.problem()).toBe('');
  });

  it('migra una sola vez el estado antiguo sin dueño al primer usuario', () => {
    const values = new Map<string, string>([['mc-door-v1', JSON.stringify(saved(undefined, 'ticket-viejo', 'Puerta vieja'))]]);
    storage(values);

    door.bindUser('user-a');
    expect(door.get()).toMatchObject({ userId: 'user-a', gate: 'Puerta vieja', queue: [{ ticket_id: 'ticket-viejo' }] });
    expect(values.has('mc-door-v1')).toBe(false);
    door.bindUser('user-b');
    expect(door.get().queue).toEqual([]);
    door.bindUser('user-a');
    expect(door.get().queue).toEqual([queued('ticket-viejo')]);
  });

  it('si no puede borrar el legado, fusiona pendientes nuevos sin perderlos ni duplicar', () => {
    const scopedKey = `mc-door-v1:${activeEventId}:user-a`;
    const values = new Map<string, string>([['mc-door-v1', JSON.stringify(saved(undefined, 'ticket-viejo', 'Puerta vieja'))]]);
    storage(values);
    vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      if (key === 'mc-door-v1') throw new DOMException('bloqueado', 'SecurityError');
      values.delete(key);
    });

    door.bindUser('user-a');
    const current = JSON.parse(values.get(scopedKey)!) as ReturnType<typeof saved>;
    current.queue.push(queued('ticket-nuevo'));
    values.set(scopedKey, JSON.stringify(current));
    door.bindUser(null);
    door.bindUser('user-a');

    expect(door.get().queue.map((item) => item.ticket_id)).toEqual(['ticket-viejo', 'ticket-nuevo']);
    door.bindUser(null);
    door.bindUser('user-a');
    expect(door.get().queue.map((item) => item.ticket_id)).toEqual(['ticket-viejo', 'ticket-nuevo']);
  });
});
