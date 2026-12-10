import { afterEach, describe, expect, it } from 'vitest';
import { deviceStatus, netLabel, resetDeviceStatus } from './deviceStatus';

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
