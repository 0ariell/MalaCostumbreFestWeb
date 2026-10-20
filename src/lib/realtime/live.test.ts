import { afterEach, describe, expect, it, vi } from 'vitest';
import { openLiveChannel, type LiveStatus } from './live';

class FakeSocket {
  static last: FakeSocket;
  readyState = 0; sent: any[] = [];
  onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; onerror?: () => void;
  constructor(public url: string) { FakeSocket.last = this; setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.(); }
  reply(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

afterEach(() => vi.useRealTimers());

describe('canal en vivo', () => {
  it('se une al canal privado con la sesión, recibe y manda mensajes', async () => {
    const got: [string, any][] = []; const st: LiveStatus[] = [];
    const ch = openLiveChannel({ topic: 'bar:1', token: async () => 'jwt', onMessage: (e, p) => got.push([e, p]), onStatus: (s) => st.push(s), socket: FakeSocket as any });
    await new Promise((r) => setTimeout(r, 5));
    const sock = FakeSocket.last;
    expect(sock.url).toContain('/realtime/v1/websocket?apikey=');
    const join = sock.sent[0];
    expect(join).toMatchObject({ topic: 'realtime:bar:1', event: 'phx_join', payload: { access_token: 'jwt', config: { private: true } } });
    expect(ch.send('sale', { a: 1 })).toBe(false);            // todavía no se unió
    sock.reply({ topic: 'realtime:bar:1', event: 'phx_reply', ref: join.ref, payload: { status: 'ok' } });
    expect(st.at(-1)).toBe('conectado');
    expect(ch.send('sale', { a: 1 })).toBe(true);
    expect(sock.sent.at(-1)).toMatchObject({ event: 'broadcast', payload: { type: 'broadcast', event: 'sale', payload: { a: 1 } } });
    sock.reply({ topic: 'realtime:bar:1', event: 'broadcast', payload: { type: 'broadcast', event: 'hello', payload: { device: 'x' } } });
    sock.reply({ topic: 'realtime:otro', event: 'broadcast', payload: { type: 'broadcast', event: 'hello', payload: {} } });
    expect(got).toEqual([['hello', { device: 'x' }]]);
    ch.close();
  });
  it('si el servidor no lo deja entrar, avisa y no reintenta', async () => {
    const st: LiveStatus[] = [];
    openLiveChannel({ topic: 'bar:2', token: async () => 'jwt', onMessage: () => {}, onStatus: (s) => st.push(s), socket: FakeSocket as any });
    await new Promise((r) => setTimeout(r, 5));
    const sock = FakeSocket.last;
    sock.reply({ topic: 'realtime:bar:2', event: 'phx_reply', ref: sock.sent[0].ref, payload: { status: 'error', response: { reason: 'Unauthorized: You do not have permissions' } } });
    expect(st.at(-1)).toBe('sin_permiso');
  });
  it('un error pasajero del servidor no corta: reintenta', async () => {
    const st: LiveStatus[] = [];
    openLiveChannel({ topic: 'bar:4', token: async () => 'jwt', onMessage: () => {}, onStatus: (s) => st.push(s), socket: FakeSocket as any });
    await new Promise((r) => setTimeout(r, 5));
    const sock = FakeSocket.last;
    sock.reply({ topic: 'realtime:bar:4', event: 'phx_reply', ref: sock.sent[0].ref, payload: { status: 'error', response: { reason: 'MissingPartition' } } });
    expect(st.at(-1)).toBe('sin_conexion');
    await new Promise((r) => setTimeout(r, 1100));
    expect(FakeSocket.last).not.toBe(sock);
  });
  it('sin sesión no se conecta', async () => {
    const st: LiveStatus[] = [];
    openLiveChannel({ topic: 'bar:3', token: async () => null, onMessage: () => {}, onStatus: (s) => st.push(s), socket: FakeSocket as any });
    await new Promise((r) => setTimeout(r, 5));
    expect(st).toEqual(['sin_permiso']);
  });
});
