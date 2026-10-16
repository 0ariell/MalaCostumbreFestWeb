import { useEffect, useMemo, useState } from 'react';
import { EVENT_CONTENT as E } from '@/config/event';

function parts(until: number, now: number) {
  const ms = Math.max(0, until - now);
  return [
    [Math.floor(ms / 864e5), 'días'],
    [Math.floor(ms / 36e5) % 24, 'horas'],
    [Math.floor(ms / 6e4) % 60, 'min'],
  ] as const;
}

export default function WebGateScreen({ until }: { until: string }) {
  const target = useMemo(() => new Date(until).getTime(), [until]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const countdown = parts(target, now);
  return (
    <main className="web-gate relative isolate flex min-h-[calc(100svh-56px)] items-start overflow-hidden px-5 pt-8 pb-12 sm:px-8 sm:pt-12 lg:items-center lg:py-16">
      <div className="smoke pointer-events-none absolute inset-0 -z-10 opacity-80" aria-hidden="true" />
      <div className="mx-auto w-full max-w-5xl">
        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.7fr)] lg:gap-20">
          <section>
            <p className="board-mark">{E.name}</p>
            <h1 className="flyer mt-5 max-w-[9ch] text-[clamp(68px,13vw,150px)]">Ya casi.</h1>
            <p className="mt-7 max-w-[34ch] text-[clamp(18px,2.2vw,26px)] text-chrome">Estamos preparando la noche. Volvé cuando termine la cuenta.</p>
          </section>
          <section className="border-t border-line-strong pt-5 lg:border-t-0 lg:border-l lg:pl-8" aria-label="Cuenta regresiva">
            <p className="board-mark">Abrimos en</p>
            <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
              {countdown.map(([value, label]) => (
                <div key={label} className="plate flex min-h-28 flex-col justify-center px-3 text-center sm:min-h-36">
                  <span className="num text-[clamp(34px,5vw,64px)] font-extrabold leading-none">{String(value).padStart(2, '0')}</span>
                  <span className="mt-2 text-xs font-semibold uppercase tracking-[.12em] text-black/60">{label}</span>
                </div>
              ))}
            </div>
            <p className="mt-5 text-sm text-muted">{E.dateLong}</p>
          </section>
        </div>
        <div className="mt-16 flex items-center gap-3 border-t border-line pt-5 text-sm text-muted">
          <span className="size-2 rounded-full bg-chrome" aria-hidden="true" />
          <span>La web vuelve a estar disponible automáticamente.</span>
        </div>
      </div>
    </main>
  );
}
