import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** IndexedDB mínimo en memoria: lo justo que usa durable.ts (abrir, leer todo, guardar y borrar). */
function fakeIdb(data: Map<string, string>, opts: { failPut?: boolean; neverOpen?: boolean } = {}) {
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() { /* ya existe */ },
    close() { /* nada */ },
    transaction() {
      const tx: Record<string, any> = {};
      const ops: (() => void)[] = [];
      const request = (fn: () => unknown) => { const r: Record<string, any> = {}; ops.push(() => { r.result = fn(); r.onsuccess?.(); }); return r; };
      tx.objectStore = () => ({
        getAllKeys: () => request(() => [...data.keys()]),
        getAll: () => request(() => [...data.values()]),
        put: (v: string, k: string) => { ops.push(() => { if (opts.failPut) throw new DOMException('lleno', 'QuotaExceededError'); data.set(k, v); }); },
        delete: (k: string) => { ops.push(() => { if (opts.failPut) throw new DOMException('lleno', 'QuotaExceededError'); data.delete(k); }); },
      });
      setTimeout(() => {
        try { ops.forEach((op) => op()); tx.oncomplete?.(); } catch { tx.onabort?.(); }
      }, 0);
      return tx;
    },
  };
  return {
    open: () => {
      const r: Record<string, any> = {};
      if (!opts.neverOpen) setTimeout(() => { r.result = db; r.onupgradeneeded?.(); r.onsuccess?.(); }, 0);
      return r;
    },
  };
}

function local(values: Map<string, string>, opts: { failSet?: boolean } = {}) {
  return {
    get length() { return values.size; },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => { if (opts.failSet) throw new DOMException('lleno', 'QuotaExceededError'); values.set(k, v); },
    removeItem: (k: string) => { values.delete(k); },
  };
}

async function load() {
  vi.resetModules();
  return import('./durable');
}

