import { afterEach, describe, expect, it, vi } from 'vitest';
import { bar } from './bar';

const sale = { ref: 'venta-1', items: [{ product_id: 'producto-1', quantity: 1 }], method: 'efectivo' as const, station: 'Barra 1', at: '2026-10-14T23:00:00.000Z' };

describe('cola de barra sin señal', () => {
  afterEach(() => vi.unstubAllGlobals());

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
});
