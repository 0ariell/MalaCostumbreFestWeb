import { beforeEach, describe, expect, it, vi } from 'vitest';

const sync = vi.fn(async () => 0);
vi.mock('./door', () => ({ door: { bindUser: vi.fn(), sync: () => sync() } }));
vi.mock('./bar', () => ({ bar: { bindUser: vi.fn(), sync: () => sync() } }));

import { activeEventId } from '@/config/supabase';
import { leaveSafely, pendingFor } from './logout';

const values = new Map<string, string>();
beforeEach(() => {
  values.clear(); sync.mockClear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) });
});
const doorKey = (u: string) => `mc-door-v1:${activeEventId}:${u}`;
const barKey = (u: string) => `mc-bar-queue:${activeEventId}:${u}`;

describe('salir de la cuenta con cosas sin subir', () => {
  it('cuenta los ingresos y las ventas pendientes de esa persona', () => {
    values.set(doorKey('ana'), JSON.stringify({ queue: [{}, {}, {}] }));
    values.set(barKey('ana'), JSON.stringify([{}]));
    values.set(barKey('otra'), JSON.stringify([{}, {}]));
    expect(pendingFor('ana')).toEqual({ ingresos: 3, ventas: 1 });
    expect(pendingFor('nadie')).toEqual({ ingresos: 0, ventas: 0 });
  });
  it('sin pendientes deja salir sin preguntar', async () => {
    const confirm = vi.fn(async () => true);
    expect(await leaveSafely('ana', confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(sync).not.toHaveBeenCalled();
  });
  it('con pendientes intenta subirlos y, si siguen, pregunta con los números', async () => {
    values.set(doorKey('ana'), JSON.stringify({ queue: [{}, {}] }));
    const confirm = vi.fn(async (_ask: { text: unknown }) => false);
    expect(await leaveSafely('ana', confirm as never)).toBe(false);
    expect(sync).toHaveBeenCalled();
    expect(String(confirm.mock.calls[0]?.[0]?.text)).toContain('2 ingresos de puerta');
  });
  it('si al subirlos se vacía la cola, sale sin preguntar', async () => {
    values.set(barKey('ana'), JSON.stringify([{}]));
    sync.mockImplementationOnce(async () => { values.delete(barKey('ana')); return 1; });
    const confirm = vi.fn(async () => false);
    expect(await leaveSafely('ana', confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
