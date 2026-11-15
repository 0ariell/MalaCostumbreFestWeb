import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * Cifra que cuenta hasta su valor. Se usa solo en lo que más importa (la plata recaudada y el aforo):
 * la primera vez de la sesión sube desde cero; cuando cambia en vivo, va del valor viejo al nuevo y destella.
 * Con "reducir movimiento" muestra el número final de una (el destello de color se mantiene).
 */
export function CountUp({ value, format = (n) => String(Math.round(n)), id }: { value: number; format?: (n: number) => string; id: string }) {
  const key = `mc-count-${id}`;
  const seen = (() => { try { return sessionStorage.getItem(key) === '1'; } catch { return true; } })();
  const [shown, setShown] = useState(() => (seen || reduced() ? value : 0));
  const [tick, setTick] = useState(false);
  const from = useRef(shown);
  const first = useRef(true);

  useEffect(() => {
    const start = from.current;
    const isFirst = first.current;
    first.current = false;
    try { sessionStorage.setItem(key, '1'); } catch { /* sin almacenamiento */ }
    if (start === value) return;
    if (!isFirst) { setTick(true); window.setTimeout(() => setTick(false), 700); }
    if (reduced()) { setShown(value); from.current = value; return; }
    const ms = isFirst ? 900 : 500;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const n = start + (value - start) * ease(p);
      setShown(n); from.current = n;
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, key]);

  return (
    <span className={`count-up ${tick ? 'is-ticking' : ''}`}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
