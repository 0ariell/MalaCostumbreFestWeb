import { describe, expect, it } from 'vitest';
import { dynamicToken, parseToken, staticToken, verifyToken, windowAt } from './qr';

// Clave de verificación K = sha256("abc") en hex (lo que entrega la base con my_ticket_secrets).
const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const ID = '99999999-0000-0000-0000-000000000001';

describe('QR (misma firma que check_in_token en la base)', () => {
  it('firma igual al valor de referencia de la prueba de base (supabase/tests/30_qr.sql)', async () => {
    expect(await staticToken(ID, K)).toBe(`MC1.${ID}.S.0e5840f94c5b`);
  });
  it('la puerta sin señal verifica con la misma clave: rotativo válido, captura vieja vencida, clave falsa rechazada', async () => {
    const now = Date.UTC(2026, 10, 21, 3, 0, 0);
    const token = parseToken(await dynamicToken(ID, K, now))!;
    expect(token.window).toBe(windowAt(now));
    expect(await verifyToken(token, K, now)).toBe('valido');
    expect(await verifyToken(token, K, now + 5 * 60_000)).toBe('vencido');
    expect(await verifyToken(token, 'otra-clave', now)).toBe('firma_invalida');
    expect(await verifyToken(parseToken(await staticToken(ID, K))!, K, now)).toBe('valido_fijo');
  });
});
