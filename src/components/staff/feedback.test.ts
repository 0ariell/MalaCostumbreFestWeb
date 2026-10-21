import { afterEach, describe, expect, it, vi } from 'vitest';

describe('aviso al escanear', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('aprobado vibra corto y rechazado vibra tres veces, aunque no haya audio', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const { scanFeedback } = await import('./feedback');
    scanFeedback(true);
    scanFeedback(false);
    expect(vibrate).toHaveBeenNthCalledWith(1, 80);
    expect(vibrate).toHaveBeenNthCalledWith(2, [150, 80, 150, 80, 150]);
  });
  it('suena: dos tonos al aprobar, uno grave al rechazar', async () => {
    const tones: number[] = [];
    class Ctx {
      state = 'running'; currentTime = 0; destination = {};
      createOscillator() { const o: any = { frequency: {}, connect: () => undefined, start: () => tones.push(o.frequency.value), stop: () => undefined }; return o; }
      createGain() { return { gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: () => undefined }; }
      resume() { return Promise.resolve(); }
    }
    vi.stubGlobal('navigator', { vibrate: vi.fn() });
    vi.stubGlobal('window', { AudioContext: Ctx, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const { scanFeedback } = await import('./feedback');
    scanFeedback(true);
    expect(tones).toEqual([880, 1320]);
    scanFeedback(false);
    expect(tones).toEqual([880, 1320, 196]);
  });
});