describe('almacenamiento de la puerta y la barra sin señal (IndexedDB)', () => {
  beforeEach(() => { vi.useRealTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('pasa lo guardado en localStorage a IndexedDB y recién ahí lo borra; lo demás no se toca', async () => {
    const idb = new Map<string, string>();
    const ls = new Map([['mc-door-v1:ev:u', '{"queue":[1]}'], ['mc-bar-queue:ev:u', '[{"ref":"a"}]'], ['mc-auth-session', 'x'], ['mc-door-v1x', 'otra']]);
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(ls));
    const { durable } = await load();
    expect(durable.isReady()).toBe(false);
    await durable.ready();
    expect(durable.mode()).toBe('idb');
    expect(durable.get('mc-door-v1:ev:u')).toBe('{"queue":[1]}');
    expect(idb.get('mc-bar-queue:ev:u')).toBe('[{"ref":"a"}]');
    expect(ls.has('mc-door-v1:ev:u')).toBe(false);
    expect(ls.has('mc-bar-queue:ev:u')).toBe(false);
    expect(ls.get('mc-auth-session')).toBe('x');
    expect(ls.get('mc-door-v1x')).toBe('otra');
  });

  it('escribe y borra en IndexedDB (lectura al instante desde memoria)', async () => {
    const idb = new Map<string, string>();
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(new Map()));
    const { durable } = await load();
    await durable.ready();
    durable.set('mc-bar-queue:ev:u', '[1]');
    expect(durable.get('mc-bar-queue:ev:u')).toBe('[1]');
    await durable.flush();
    expect(idb.get('mc-bar-queue:ev:u')).toBe('[1]');
    durable.remove('mc-bar-queue:ev:u');
    expect(durable.get('mc-bar-queue:ev:u')).toBeNull();
    await durable.flush();
    expect(idb.has('mc-bar-queue:ev:u')).toBe(false);
  });

  it('si la clave ya estaba en IndexedDB no pisa nada: lo de localStorage queda para fusionar', async () => {
    const idb = new Map([['mc-bar-queue:ev:u', '[{"ref":"nuevo"}]']]);
    const ls = new Map([['mc-bar-queue:ev:u', '[{"ref":"viejo"}]']]);
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(ls));
    const { durable } = await load();
    await durable.ready();
    expect(durable.get('mc-bar-queue:ev:u')).toBe('[{"ref":"nuevo"}]');
    expect(durable.leftover('mc-bar-queue:ev:u')).toBe('[{"ref":"viejo"}]');
    expect(ls.has('mc-bar-queue:ev:u')).toBe(true);
    durable.dropLeftover('mc-bar-queue:ev:u');
    expect(durable.leftover('mc-bar-queue:ev:u')).toBeNull();
    await vi.waitFor(() => expect(ls.has('mc-bar-queue:ev:u')).toBe(false));
  });

  it('si IndexedDB no puede grabar, cae a localStorage y no lo borra de ahí', async () => {
    const ls = new Map([['mc-door-v1:ev:u', '{"queue":[1]}']]);
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { failPut: true }));
    vi.stubGlobal('localStorage', local(ls));
    const { durable } = await load();
    await durable.ready();
    expect(ls.get('mc-door-v1:ev:u')).toBe('{"queue":[1]}');
    durable.set('mc-door-v1:ev:u', '{"queue":[1,2]}');
    await durable.flush();
    expect(ls.get('mc-door-v1:ev:u')).toBe('{"queue":[1,2]}');
    expect(durable.problem()).toBe('');
  });

  it('si no se puede grabar en ningún lado, lo avisa', async () => {
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { failPut: true }));
    vi.stubGlobal('localStorage', local(new Map(), { failSet: true }));
    const { durable } = await load();
    await durable.ready();
    const seen = vi.fn();
    durable.subscribe(seen);
    durable.set('mc-door-v1:ev:u', '{}');
    await durable.flush();
    expect(durable.problem()).toMatch(/no tiene espacio/);
    expect(durable.failed('mc-door-v1:ev:u')).toBe(true);
    expect(seen).toHaveBeenCalled();
  });

  it('el aviso se apaga solo cuando una grabación vuelve a andar, y lo viejo de localStorage se saca', async () => {
    const opts = { failPut: true };
    const idb = new Map<string, string>();
    const ls = new Map<string, string>();
    const store = local(ls, { failSet: false });
    vi.stubGlobal('indexedDB', fakeIdb(idb, opts));
    vi.stubGlobal('localStorage', store);
    const { durable } = await load();
    await durable.ready();
    durable.set('mc-bar-queue:ev:u', '[1]');
    await durable.flush();
    expect(ls.get('mc-bar-queue:ev:u')).toBe('[1]'); // cayó a localStorage
    opts.failPut = false;
    durable.set('mc-bar-queue:ev:u', '[1,2]');
    await durable.flush();
    expect(idb.get('mc-bar-queue:ev:u')).toBe('[1,2]');
    expect(ls.has('mc-bar-queue:ev:u')).toBe(false);
    expect(durable.problem()).toBe('');
  });

  it('un borrado que no entra en IndexedDB se repite al abrir (la cola vieja no vuelve)', async () => {
    const opts = { failPut: false };
    const idb = new Map([['mc-bar-queue:ev:u', '[1]']]);
    const ls = new Map<string, string>();
    vi.stubGlobal('indexedDB', fakeIdb(idb, opts));
    vi.stubGlobal('localStorage', local(ls));
    let { durable } = await load();
    await durable.ready();
    opts.failPut = true;
    durable.remove('mc-bar-queue:ev:u');
    await durable.flush();
    expect(idb.has('mc-bar-queue:ev:u')).toBe(true);
    expect(ls.get('mc-staff-borrar:mc-bar-queue:ev:u')).toBe('1');
    opts.failPut = false;
    ({ durable } = await load());
    await durable.ready();
    expect(durable.get('mc-bar-queue:ev:u')).toBeNull();
    await durable.flush();
    expect(idb.has('mc-bar-queue:ev:u')).toBe(false);
    expect(ls.has('mc-staff-borrar:mc-bar-queue:ev:u')).toBe(false);
  });

  it('si este celular ya guardaba en IndexedDB y ahora no abre, no sigue a ciegas: lo avisa', async () => {
    vi.useFakeTimers();
    const ls = new Map([['mc-staff-idb', '1']]);
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { neverOpen: true }));
    vi.stubGlobal('localStorage', local(ls));
    const { durable } = await load();
    const ready = durable.ready();
    await vi.advanceTimersByTimeAsync(15_100);
    await ready;
    expect(durable.degraded()).toBe(true);
    expect(durable.problem()).toMatch(/No se pudo abrir/);
  });

  it('sin IndexedDB, o si no abre a tiempo, sigue con localStorage como antes', async () => {
    const ls = new Map([['mc-door-v1:ev:u', 'a']]);
    vi.stubGlobal('localStorage', local(ls));
    vi.stubGlobal('indexedDB', undefined);
    let { durable } = await load();
    expect(durable.isReady()).toBe(true);
    expect(durable.get('mc-door-v1:ev:u')).toBe('a');
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { neverOpen: true }));
    ({ durable } = await load());
    const ready = durable.ready();
    await vi.advanceTimersByTimeAsync(3100);
    await ready;
    expect(durable.mode()).toBe('local');
    durable.set('mc-door-v1:ev:u', 'b');
    expect(ls.get('mc-door-v1:ev:u')).toBe('b');
  });
});

