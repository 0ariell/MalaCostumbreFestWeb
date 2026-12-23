import { describe, expect, it } from 'vitest';
import { bucketLabel, bucketStart, defaultPeriod, fillSeries, netOf, parseScanSummary, parseTxSummary, peakOf, periods } from './insights';
import { pct } from './money';

const party = '2026-11-21T02:00:00.000Z'; // vie 20/11 23:00 en Argentina

describe('períodos', () => {
  it('la noche de la fiesta va de 3 h antes a 12 h después, cada 15 minutos', () => {
    const f = periods(party, Date.parse('2026-10-20T12:00:00Z'))[0];
    expect(f).toMatchObject({ id: 'fiesta', from: '2026-11-20T23:00:00.000Z', to: '2026-11-21T14:00:00.000Z', bucket: '15min' });
  });
  it('se abre en la fiesta solo si estamos en esa noche', () => {
    const night = Date.parse('2026-11-21T04:00:00Z');
    expect(defaultPeriod(periods(party, night), '24h', night)).toBe('fiesta');
    const before = Date.parse('2026-10-20T12:00:00Z');
    expect(defaultPeriod(periods(party, before), '7d', before)).toBe('7d');
    expect(periods(null, before, 'puerta').map((p) => p.id)).toEqual(['6h', '24h', '7d', 'todo']);
  });
});

describe('series', () => {
  it('los días arrancan a la medianoche de Argentina', () => {
    expect(new Date(bucketStart(Date.parse('2026-11-21T02:30:00Z'), 'dia')).toISOString()).toBe('2026-11-20T03:00:00.000Z');
    expect(bucketLabel('2026-11-21T04:15:00Z', '15min')).toBe('01:15');
  });
  it('completa los huecos con ceros', () => {
    const pts = [{ t: '2026-11-21T03:00:00Z', v: 2 }, { t: '2026-11-21T05:00:00Z', v: 1 }];
    const out = fillSeries(pts, 'hora', (t) => ({ t, v: 0 }), null, null, Date.parse('2026-11-21T05:10:00Z'));
    expect(out.map((p) => p.v)).toEqual([2, 0, 1]);
    expect(peakOf(out, (p) => p.v)?.t).toBe('2026-11-21T03:00:00Z');
    expect(peakOf([{ t: 'x', v: 0 }], (p) => p.v)).toBeNull();
  });
  it('con fin fijo muestra la noche entera', () => {
    const out = fillSeries([], '15min', (t) => ({ t, v: 0 }), '2026-11-20T23:00:00.000Z', '2026-11-21T01:00:00.000Z', Date.parse('2026-10-20T00:00:00Z'));
    expect(out).toHaveLength(8);
  });
});

describe('lectura de resúmenes', () => {
  it('transacciones: neto y desgloses', () => {
    const s = parseTxSummary({ bruto: 10000, cantidad: 2, comision: 700, medios: [{ id: 'mp', monto: 10000, cantidad: 2 }], por_barman: [{ nombre: 'Juli', monto: 5, cantidad: 1, anuladas: 1 }] });
    expect(netOf(s)).toBe(9300);
    expect(s.methods[0]).toEqual({ name: 'mp', amount: 10000, count: 2 });
    expect(s.byStaff[0].voided).toBe(1);
  });
  it('escaneos: asistencia y barra', () => {
    const s = parseScanSummary({ vendidas: 200, adentro: 50, qr_total: 180, qr_escaneados: 40, serie: [{ t: 'a', entraron: 3, rechazos: 1 }], barra: { consultas: 4 } });
    expect(pct(s.inside, s.sold)).toBe(25);
    expect([s.qrScanned, s.qrTotal]).toEqual([40, 180]);
    expect(s.series[0]).toEqual({ t: 'a', ok: 3, rejected: 1 });
    expect(s.bar.lookups).toBe(4);
  });
});

describe('etiquetas', () => {
  it('escaneos: los adicionales van aparte, cada uno con lo suyo', () => {
    expect(parseScanSummary({ adicionales: [{ nombre: 'Bus', clase: 'bus', vendidos: 12, usados: 5 }] }).extras).toEqual([{ name: 'Bus', kind: 'bus', sold: 12, used: 5 }]);
    expect(parseScanSummary({}).extras).toEqual([]);
  });
  it('el detalle dice el día y el horario', async () => {
    const { bucketRange } = await import('./insights');
    expect(bucketRange('2026-11-21T04:15:00Z', '15min')).toBe('sáb 21/11, 01:15 a 01:30');
  });
});
