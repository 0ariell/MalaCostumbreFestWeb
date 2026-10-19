import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeEventId } from '@/config/supabase';
import { auth, authStore } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { bar } from './bar';

const sale = { ref: 'venta-1', items: [{ product_id: 'producto-1', quantity: 1 }], method: 'efectivo' as const, station: 'Barra 1', at: '2026-10-14T23:00:00.000Z' };

describe('cola de barra sin señal', () => {
  afterEach(() => {
    bar.bindUser(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function storage(initial: unknown[] = [sale]) {
    const key = `mc-bar-queue:${activeEventId}:user-a`;
    const values = new Map<string, string>([[key, JSON.stringify(initial)]]);
    const localStorage = {
      getItem: (itemKey: string) => values.get(itemKey) ?? null,
      setItem: (itemKey: string, value: string) => { values.set(itemKey, value); },
      removeItem: (itemKey: string) => { values.delete(itemKey); },
    };
    vi.stubGlobal('localStorage', localStorage);
    bar.bindUser('user-a');
    return { read: (itemKey = key) => JSON.parse(values.get(itemKey) || '[]') as unknown[], values };
  }

  function authenticated() {
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-a', name: 'A', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    vi.spyOn(remoteStore, 'sync').mockResolvedValue(false);
  }

  it('marca el QR fijo del mail y trae el DNI para pedirlo en la barra', async () => {
    storage([]);
    authenticated();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ticket_id: 't1', name: 'Ana', type: 'General', wallet_id: 'w1', balance: 1000, initial: 1000, perks: [], dni: '30123456' }))));
    const fijo = await bar.lookup('MC1.aaaaaaaa-0000-0000-0000-000000000001.S.123456789abc');
    const rotativo = await bar.lookup('MC1.aaaaaaaa-0000-0000-0000-000000000001.58123456.123456789abc');
    expect(fijo.ok && fijo.value.fijo && fijo.value.dni).toBe('30123456');
    expect(rotativo.ok && rotativo.value.fijo).toBe(false);
  });

  it('no informa una venta como guardada si el almacenamiento está lleno', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => '[]',
      setItem: () => { throw new DOMException('lleno', 'QuotaExceededError'); },
    });
    bar.bindUser('user-a');
    expect(bar.enqueue(sale)).toMatchObject({ ok: false });
  });

  it('repetir la misma referencia no agrega otra venta', () => {
    const saved = storage();
    expect(bar.enqueue(sale)).toMatchObject({ ok: true, value: { repeated: true, queued: true } });
    expect(saved.read()).toHaveLength(1);
  });

  it('espera una subida en curso y anula en el servidor antes de confirmar el deshacer', async () => {
    const saved = storage();
    authenticated();
    let finishCharge!: () => void;
    const chargeFinished = new Promise<void>((resolve) => { finishCharge = resolve; });
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/bar_charge_v2')) {
        calls.push('charge');
        await chargeFinished;
        return { ok: true, json: async () => ({ sale_id: 'server-sale' }) };
      }
      calls.push('void');
      return { ok: true, json: async () => null };
    }));

    const syncing = bar.syncNow();
    await vi.waitFor(() => expect(calls).toEqual(['charge']));
    const undoing = bar.undo(sale.ref);
    await Promise.resolve();
    expect(calls).toEqual(['charge']);
    finishCharge();

    expect(await undoing).toMatchObject({ ok: true });
    expect(await syncing).toBe(1);
    expect(calls).toEqual(['charge', 'void']);
    expect(saved.read()).toEqual([]);
  });

  it('cancela una venta posterior aunque la sincronización ya recorra una copia vieja', async () => {
    const later = { ...sale, ref: 'venta-2' };
    const saved = storage([sale, later]);
    authenticated();
    let finishFirst!: () => void;
    const firstFinished = new Promise<void>((resolve) => { finishFirst = resolve; });
    const uploaded: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const ref = JSON.parse(String(init.body)).p_ref as string;
      uploaded.push(ref);
      if (ref === sale.ref) await firstFinished;
      return { ok: true, json: async () => ({ sale_id: ref }) };
    }));

    const syncing = bar.syncNow();
    await vi.waitFor(() => expect(uploaded).toEqual([sale.ref]));
    expect(await bar.undo(later.ref)).toMatchObject({ ok: true });
    finishFirst();

    expect(await syncing).toBe(1);
    expect(uploaded).toEqual([sale.ref]);
    expect(saved.read()).toEqual([]);
  });

  it('ante una respuesta perdida conserva la marca y usa la anulación del servidor', async () => {
    const saved = storage();
    authenticated();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/bar_charge_v2')) {
        calls.push('charge');
        throw new TypeError('respuesta perdida');
      }
      calls.push('void');
      return { ok: true, json: async () => null };
    }));

    expect(await bar.syncNow()).toBe(0);
    expect(saved.read()).toMatchObject([{ ref: sale.ref, uploadStarted: true }]);
    expect(await bar.undo(sale.ref)).toMatchObject({ ok: true });
    expect(calls).toEqual(['charge', 'void']);
    expect(saved.read()).toEqual([]);
  });

  it('conserva el deshacer pendiente y nunca vuelve a cobrar si falla bar_void', async () => {
    const saved = storage([{ ...sale, uploadStarted: true }]);
    authenticated();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url.endsWith('/bar_void') ? 'void' : 'charge');
      throw new TypeError('sin señal');
    }));

    expect(await bar.undo(sale.ref)).toMatchObject({ ok: false });
    expect(saved.read()).toMatchObject([{ ref: sale.ref, undoRequested: true }]);
    expect(await bar.syncNow()).toBe(0);
    expect(calls).toEqual(['void', 'void']);
  });

  it('un deshacer que el servidor rechaza no frena las ventas de atrás ni bloquea el cierre', async () => {
    const otra = { ...sale, ref: 'venta-2', at: '2026-10-14T23:10:00.000Z' };
    const saved = storage([{ ...sale, uploadStarted: true, undoRequested: true }, otra]);
    authenticated();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const ref = JSON.parse(String(init?.body || '{}')).p_ref;
      if (url.endsWith('/bar_void')) { calls.push(`void:${ref}`); return new Response(JSON.stringify({ message: 'Pasaron más de 5 minutos: solo un dueño puede anularla.' }), { status: 400 }); }
      calls.push(`charge:${ref}`);
      return new Response(JSON.stringify({ sale_id: 's2', total: 1000, from_wallet: 0, extra: 1000 }));
    }));

    expect(await bar.syncNow()).toBe(1);               // subió la venta de atrás
    expect(calls).toEqual(['void:venta-1', 'charge:venta-2']);
    expect(saved.read()).toEqual([]);                  // la cola quedó vacía: se puede cerrar caja
    expect(bar.reviewCount()).toBe(1);                 // y queda el aviso para un dueño
    bar.clearReview();
    expect(bar.reviewCount()).toBe(0);
  });

  it('una venta con un producto que ya no está en la carta no frena al resto ni bloquea el cierre', async () => {
    const huerfana = { ...sale, total: 4500 };
    const otra = { ...sale, ref: 'venta-2', at: '2026-10-14T23:10:00.000Z' };
    const saved = storage([huerfana, otra]);
    authenticated();
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const ref = JSON.parse(String(init?.body || '{}')).p_ref;
      calls.push(ref);
      if (ref === 'venta-1') return new Response(JSON.stringify({ message: 'Hay un producto que no está en la carta' }), { status: 400 });
      return new Response(JSON.stringify({ sale_id: 's2', total: 1000, from_wallet: 0, extra: 1000 }));
    }));

    expect(await bar.syncNow()).toBe(1);
    expect(calls).toEqual(['venta-1', 'venta-2']);
    expect(saved.read()).toEqual([]);
    expect(bar.reviewCount()).toBe(1);
    bar.clearReview();
  });

  it('no confirma el deshacer si no puede guardar la eliminación de la cola', async () => {
    let allowWrites = true;
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([sale]),
      setItem: () => { if (!allowWrites) throw new DOMException('lleno', 'QuotaExceededError'); },
      removeItem: () => undefined,
    });
    bar.bindUser('user-a');
    allowWrites = false;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    expect(await bar.undo(sale.ref)).toMatchObject({ ok: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('quita de forma durable una venta que todavía no empezó a subirse', async () => {
    const saved = storage();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    expect(await bar.undo(sale.ref)).toMatchObject({ ok: true });
    expect(saved.read()).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('usa la anulación del servidor cuando la venta ya no está en la cola', async () => {
    storage([]);
    authenticated();
    const fetcher = vi.fn(async (_input: string) => ({ ok: true, json: async () => null }));
    vi.stubGlobal('fetch', fetcher);

    expect(await bar.undo(sale.ref)).toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('/bar_void');
  });

  it('conserva colas separadas al cambiar A → B → A', () => {
    storage([]);
    expect(bar.enqueue(sale)).toMatchObject({ ok: true });
    bar.bindUser('user-b');
    expect(bar.pending()).toBe(0);
    expect(bar.enqueue({ ...sale, ref: 'venta-b' })).toMatchObject({ ok: true });
    expect(bar.pending()).toBe(1);
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(1);
  });

  it('nunca sincroniza la cola de otra cuenta', async () => {
    storage([sale]);
    vi.spyOn(authStore, 'snapshot').mockReturnValue({ id: 'user-b', name: 'B', email: '', dni: '' });
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token-b');
    vi.spyOn(remoteStore, 'sync').mockResolvedValue(false);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    bar.bindUser('user-b');
    expect(await bar.syncNow()).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(1);
  });

  it('migra una sola vez la cola antigua al primer usuario vinculado', () => {
    const values = new Map<string, string>([['mc-bar-queue', JSON.stringify([sale])]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    });
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(1);
    expect(values.has('mc-bar-queue')).toBe(false);
    bar.bindUser('user-b');
    expect(bar.pending()).toBe(0);
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(1);
  });

  it('si no puede borrar el legado, fusiona ventas nuevas por referencia sin perderlas', () => {
    const scopedKey = `mc-bar-queue:${activeEventId}:user-a`;
    const values = new Map<string, string>([['mc-bar-queue', JSON.stringify([sale])]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { if (key === 'mc-bar-queue') throw new DOMException('bloqueado', 'SecurityError'); values.delete(key); },
    });

    bar.bindUser('user-a');
    expect(bar.enqueue({ ...sale, ref: 'venta-nueva' })).toMatchObject({ ok: true });
    bar.bindUser(null);
    bar.bindUser('user-a');
    expect((JSON.parse(values.get(scopedKey)!) as typeof sale[]).map((item) => item.ref)).toEqual(['venta-1', 'venta-nueva']);
    bar.bindUser(null);
    bar.bindUser('user-a');
    expect(bar.pending()).toBe(2);
  });
});
