import { afterEach, describe, expect, it, vi } from 'vitest';
import { COALESCE_MS, noteChange, onChanges } from './changes';

afterEach(() => vi.useRealTimers());

describe('cambios en tiempo real', () => {
  it('junta los avisos que llegan juntos y avisa solo a quien muestra esas tablas', () => {
    vi.useFakeTimers();
    const ventas = vi.fn(), barra = vi.fn(), todo = vi.fn();
    const offs = [onChanges(['orders', 'tickets'], ventas), onChanges(['bar_sales'], barra), onChanges(null, todo)];
    noteChange('orders'); noteChange('tickets'); noteChange('batches');
    expect(ventas).not.toHaveBeenCalled();
    vi.advanceTimersByTime(COALESCE_MS);
    expect(ventas).toHaveBeenCalledTimes(1);
    expect([...ventas.mock.calls[0][0]].sort()).toEqual(['batches', 'orders', 'tickets']);
    expect(barra).not.toHaveBeenCalled();
    expect(todo).toHaveBeenCalledTimes(1);
    offs.forEach((off) => off());
  });
  it('al reconectar ("*") refrescan todas las pantallas', () => {
    vi.useFakeTimers();
    const a = vi.fn(), b = vi.fn();
    const offs = [onChanges(['orders'], a), onChanges(['bar_sales'], b)];
    noteChange('*');
    vi.advanceTimersByTime(COALESCE_MS);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    offs.forEach((off) => off());
  });
  it('quien dejó de escuchar no recibe más', () => {
    vi.useFakeTimers();
    const a = vi.fn();
    const off = onChanges(['orders'], a);
    off();
    noteChange('orders');
    vi.advanceTimersByTime(COALESCE_MS);
    expect(a).not.toHaveBeenCalled();
  });
});
