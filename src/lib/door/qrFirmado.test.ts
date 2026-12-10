// F7.2: el QR que firma el servidor (supabase/functions/_shared/qrsign.ts) lo comprueba la puerta sin señal.
import { describe, expect, it, vi } from 'vitest';
import { signPending } from '../../../supabase/functions/_shared/qrsign';
import { parseSigned, staticToken, verifySigned } from '@/lib/domain/qr';
import { checkOffline, type DoorEntry, type QrConfig } from './offline';

const T1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const K = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const base: DoorEntry = { ticketId: T1, holderName: 'Ana', holderDni: '40111222', typeName: 'General', status: 'valida', blocked: false, verifyKey: K, qrGen: '0a1b2c3d', usedAt: null };
const list = (e: Partial<DoorEntry> = {}) => new Map([[T1, { ...base, ...e }]]);

/** Simula la base: genera la clave la primera vez, devuelve pendientes y guarda firmas. */
function fakeDb(pending: { ticket_id: string; gen: string }[]) {
  let key: { public_key: string; private_key: string } | null = null;
  const saved: { ticket_id: string; gen: string; sig: string }[] = [];
  const rpc = vi.fn(async (name: string, body: Record<string, unknown>) => {
    if (name === 'qr_worker_pending') return saved.length ? [] : pending;
    if (name === 'qr_worker_key') return key;
    if (name === 'qr_worker_init_key') { key ??= { public_key: body.p_public as string, private_key: body.p_private as string }; return key; }
    if (name === 'qr_worker_save') { saved.push(...(body.p_items as typeof saved)); return (body.p_items as unknown[]).length; }
    throw new Error(name);
  });
  return { rpc: rpc as never, saved, key: () => key! };
}

async function signedToken() {
  const db = fakeDb([{ ticket_id: T1, gen: '0a1b2c3d' }]);
  expect(await signPending(db.rpc)).toBe(1);
  const s = db.saved[0];
  return { token: `MC2.${s.ticket_id}.${s.gen}.${s.sig}`, qr: { mode: 'ambos', publicKey: db.key().public_key } as QrConfig };
}

describe('QR firmado (MC2)', () => {
  it('el servidor firma y la puerta lo comprueba con la clave pública', async () => {
    const { token, qr } = await signedToken();
    expect(token).toMatch(/^MC2\.[0-9a-f-]{36}\.[0-9a-f]{8}\.[A-Za-z0-9_-]{86}$/);
    expect(qr.publicKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await verifySigned(parseSigned(token)!, qr.publicKey!)).toBe('valido');
    expect(await checkOffline(token, list(), Date.now(), qr)).toMatchObject({ ok: true, fijo: true, dni: '40111222' });
  });

  it('firma cambiada, otra clave, otra generación o lista vieja: no pasa', async () => {
    const { token, qr } = await signedToken();
    const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(await checkOffline(tampered, list(), Date.now(), qr)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    const other = await signedToken();
    expect(await checkOffline(token, list(), Date.now(), other.qr)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    expect(await checkOffline(token, list({ qrGen: 'ffffffff' }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    expect(await checkOffline(token, list({ qrGen: undefined }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    expect(await checkOffline(token.replace('MC2.', 'MC2.x'), list(), Date.now(), qr)).toMatchObject({ ok: false, reason: 'formato' });
  });

  it('las reglas de siempre siguen: usada, anulada, bloqueada', async () => {
    const { token, qr } = await signedToken();
    expect(await checkOffline(token, list({ status: 'usada' }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'usada' });
    expect(await checkOffline(token, list({ status: 'anulada' }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'anulada' });
    expect(await checkOffline(token, list({ blocked: true }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'blacklist' });
  });

  it('modo "solo nuevos": el QR de antes no pasa', async () => {
    const { qr } = await signedToken();
    const old = await staticToken(T1, K);
    expect(await checkOffline(old, list(), Date.now(), qr)).toMatchObject({ ok: true });
    expect(await checkOffline(old, list(), Date.now(), { ...qr, mode: 'solo' })).toMatchObject({ ok: false, reason: 'qr_viejo' });
    expect(await checkOffline(old, list({ verifyKey: null }), Date.now(), qr)).toMatchObject({ ok: false, reason: 'qr_viejo' });
  });

  it('sin Ed25519 (o sin clave pública): compara la huella de la firma que trae la lista', async () => {
    const { token } = await signedToken();
    const sig = token.split('.')[3];
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sig));
    const check = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    const noKey: QrConfig = { mode: 'solo', publicKey: null };
    expect(await checkOffline(token, list({ qrCheck: check }), Date.now(), noKey)).toMatchObject({ ok: true });
    // Alguien de la puerta que ve la generación no puede inventar la firma: sin la huella correcta, no pasa.
    const forged = `MC2.${T1}.0a1b2c3d.${'A'.repeat(86)}`;
    expect(await checkOffline(forged, list({ qrCheck: check }), Date.now(), noKey)).toMatchObject({ ok: false, reason: 'firma_invalida' });
    expect(await checkOffline(token, list({ qrCheck: null }), Date.now(), noKey)).toMatchObject({ ok: false, reason: 'firma_invalida' });
  });

  it('una segunda corrida reutiliza la clave guardada (no genera otra)', async () => {
    const db = fakeDb([{ ticket_id: T1, gen: '0a1b2c3d' }]);
    await signPending(db.rpc);
    const first = db.key().public_key;
    db.saved.length = 0;
    await signPending(db.rpc);
    expect(db.key().public_key).toBe(first);
  });
});
