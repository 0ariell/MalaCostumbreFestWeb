/**
 * Canal en vivo entre equipos (Supabase Realtime, "broadcast" sobre websocket).
 * Sin biblioteca: habla el protocolo de Phoenix que usa Realtime (unirse, latido, mensajes).
 * Canales privados: el servidor deja entrar según las reglas de la base (realtime.messages), con la sesión del usuario.
 * Si se corta, se reconecta solo. Nada de esto guarda datos: las ventas se siguen registrando por su lado.
 */
import { supabaseKey, supabaseUrl } from '@/config/supabase';

export type LiveStatus = 'conectando' | 'conectado' | 'sin_conexion' | 'sin_permiso';
export interface LiveChannel { send(event: string, payload: Record<string, unknown>): boolean; close(): void }
interface Options {
  topic: string;
  token: () => Promise<string | null>;
  onMessage: (event: string, payload: Record<string, any>) => void;
  onStatus?: (status: LiveStatus) => void;
  /** Para pruebas: otra implementación de WebSocket. */
  socket?: typeof WebSocket;
}

const HEARTBEAT_MS = 25_000;
const TOKEN_MS = 4 * 60_000;
const BACKOFF = [1000, 2000, 5000, 10_000];

export const liveUrl = () => `${supabaseUrl.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(supabaseKey)}&vsn=1.0.0`;

export function openLiveChannel({ topic, token, onMessage, onStatus, socket }: Options): LiveChannel {
  const Sock = socket ?? WebSocket;
  const full = `realtime:${topic}`;
  let ws: WebSocket | null = null;
  let ref = 0;
  let joinRef = '';
  let joined = false;
  let closed = false;
  let tries = 0;
  let beat: ReturnType<typeof setInterval> | undefined, renew: ReturnType<typeof setInterval> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
  const status = (s: LiveStatus) => onStatus?.(s);
  const push = (msg: Record<string, unknown>) => { if (ws?.readyState === 1) { ws.send(JSON.stringify(msg)); return true; } return false; };

  const stop = () => { clearInterval(beat); clearInterval(renew); clearTimeout(retry); };
  const again = () => {
    stop(); joined = false;
    if (closed) return;
    status('sin_conexion');
    retry = setTimeout(connect, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
  };

  async function connect() {
    if (closed) return;
    const access = await token();
    if (!access) { status('sin_permiso'); return; }
    status('conectando');
    try { ws = new Sock(liveUrl()); } catch { again(); return; }
    ws.onopen = () => {
      joinRef = String(++ref);
      push({ topic: full, event: 'phx_join', ref: joinRef, join_ref: joinRef,
        payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: true }, access_token: access } });
      beat = setInterval(() => push({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), HEARTBEAT_MS);
      // La sesión se renueva: el canal se entera para no cortarse.
      renew = setInterval(async () => {
        const t = await token();
        if (t) push({ topic: full, event: 'access_token', payload: { access_token: t }, ref: String(++ref), join_ref: joinRef });
      }, TOKEN_MS);
    };
    ws.onmessage = (e) => {
      let m: { topic?: string; event?: string; ref?: string; payload?: any };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.topic !== full) return;
      if (m.event === 'phx_reply' && m.ref === joinRef) {
        if (m.payload?.status === 'ok') { joined = true; tries = 0; status('conectado'); }
        // Sin permiso: no insistir. Otro error (por ejemplo, el servidor preparándose): reintentar.
        else if (/unauthori[sz]ed|permission/i.test(String(m.payload?.response?.reason ?? ''))) { status('sin_permiso'); closed = true; stop(); ws?.close(); }
        else ws?.close();
        return;
      }
      if (m.event === 'phx_error' || m.event === 'phx_close') { ws?.close(); return; }
      if (m.event === 'system' && m.payload?.status === 'error') { status('sin_permiso'); return; }
      if (m.event === 'broadcast' && m.payload?.event) onMessage(m.payload.event, m.payload.payload ?? {});
    };
    ws.onclose = () => again();
    ws.onerror = () => { try { ws?.close(); } catch { /* */ } };
  }

  void connect();
  return {
    send(event, payload) {
      if (!joined) return false;
      return push({ topic: full, event: 'broadcast', ref: String(++ref), join_ref: joinRef, payload: { type: 'broadcast', event, payload } });
    },
    close() {
      closed = true; stop();
      if (joined) push({ topic: full, event: 'phx_leave', payload: {}, ref: String(++ref), join_ref: joinRef });
      try { ws?.close(); } catch { /* */ }
    },
  };
}