describe('puerta y barra esperan lo guardado antes de vincular la cuenta', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('la puerta no pisa la cola guardada si se vincula antes de terminar de cargar, y suma lo que quedó en localStorage', async () => {
    const { activeEventId } = await import('@/config/supabase');
    const key = `mc-door-v1:${activeEventId}:user-a`;
    const saved = (ticket: string, savedAt: number) => JSON.stringify({ eventId: activeEventId, userId: 'user-a', savedAt, entries: [], queue: [{ ticket_id: ticket, at: '2026-10-15T03:00:00.000Z', gate: 'P1' }], conflicts: [], device: 'cel-1', gate: 'P1' });
    const idb = new Map([[key, saved('t-idb', 2)]]);
    const ls = new Map([[key, saved('t-local', 1)]]);
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(ls));
    vi.resetModules();
    const { durable } = await import('./durable');
    const { door } = await import('./door');
    door.bindUser('user-a');
    expect(door.get().queue).toHaveLength(0); // todavía cargando: no se tocó nada
    await durable.ready();
    await vi.waitFor(() => expect(door.get().queue.map((q) => q.ticket_id).sort()).toEqual(['t-idb', 't-local']));
    await vi.waitFor(() => expect(JSON.parse(idb.get(key)!).queue).toHaveLength(2));
    await vi.waitFor(() => expect(ls.has(key)).toBe(false));
  });

  it('la barra no confirma una venta sin señal que no se pudo grabar, y no deja cerrar la caja sin ver lo guardado', async () => {
    const { activeEventId } = await import('@/config/supabase');
    const key = `mc-bar-queue:${activeEventId}:user-a`;
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { failPut: true }));
    vi.stubGlobal('localStorage', local(new Map(), { failSet: true }));
    vi.resetModules();
    const { durable } = await import('./durable');
    const { bar } = await import('./bar');
    await durable.ready();
    bar.bindUser('user-a');
    const r = await bar.enqueueSaved({ ref: 'venta-1', items: [{ product_id: 'p', quantity: 1 }], method: 'efectivo', station: 'Barra 1', at: '2026-12-10T03:00:00.000Z' } as never);
    expect(r).toMatchObject({ ok: false });
    expect(bar.pending()).toBe(0);
    expect(durable.failed(key)).toBe(true);
  });

  it('la barra: una venta sin señal por "cobrar" no se confirma si no se pudo grabar', async () => {
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { failPut: true }));
    vi.stubGlobal('localStorage', local(new Map([[`mc-bar-shift:${(await import('@/config/supabase')).activeEventId}:user-a`, JSON.stringify({ id: 's1', ref: 'caja-1', station: 'Barra 1', float: 0, openedAt: '2026-12-10T02:00:00.000Z' })]]), { failSet: true }));
    vi.stubGlobal('navigator', { onLine: false });
    vi.resetModules();
    const { durable } = await import('./durable');
    const { bar } = await import('./bar');
    await durable.ready();
    bar.bindUser('user-a');
    const r = await bar.charge({ walletId: null, total: 3000, items: [{ productId: 'p', quantity: 1 }], method: 'efectivo', station: 'Barra 1', ref: 'venta-1' });
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/no pudo guardar la venta/);
    expect(bar.pending()).toBe(0);
  });

  it('la puerta: si la lista nueva no se puede grabar, queda la anterior', async () => {
    const { activeEventId } = await import('@/config/supabase');
    const key = `mc-door-v1:${activeEventId}:user-a`;
    const entry = { ticketId: 'vieja', holderName: 'Ana', holderDni: '1', typeName: 'General', status: 'valida', blocked: false, verifyKey: 'k', usedAt: null };
    const opts = { failPut: false };
    vi.stubGlobal('indexedDB', fakeIdb(new Map([[key, JSON.stringify({ eventId: activeEventId, userId: 'user-a', savedAt: 5, entries: [entry], queue: [], conflicts: [], device: 'c', gate: 'P1' })]]), opts));
    vi.stubGlobal('localStorage', local(new Map(), { failSet: true }));
    vi.resetModules();
    const { durable } = await import('./durable');
    const { door } = await import('./door');
    const { auth, authStore } = await import('@/lib/data/auth');
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ ticket_id: 'nueva', holder_name: 'Beto', holder_dni: '2', type_name: 'General', status: 'valida', blocked: false, verify_key: 'k', used_at: null }]), { status: 200 })));
    await durable.ready();
    door.bindUser('user-a');
    opts.failPut = true;
    const r = await door.download();
    expect(r).toMatchObject({ ok: false });
    expect(door.get().entries.map((e) => e.ticketId)).toEqual(['vieja']);
    expect(door.get().savedAt).toBe(5);
    vi.restoreAllMocks();
  });

  it('la caja no cierra si lo guardado en el celular no se pudo abrir', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', fakeIdb(new Map(), { neverOpen: true }));
    vi.stubGlobal('localStorage', local(new Map([['mc-staff-idb', '1']])));
    vi.resetModules();
    const { durable } = await import('./durable');
    const { bar } = await import('./bar');
    const ready = durable.ready();
    await vi.advanceTimersByTimeAsync(15_100);
    await ready;
    bar.bindUser('user-a');
    const r = await bar.close(1000);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/Recargá la página/);
  });

  it('la barra suma las ventas que quedaron en localStorage sin repetir', async () => {
    const { activeEventId } = await import('@/config/supabase');
    const key = `mc-bar-queue:${activeEventId}:user-a`;
    const idb = new Map([[key, JSON.stringify([{ ref: 'a' }, { ref: 'b' }])]]);
    const ls = new Map([[key, JSON.stringify([{ ref: 'b' }, { ref: 'c' }])]]);
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(ls));
    vi.resetModules();
    const { durable } = await import('./durable');
    const { bar } = await import('./bar');
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(0);
    await durable.ready();
    await vi.waitFor(() => expect(bar.pending()).toBe(3));
    await vi.waitFor(() => expect(JSON.parse(idb.get(key)!).map((q: { ref: string }) => q.ref)).toEqual(['a', 'b', 'c']));
  });
});

describe('salir de la cuenta desde el panel', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('cuenta lo pendiente guardado en IndexedDB aunque nadie lo haya cargado antes', async () => {
    const { activeEventId } = await import('@/config/supabase');
    const queue = [{ ticket_id: 't1', at: '2026-12-10T03:00:00.000Z', gate: 'P1' }, { ticket_id: 't2', at: '2026-12-10T03:00:00.000Z', gate: 'P1' }];
    const idb = new Map([[`mc-door-v1:${activeEventId}:user-a`, JSON.stringify({ eventId: activeEventId, userId: 'user-a', savedAt: 1, entries: [], queue, conflicts: [], device: 'c', gate: 'P1' })]]);
    vi.stubGlobal('indexedDB', fakeIdb(idb));
    vi.stubGlobal('localStorage', local(new Map()));
    vi.stubGlobal('navigator', { onLine: false });
    vi.resetModules();
    const { leaveSafely } = await import('./logout');
    const confirm = vi.fn(async () => false);
    expect(await leaveSafely('user-a', confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Todavía hay cosas sin subir' }));
    expect(String((confirm.mock.calls[0] as unknown as [{ text: string }])[0].text)).toContain('2 ingresos de puerta');
  });
});
