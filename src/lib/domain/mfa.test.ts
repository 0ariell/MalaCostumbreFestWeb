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

import { mfaErrorText, tokenAal, verifiedTotp } from './mfa';
describe('tokenAal, verifiedTotp y mfaErrorText', () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  it('lee el nivel del token; si no se puede leer, null', () => {
    expect(tokenAal(`h.${b64({ aal: 'aal2' })}.s`)).toBe('aal2');
    expect(tokenAal(`h.${b64({ aal: 'aal1' })}.s`)).toBe('aal1');
    expect(tokenAal('fake')).toBeNull();
    expect(tokenAal(undefined)).toBeNull();
  });
  it('solo cuentan los factores TOTP verificados', () => {
    expect(verifiedTotp([{ status: 'verified', factor_type: 'totp' }, { status: 'unverified', factor_type: 'totp' }, { status: 'verified', factor_type: 'phone' }])).toHaveLength(1);
  });
  it('traduce los errores del código', () => {
    expect(mfaErrorText('mfa_verification_failed', 'x')).toMatch(/no coincide/);
    expect(mfaErrorText('mfa_totp_enroll_not_enabled', 'x')).toMatch(/no está habilitada/);
    expect(mfaErrorText('otro', 'genérico')).toBe('genérico');
  });
});
