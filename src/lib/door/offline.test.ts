import { describe, expect, it } from 'vitest';
import { dynamicToken, signToken, staticToken, windowAt } from '@/lib/domain/qr';
import { admitOffline, applyConfirmedGroupAdmissions, checkOffline, groupInfo, placeOfGate, qrCounts, shouldRecordOffline, type DoorEntry } from './offline';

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
  it('bus: el pasaje no pasa la puerta y la entrada no sube al bus, ni a mano; en su lugar sí', async () => {
    const t = await dynamicToken('t1', K, now);
    expect(await checkOffline(t, list({ place: 'bus' as const }), now)).toMatchObject({ ok: false, reason: 'es_bus' });
    expect(await checkOffline(t, list({ place: 'bus' as const }), now, undefined, 'bus')).toMatchObject({ ok: true });
    expect(await checkOffline(t, list(), now, undefined, 'bus')).toMatchObject({ ok: false, reason: 'no_es_bus' });
    expect(admitOffline({ ...base, place: 'bus' as const })).toMatchObject({ ok: false, reason: 'es_bus' });
    expect(admitOffline({ ...base, place: 'bus' as const }, false, now, 'bus')).toMatchObject({ ok: true });
    expect(admitOffline(base, false, now, 'bus')).toMatchObject({ ok: false, reason: 'no_es_bus' });
    const group = new Map<string, DoorEntry>([['t1', { ...base, passId: 't1', place: 'bus' as const }], ['t2', { ...base, ticketId: 't2', passId: 't1', place: 'bus' as const }]]);
    expect(await checkOffline(t, group, now)).toMatchObject({ ok: false, reason: 'es_bus' });
    expect([placeOfGate(' BUS '), placeOfGate('Puerta 1'), placeOfGate('retiro')]).toEqual(['bus', 'puerta', 'retiro']);
    // Lista guardada con la web anterior (marca `bus`, sin `place`): el pasaje sigue sin pasar la puerta.
    expect(await checkOffline(t, list({ bus: true } as Partial<DoorEntry>), now)).toMatchObject({ ok: false, reason: 'es_bus' });
    expect(placeOfGate('Estacionamiento')).toBe('estacionamiento');
    expect(admitOffline({ ...base, place: 'estacionamiento' }, false, now)).toMatchObject({ ok: false, reason: 'es_estacionamiento' });
    expect(admitOffline(base, false, now, 'estacionamiento')).toMatchObject({ ok: false, reason: 'no_es_estacionamiento' });
    // Entre adicionales tampoco se mezclan: con el QR del vaso no se sube al bus.
    expect(admitOffline({ ...base, place: 'retiro' }, false, now, 'bus')).toMatchObject({ ok: false, reason: 'es_retiro' });
    expect(admitOffline({ ...base, place: 'retiro' }, false, now, 'retiro')).toMatchObject({ ok: true });
  });
  it('QR fijo del mail pasa marcado para pedir DNI', async () => {
    expect(await checkOffline(await staticToken('t1', K), list(), now)).toMatchObject({ ok: true, fijo: true, dni: '40111222' });
  });
  it('titular de un grupo: muestra cuántos quedan sin hacer entrar a nadie', async () => {
    const g = new Map<string, DoorEntry>([
      ['t1', { ...base, passId: 't1', vip: true }],
      ['t2', { ...base, ticketId: 't2', holderName: 'Acompañante 1 de Ana', holderDni: '—', passId: 't1', status: 'usada' }],
      ['t3', { ...base, ticketId: 't3', holderName: 'Acompañante 2 de Ana', holderDni: '—', passId: 't1' }],
    ]);
    const verdict = await checkOffline(await dynamicToken('t1', K, now), g, now);
    expect(verdict).toMatchObject({ ok: true, vip: true, group: { size: 3, used: 1, remaining: 2, pending: true } });
    expect(shouldRecordOffline(verdict)).toBe(false);
    expect(groupInfo(g.values(), 't1')).toEqual({ passId: 't1', size: 3, used: 1, remaining: 2 });
  });
  it('actualiza solo el miembro que el servidor admitió cuando la lista local está atrasada', () => {
    const entries: DoorEntry[] = [
      { ...base, passId: 't1' },
      { ...base, ticketId: 't2', passId: 't1' },
      { ...base, ticketId: 't3', passId: 't1' },
      { ...base, ticketId: 'otro', passId: 'otro' },
    ];
    const at = '2026-10-15T03:00:00.123Z';
    const updated = applyConfirmedGroupAdmissions(entries, 't1', [
      { ticketId: 't3', at }, { ticketId: 'otro', at },
    ]);
    expect(updated.map(({ ticketId, status, usedAt }) => ({ ticketId, status, usedAt }))).toEqual([
      { ticketId: 't1', status: 'valida', usedAt: null },
      { ticketId: 't2', status: 'valida', usedAt: null },
      { ticketId: 't3', status: 'usada', usedAt: at },
      { ticketId: 'otro', status: 'valida', usedAt: null },
    ]);
  });
  it('QR gratis después de la hora límite no pasa', async () => {
    const late = list({ deadline: new Date(now - 60_000).toISOString() });
    expect(await checkOffline(await dynamicToken('t1', K, now), late, now)).toMatchObject({ ok: false, reason: 'horario' });
    const early = list({ deadline: new Date(now + 60_000).toISOString() });
    expect(await checkOffline(await dynamicToken('t1', K, now), early, now)).toMatchObject({ ok: true });
  });
});

describe('QR escaneados', () => {
  const e = (ticketId: string, status: 'valida' | 'usada' | 'anulada', passId?: string) => ({ ticketId, status, passId, holderName: '', holderDni: '', typeName: '', blocked: false, verifyKey: '', usedAt: null });
  it('un grupo cuenta como un QR, y basta que entre uno para que esté escaneado', () => {
    expect(qrCounts([e('a', 'usada'), e('b', 'valida'), e('g', 'valida', 'g'), e('g2', 'usada', 'g'), e('g3', 'valida', 'g'), e('x', 'anulada')])).toEqual({ total: 3, scanned: 2 });
  });
});
