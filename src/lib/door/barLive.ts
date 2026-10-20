/**
 * Barra en vivo: el pedido que se está armando se comparte entre los equipos de una misma caja
 * (por ejemplo, un celular que escanea y una compu que cobra). Lógica pura: qué se manda, qué gana y quién está conectado.
 */
import type { BarClient } from './bar';

export type LiveRole = 'caja' | 'escaner';
/** El pedido en curso. Gana el cambio más nuevo; los equipos lo reemplazan entero. */
export interface LiveSale { cart: Record<string, number>; client: BarClient | null; perkId: string | null; dniOk: boolean; ref: string; at: number; from: string }
export interface LivePeer { device: string; role: LiveRole; name: string; seen: number }

/** Un equipo deja de contar como conectado si no se reporta en este tiempo. */
export const PEER_TIMEOUT_MS = 40_000;
export const HELLO_EVERY_MS = 15_000;
const PAIR_PREFIX = 'MCBAR:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const liveTopic = (shiftId: string) => `bar:${shiftId}`;
/** Lo que muestra la caja en su QR para que un celular se conecte. */
export const pairCode = (shiftId: string) => `${PAIR_PREFIX}${shiftId}`;
/** Si lo escaneado es el QR de una caja, devuelve su id. */
export function parsePair(raw: string): string | null {
  const t = raw.trim();
  if (!t.toUpperCase().startsWith(PAIR_PREFIX)) return null;
  const id = t.slice(PAIR_PREFIX.length);
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** ¿Hay que aplicar lo que llegó? Solo si es más nuevo que lo que hay y vino de otro equipo. */
export function isNewer(incoming: Pick<LiveSale, 'at' | 'from'>, current: Pick<LiveSale, 'at' | 'from'> | null, me: string): boolean {
  if (incoming.from === me) return false;
  if (!current) return true;
  return incoming.at > current.at || (incoming.at === current.at && incoming.from > current.from);
}

/** Valida un pedido que llegó por el canal: lo que no tiene forma de pedido se ignora. */
export function parseSale(p: Record<string, any>): LiveSale | null {
  if (typeof p?.ref !== 'string' || typeof p?.at !== 'number' || typeof p?.from !== 'string' || typeof p?.cart !== 'object' || !p.cart) return null;
  const cart: Record<string, number> = {};
  for (const [k, v] of Object.entries(p.cart)) { const n = Math.floor(Number(v)); if (n > 0 && n < 1000) cart[k] = n; }
  const c = p.client;
  const client: BarClient | null = c && typeof c.ticketId === 'string' && typeof c.name === 'string' ? c : null;
  return { cart, client, perkId: typeof p.perkId === 'string' ? p.perkId : null, dniOk: !!p.dniOk, ref: p.ref, at: p.at, from: p.from };
}

export function upsertPeer(peers: LivePeer[], peer: LivePeer): LivePeer[] {
  return [...peers.filter((x) => x.device !== peer.device), peer];
}
export const alivePeers = (peers: LivePeer[], now: number) => peers.filter((p) => now - p.seen < PEER_TIMEOUT_MS);

/** Texto corto para la cabecera: con quién está conectado este equipo. */
export function peersLabel(peers: LivePeer[], role: LiveRole): string | null {
  if (!peers.length) return null;
  const scanners = peers.filter((p) => p.role === 'escaner').length;
  const cajas = peers.filter((p) => p.role === 'caja').length;
  if (role === 'escaner') return cajas ? 'Conectado a la caja' : null;
  const parts = [scanners ? (scanners === 1 ? '1 celular' : `${scanners} celulares`) : '', cajas ? (cajas === 1 ? 'otra pantalla' : `${cajas} pantallas`) : ''].filter(Boolean);
  return parts.length ? `En vivo con ${parts.join(' y ')}` : null;
}
