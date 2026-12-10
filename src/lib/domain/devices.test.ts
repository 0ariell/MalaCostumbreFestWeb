import { describe, expect, it } from 'vitest';
import { ago, boardSummary, deviceHealth, netName, sortDevices } from './devices';
import type { EventDevice } from '@/lib/data/supabase/eventDevices';

const NOW = Date.parse('2026-11-28T03:00:00Z');
const minAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const dev = (over: Partial<EventDevice> = {}): EventDevice => ({
  device: 'cel-1', area: 'puerta', station: 'Puerta 1', operator_name: 'Ana', pending: 0,
  seen_at: minAgo(0.5), confirmed_at: null, battery: 80, charging: false, net: '4g', synced_at: minAgo(0.5), list_at: minAgo(30), ...over,
});

describe('estado de cada celular', () => {
  it('reportó hace poco y sin pendientes: bien', () => {
    const h = deviceHealth(dev(), NOW);
    expect(h).toMatchObject({ state: 'conectado', tone: 'ok', headline: 'Conectado, todo subido', issues: [] });
  });
  it('callado con pendientes: grave (puede tener ingresos que nadie más ve)', () => {
    const h = deviceHealth(dev({ seen_at: minAgo(7), pending: 4 }), NOW);
    expect(h.state).toBe('callado');
    expect(h.tone).toBe('bad');
    expect(h.issues[0].text).toBe('4 sin subir, guardados en el celular');
    expect(h).toMatchObject({ pillTone: 'bad', headline: 'Sin noticias hace 7 min' });
  });
  it('callado sin pendientes: solo para mirar', () => {
    const h = deviceHealth(dev({ seen_at: minAgo(20) }), NOW);
    expect(h).toMatchObject({ tone: 'warn', headline: 'Sin noticias hace 20 min' });
  });
  it('con señal y pendientes recién: subiendo; si siguen después de 5 min, el servidor los rechaza', () => {
    expect(deviceHealth(dev({ pending: 2, synced_at: minAgo(1) }), NOW).issues[0]).toEqual({ tone: 'warn', text: '2 subiendo' });
    const stuck = deviceHealth(dev({ pending: 2, synced_at: minAgo(9) }), NOW);
    expect(stuck.tone).toBe('bad');
    expect(stuck.issues[0].text).toContain('2 sin subir');
  });
  it('batería: aviso con 20 %, grave con 10 %, nada si está cargando o el celular no la informa', () => {
    expect(deviceHealth(dev({ battery: 18 }), NOW).issues).toEqual([{ tone: 'warn', text: 'Batería 18 %' }]);
    expect(deviceHealth(dev({ battery: 18 }), NOW).pillTone).toBe('ok');
    expect(deviceHealth(dev({ battery: 8 }), NOW).tone).toBe('bad');
    expect(deviceHealth(dev({ battery: 8, charging: true }), NOW).issues).toEqual([]);
    expect(deviceHealth(dev({ battery: null }), NOW).issues).toEqual([]);
  });
  it('lista de la puerta de hace más de 6 h: aviso (la barra no tiene lista)', () => {
    expect(deviceHealth(dev({ list_at: minAgo(7 * 60) }), NOW).issues[0].text).toBe('Lista bajada hace 7 h');
    expect(deviceHealth(dev({ area: 'barra', list_at: minAgo(7 * 60) }), NOW).issues).toEqual([]);
  });
  it('de otra noche: aparte y neutro', () => {
    expect(deviceHealth(dev({ seen_at: minAgo(13 * 60) }), NOW)).toMatchObject({ state: 'viejo', tone: 'neutral' });
  });
  it('versión vieja de la web (sin datos nuevos): no inventa problemas', () => {
    const h = deviceHealth(dev({ battery: undefined, charging: undefined, net: undefined, synced_at: undefined, list_at: undefined }), NOW);
    expect(h).toMatchObject({ tone: 'ok', issues: [] });
  });
});

describe('tablero', () => {
  const list = [
    dev({ device: 'a', station: 'Puerta 2' }),
    dev({ device: 'b', area: 'barra', station: 'Barra', seen_at: minAgo(6), pending: 3 }),
    dev({ device: 'c', station: 'Puerta 1', battery: 15 }),
    dev({ device: 'd', station: 'Puerta 3', seen_at: minAgo(20 * 60), pending: 9 }),
  ];
  it('resumen: solo los de esta noche', () => {
    expect(boardSummary(list, NOW)).toEqual({ active: 2, silent: 1, pending: 3, lowBattery: 1, problems: 1 });
  });
  it('orden: problemas, avisos, bien y al final los viejos', () => {
    expect(sortDevices(list, NOW).map((d) => d.device)).toEqual(['b', 'c', 'a', 'd']);
  });
  it('textos', () => {
    expect(ago(0.2)).toBe('recién');
    expect(ago(65)).toBe('hace 1 h 5 min');
    expect(ago(Infinity)).toBe('nunca');
    expect(netName('wifi')).toBe('Wi-Fi');
    expect(netName('4g')).toBe('4G');
    expect(netName(null)).toBeNull();
  });
});
