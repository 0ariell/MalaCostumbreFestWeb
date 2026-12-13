import { describe, expect, it } from 'vitest';
import { mfaNeed } from './mfa';

describe('mfaNeed (F9.1)', () => {
  const base = { aal: 'aal1' as const, verifiedFactors: 0, owner: true, askToActivate: true };
  it('con el segundo paso hecho, o sin poder leer el token, sigue', () => {
    expect(mfaNeed({ ...base, aal: 'aal2', verifiedFactors: 1 })).toBe('ok');
    expect(mfaNeed({ ...base, aal: null })).toBe('ok');
  });
  it('si ya lo activó, pide el código (sea o no dueño en esta fecha)', () => {
    expect(mfaNeed({ ...base, verifiedFactors: 1 })).toBe('verificar');
    expect(mfaNeed({ ...base, verifiedFactors: 1, owner: false, askToActivate: false })).toBe('verificar');
  });
  it('un dueño sin activarlo: en el panel se le pide activarlo; en la puerta y la barra no se lo frena', () => {
    expect(mfaNeed(base)).toBe('activar');
    expect(mfaNeed({ ...base, askToActivate: false })).toBe('ok');
  });
  it('alguien que no es dueño y no lo activó: sigue', () => {
    expect(mfaNeed({ ...base, owner: false })).toBe('ok');
  });
});
