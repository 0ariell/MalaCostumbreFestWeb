import { useEffect, useState } from 'react';

export default function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts = [
    [Math.floor(ms / 864e5), 'días'],
    [Math.floor(ms / 36e5) % 24, 'horas'],
    [Math.floor(ms / 6e4) % 60, 'min'],
  ] as const;
  return (
    <div className="flex justify-center gap-2.5" aria-label="Cuenta regresiva">
      {parts.map(([v, l]) => (
        <div key={l} className="min-w-[72px] rounded-xl border border-line-strong bg-surface/70 px-2 py-2.5">
          <b className="num block text-2xl leading-none">{String(v).padStart(l === 'días' ? 1 : 2, '0')}</b>
          <span className="text-[10px] tracking-[.18em] text-muted uppercase">{l}</span>
        </div>
      ))}
    </div>
  );
}
