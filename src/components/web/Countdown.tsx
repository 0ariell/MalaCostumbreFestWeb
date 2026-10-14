import { useEffect, useState } from 'react';

/** "Faltan 38 días · 23 h": en una línea, como en un flyer, no en cajitas. */
export default function Countdown({ to, initialNow }: { to: string; initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return <span>Es hoy</span>;
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24;
  return <span className="num">Faltan {d} {d === 1 ? 'día' : 'días'} · {h} h</span>;
}
