import { afterEach, describe, expect, it } from 'vitest';
import { deviceStatus, netLabel, reportWithStatus, resetDeviceStatus } from './deviceStatus';

afterEach(resetDeviceStatus);

describe('estado del celular que se reporta', () => {
  it('Android: batería, carga y señal', async () => {
    const nav = { getBattery: async () => ({ level: 0.234, charging: true }), connection: { effectiveType: '4g' } } as unknown as Navigator;
    expect(await deviceStatus(123, nav)).toEqual({ list_at: 123, battery: 23, charging: true, net: '4g' });
  });
  it('iPhone: sin batería ni tipo de red, igual reporta', async () => {
    expect(await deviceStatus(undefined, {} as Navigator)).toEqual({});
  });
  it('si pedir la batería falla, sigue sin ella', async () => {
    const nav = { getBattery: () => Promise.reject(new Error('no')) } as unknown as Navigator;
    expect(await deviceStatus(undefined, nav)).toEqual({});
  });
  it('Wi-Fi gana sobre la velocidad; valores raros no se mandan', () => {
    expect(netLabel({ type: 'wifi', effectiveType: '4g' })).toBe('wifi');
    expect(netLabel({ type: 'cellular', effectiveType: '3g' })).toBe('3g');
    expect(netLabel({ effectiveType: '<x>' })).toBeUndefined();
    expect(netLabel(undefined)).toBeUndefined();
  });
});

describe('reporte con estado', () => {
  it('manda el estado que hay', async () => {
    const sent: unknown[] = [];
    const nav = { getBattery: async () => ({ level: 0.5, charging: false }), connection: { type: 'wifi' } } as unknown as Navigator;
    await reportWithStatus(async (s) => { sent.push(s); }, 99, nav);
    expect(sent).toEqual([{ list_at: 99, battery: 50, charging: false, net: 'wifi' }]);
  });
  it('si leer el estado explota, reporta igual sin estado', async () => {
    const sent: unknown[] = [];
    const nav = { get connection() { throw new Error('roto'); } } as unknown as Navigator;
    await reportWithStatus(async (s) => { sent.push(s); }, undefined, nav);
    expect(sent).toEqual([undefined]);
  });
  it('si el envío falla, el error sube (el latido lo ignora, "Confirmar cola" avisa)', async () => {
    await expect(reportWithStatus(async () => { throw new Error('sin señal'); }, undefined, {} as Navigator)).rejects.toThrow('sin señal');
  });
});
