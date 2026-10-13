import { describe, expect, it } from 'vitest';
import { dynamicToken, signToken, staticToken, windowAt } from '@/lib/domain/qr';
import { checkOffline, type DoorEntry } from './offline';

const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const base: DoorEntry = { ticketId: 't1', holderName: 'Ana', holderDni: '40111222', typeName: 'General', status: 'valida', blocked: false, verifyKey: K, usedAt: null };
const list = (e: Partial<DoorEntry> = {}) => new Map([['t1', { ...base, ...e }]]);
const now = Date.UTC(2026, 10, 21, 3, 0, 0);

describe('puerta sin señal', () => {
  it('QR rotativo válido pasa; reloj adelantado una ventana también', async () => {
    expect(await checkOffline(await dynamicToken('t1', K, now), list(), now)).toMatchObject({ ok: true, fijo: false });
    expect(await checkOffline(await signToken('t1', K, windowAt(now) + 1), list(), now)).toMatchObject({ ok: true });
  });
  it('captura vieja, firma falsa, ya usada, anulada y bloqueada no pasan', async () => {
    expect(await checkOffline(await signToken('t1', K, windowAt(now) - 4), list(), now)).toMatchObject({ ok: false, reason: 'vencido' });
    expect(await checkOffline(await dynamicToken('t1', 'otra', now), list(), now)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    expect(await checkOffline(await dynamicToken('t1', K, now), list({ status: 'usada' }), now)).toMatchObject({ ok: false, reason: 'usada' });
    expect(await checkOffline(await dynamicToken('t1', K, now), list({ status: 'anulada' }), now)).toMatchObject({ ok: false, reason: 'anulada' });
    expect(await checkOffline(await dynamicToken('t1', K, now), list({ blocked: true }), now)).toMatchObject({ ok: false, reason: 'blacklist' });
    expect(await checkOffline('hola', list(), now)).toMatchObject({ ok: false, reason: 'formato' });
    expect(await checkOffline(await dynamicToken('t9', K, now), list(), now)).toMatchObject({ ok: false, reason: 'no_existe' });
  });
  it('QR fijo del mail pasa marcado para pedir DNI', async () => {
    expect(await checkOffline(await staticToken('t1', K), list(), now)).toMatchObject({ ok: true, fijo: true, dni: '40111222' });
  });
});
