import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '@/lib/data/auth';
import { openLiveChannel, type LiveChannel, type LiveStatus } from '@/lib/realtime/live';
import { alivePeers, HELLO_EVERY_MS, liveTopic, parseSale, upsertPeer, type LivePeer, type LiveRole, type LiveSale } from '@/lib/door/barLive';

/** Un id por pestaña: distingue este equipo de los otros conectados a la misma caja. */
function deviceId() {
  try {
    const k = 'mc-bar-device';
    const v = sessionStorage.getItem(k) ?? crypto.randomUUID();
    sessionStorage.setItem(k, v);
    return v;
  } catch { return crypto.randomUUID(); }
}

/**
 * Conecta este equipo al canal en vivo de una caja. Cada equipo avisa que está ("hello") cada 15 s;
 * el que llega pide el pedido en curso y los demás se lo mandan. Los cambios del pedido viajan enteros ("sale")
 * y "done" avisa que se cobró.
 */
export function useBarLive({ shiftId, role, name, current, onSale, onDone }: {
  shiftId: string | null; role: LiveRole; name: string;
  current: () => LiveSale | null; onSale: (s: LiveSale) => void; onDone: (text: string) => void;
}) {
  const [me] = useState(deviceId);
  const [status, setStatus] = useState<LiveStatus | 'apagado'>('apagado');
  const [peers, setPeers] = useState<LivePeer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const ch = useRef<LiveChannel | null>(null);
  const cb = useRef({ current, onSale, onDone, name });
  cb.current = { current, onSale, onDone, name };

  useEffect(() => {
    setPeers([]);
    if (!shiftId) { setStatus('apagado'); return; }
    const hello = (want = false) => ch.current?.send('hello', { device: me, role, name: cb.current.name, want });
    const channel = openLiveChannel({
      topic: liveTopic(shiftId),
      token: () => auth.accessToken(),
      onStatus: (s) => { setStatus(s); if (s === 'conectado') hello(true); },
      onMessage: (event, p) => {
        if (event === 'hello' && typeof p.device === 'string' && p.device !== me) {
          setPeers((x) => upsertPeer(x, { device: p.device, role: p.role === 'escaner' ? 'escaner' : 'caja', name: String(p.name ?? ''), seen: Date.now() }));
          if (p.want) {
            hello();
            const s = cb.current.current();
            if (s && (Object.keys(s.cart).length || s.client)) channel.send('sale', s as unknown as Record<string, unknown>);
          }
        }
        if (event === 'bye' && typeof p.device === 'string') setPeers((x) => x.filter((y) => y.device !== p.device));
        if (event === 'sale') { const s = parseSale(p); if (s && s.from !== me) cb.current.onSale(s); }
        if (event === 'done' && typeof p.text === 'string' && p.from !== me) cb.current.onDone(p.text.slice(0, 200));
      },
    });
    ch.current = channel;
    const beat = setInterval(() => { hello(); setNow(Date.now()); }, HELLO_EVERY_MS);
    const bye = () => channel.send('bye', { device: me });
    window.addEventListener('pagehide', bye);
    return () => { bye(); clearInterval(beat); window.removeEventListener('pagehide', bye); channel.close(); ch.current = null; };
  }, [shiftId, role, me]);

  const publish = useCallback((s: Omit<LiveSale, 'from'>) => { ch.current?.send('sale', { ...s, from: me }); }, [me]);
  const done = useCallback((text: string) => { ch.current?.send('done', { text, from: me }); }, [me]);
  return { me, status, peers: alivePeers(peers, Math.max(now, Date.now() - 1)), publish, done };
}
