import { afterEach, describe, expect, it, vi } from 'vitest';
import { aalOf, ownerMfaOk } from '../../supabase/functions/_shared/mfa.ts';

// F9.1: el control de segundo paso de las funciones del servidor (devolver-pago, conciliar, borrar-cuenta, prueba).
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = (claims: object) => `${b64({ alg: 'HS256' })}.${b64(claims)}.firma`;

describe('aalOf', () => {
  it('lee aal1 / aal2 del token', () => {
    expect(aalOf(token({ sub: 'u', aal: 'aal2' }))).toBe('aal2');
    expect(aalOf(token({ sub: 'u', aal: 'aal1' }))).toBe('aal1');
  });
  it('sin aal o token roto: null', () => {
    expect(aalOf(token({ sub: 'u' }))).toBeNull();
    expect(aalOf('no-es-un-token')).toBeNull();
    expect(aalOf('a.%%%.b')).toBeNull();
  });
});

describe('ownerMfaOk', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('pregunta a la base con el aal del token y solo acepta true', async () => {
    const fetchMock = vi.fn(async () => new Response('true', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await ownerMfaOk('https://x.supabase.co', 'clave', 'u1', token({ aal: 'aal2' }))).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/owner_mfa_ok_for');
    expect(JSON.parse(String(init.body))).toEqual({ p_user: 'u1', p_aal: 'aal2' });
  });
  it('si la base dice que no, falla o no responde: no', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('false', { status: 200 })));
    expect(await ownerMfaOk('https://x', 'k', 'u1', token({ aal: 'aal1' }))).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"x"}', { status: 500 })));
    expect(await ownerMfaOk('https://x', 'k', 'u1', token({ aal: 'aal2' }))).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('sin red'); }));
    expect(await ownerMfaOk('https://x', 'k', 'u1', token({ aal: 'aal2' }))).toBe(false);
  });
});
