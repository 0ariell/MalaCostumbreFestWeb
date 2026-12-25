import { describe, expect, it } from 'vitest';
import { isSiteGateActive, isSiteGateAllowedPath, needsSiteStorage, normalizeSitePath } from './siteGate';

describe('site gate', () => {
  it.each([
    ['/index.html', '/'],
    ['/login.html', '/login'],
    ['/panel/ventas.html', '/panel/ventas'],
    ['/registro/', '/registro'],
  ])('normaliza %s como %s', (input, expected) => {
    expect(normalizeSitePath(input)).toBe(expected);
  });

  it.each(['/', '/index.html', '/login', '/login.html', '/registro.html', '/restablecer.html', '/panel.html', '/panel/ventas.html', '/staff/puerta.html', '/arrepentimiento', '/terminos.html', '/privacidad', '/qr', '/mi-cuenta.html'])('permite %s durante el cierre', (path) => {
    expect(isSiteGateAllowedPath(path)).toBe(true);
  });

  it('avisa por datos bloqueados solo donde hacen falta', () => {
    for (const path of ['/checkout.html', '/login', '/registro/', '/mi-cuenta', '/premios', '/beneficio', '/panel/ventas', '/staff/puerta']) expect(needsSiteStorage(path)).toBe(true);
    for (const path of ['/', '/terminos', '/privacidad', '/arrepentimiento', '/qr', '/restablecer']) expect(needsSiteStorage(path)).toBe(false);
  });

  it.each(['/premios', '/checkout.html', '/beneficio', '/r/publica'])('protege %s durante el cierre', (path) => {
    expect(isSiteGateAllowedPath(path)).toBe(false);
  });

  it('solo se activa con bandera, fecha válida y futura', () => {
    const now = Date.parse('2026-10-16T20:00:00Z');
    expect(isSiteGateActive({ siteGateEnabled: true, siteGateUntil: '2026-10-16T21:00:00Z' }, now)).toBe(true);
    expect(isSiteGateActive({ siteGateEnabled: false, siteGateUntil: '2026-10-16T21:00:00Z' }, now)).toBe(false);
    expect(isSiteGateActive({ siteGateEnabled: true, siteGateUntil: '2026-10-16T19:00:00Z' }, now)).toBe(false);
    expect(isSiteGateActive({ siteGateEnabled: true, siteGateUntil: 'fecha-invalida' }, now)).toBe(false);
  });
});
