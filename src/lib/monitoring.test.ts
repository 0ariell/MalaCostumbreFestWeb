import { describe, expect, it } from 'vitest';
import { scrub } from './monitoring';

describe('scrub: nada personal sale en un reporte de error', () => {
  it('tacha mails, DNIs, teléfonos, tokens y claves', () => {
    const out = scrub('Ana ana.perez@gmail.com DNI 40.123.456 y 40123456 tel +54 11 5555-1234 jwt eyJhbGciOi.eyJzdWIi.sig clave APP_USR-123-abc sb_secret_xyz');
    expect(out).not.toMatch(/ana\.perez|40\.123\.456|40123456|5555|eyJ|APP_USR|sb_secret/);
    expect(out).toContain('[mail]');
    expect(out).toContain('[dni]');
  });
});
