import { describe, expect, it } from 'vitest';
import { parseScanTotals, parseScans, reasonLabel, resultText, topReasons } from './scans';

const row = (o: Record<string, unknown>) => parseScans([{ id: 1, hora: '2026-11-21T03:00:00Z', lugar: 'puerta', accion: 'ingreso', ok: true, quien: 'Rami', ...o }])[0];

describe('escaneos de QR', () => {
  it('lee las filas del servidor', () => {
    const s = row({ nombre: 'Ana', dni: '30111222', saldo: 5000, vip: true, puesto: 'Puerta 1' });
    expect(s).toMatchObject({ place: 'puerta', ok: true, name: 'Ana', dni: '30111222', balance: 5000, vip: true, gate: 'Puerta 1', who: 'Rami' });
  });
  it('cuenta el resultado en palabras de la noche', () => {
    expect(resultText(row({}))).toBe('Entró');
    expect(resultText(row({ ok: false, motivo: 'usada' }))).toBe('Ya había entrado');
    expect(resultText(row({ ok: false, motivo: 'firma_invalida' }))).toBe('QR trucho');
    expect(resultText(row({ accion: 'grupo', grupo: 4 }))).toBe('Grupo de 4: eligió cuántos entran');
    expect(resultText(row({ accion: 'grupo_ingreso', grupo: 4, entraron: 2 }))).toBe('Entraron 2 de 4');
    expect(resultText(row({ lugar: 'barra', accion: 'consulta' }))).toBe('Válido');
    expect(reasonLabel('algo_nuevo')).toBe('algo_nuevo');
  });
  it('ordena los motivos de rechazo', () => {
    const t = parseScanTotals({ total: 9, validos: 5, invalidos: 4, motivos: { vencido: 1, usada: 3 } });
    expect(topReasons(t).map((r) => r.reason)).toEqual(['usada', 'vencido']);
    expect(parseScanTotals(null).total).toBe(0);
  });
});
