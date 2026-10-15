import { afterEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@/lib/data/auth';
import { remoteStore } from '@/lib/data/supabase/store';
import { bar } from './bar';

const sale = { ref: 'venta-1', items: [{ product_id: 'producto-1', quantity: 1 }], method: 'efectivo' as const, station: 'Barra 1', at: '2026-10-14T23:00:00.000Z' };

describe('cola de barra sin señal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function storage(initial: unknown[] = [sale]) {
    let stored = JSON.stringify(initial);
    const localStorage = {
      getItem: () => stored,
      setItem: (_key: string, value: string) => { stored = value; },
    };
    vi.stubGlobal('localStorage', localStorage);
    return { read: () => JSON.parse(stored) as unknown[] };
  }

  function authenticated() {
    vi.spyOn(auth, 'accessToken').mockResolvedValue('token');
    vi.spyOn(remoteStore, 'sync').mockResolvedValue(false);
  }

  it('no informa una venta como guardada si el almacenamiento está lleno', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => '[]',
      setItem: () => { throw new DOMException('lleno', 'QuotaExceededError'); },
    });
    expect(bar.enqueue(sale)).toMatchObject({ ok: false });
  });

  it('repetir la misma referencia no agrega otra venta', () => {
    let stored = JSON.stringify([sale]);
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_key: string, value: string) => { stored = value; },
    });
    expect(bar.enqueue(sale)).toMatchObject({ ok: true, value: { repeated: true, queued: true } });
    expect(JSON.parse(stored)).toHaveLength(1);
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

  it('no confirma el deshacer si no puede guardar la eliminación de la cola', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([sale]),
      setItem: () => { throw new DOMException('lleno', 'QuotaExceededError'); },
    });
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
});
