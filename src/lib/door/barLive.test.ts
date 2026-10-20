import { describe, expect, it } from 'vitest';
import { alivePeers, isNewer, pairCode, parsePair, parseSale, peersLabel, upsertPeer, PEER_TIMEOUT_MS } from './barLive';

const id = '3f2a8c1e-1111-4222-8333-444455556666';

describe('barra en vivo', () => {
  it('el QR de la caja se reconoce y lo demás no', () => {
    expect(parsePair(pairCode(id))).toBe(id);
    expect(parsePair(`  mcbar:${id.toUpperCase()} `)).toBe(id);
    expect(parsePair('MC1.abc.S.123')).toBeNull();
    expect(parsePair('MCBAR:no-es-un-id')).toBeNull();
  });
  it('gana el cambio más nuevo y no se aplica el propio', () => {
    expect(isNewer({ at: 2, from: 'b' }, { at: 1, from: 'a' }, 'a')).toBe(true);
    expect(isNewer({ at: 1, from: 'b' }, { at: 2, from: 'a' }, 'a')).toBe(false);
    expect(isNewer({ at: 5, from: 'a' }, null, 'a')).toBe(false);
    expect(isNewer({ at: 3, from: 'b' }, { at: 3, from: 'a' }, 'c')).toBe(true);
  });
  it('un pedido mal formado se ignora y las cantidades se limpian', () => {
    expect(parseSale({ ref: 'r' } as any)).toBeNull();
    const s = parseSale({ ref: 'r', at: 1, from: 'x', cart: { a: 2, b: 0, c: -1, d: '3' }, client: { nope: 1 }, dniOk: 1 })!;
    expect(s.cart).toEqual({ a: 2, d: 3 });
    expect(s.client).toBeNull();
    expect(s.dniOk).toBe(true);
  });
  it('sabe quién está conectado', () => {
    let peers = upsertPeer([], { device: 'cel', role: 'escaner', name: 'Ana', seen: 1000 });
    peers = upsertPeer(peers, { device: 'cel', role: 'escaner', name: 'Ana', seen: 2000 });
    expect(peers).toHaveLength(1);
    expect(peersLabel(alivePeers(peers, 2000), 'caja')).toBe('En vivo con 1 celular');
    expect(alivePeers(peers, 2000 + PEER_TIMEOUT_MS)).toHaveLength(0);
    expect(peersLabel([{ device: 'pc', role: 'caja', name: 'B', seen: 0 }], 'escaner')).toBe('Conectado a la caja');
    expect(peersLabel([], 'caja')).toBeNull();
  });
});
