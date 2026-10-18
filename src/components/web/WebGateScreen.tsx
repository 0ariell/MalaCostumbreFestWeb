import { useEffect, useMemo, useState } from 'react';

const UNITS = [
  { key: 'd', label: 'días', size: 864e5, mod: 0 },
  { key: 'h', label: 'horas', size: 36e5, mod: 24 },
  { key: 'm', label: 'minutos', size: 6e4, mod: 60 },
  { key: 's', label: 'segundos', size: 1e3, mod: 60 },
] as const;

function parts(until: number, now: number) {
  const ms = Math.max(0, until - now);
  return UNITS.map((u) => {
    const whole = Math.floor(ms / u.size);
    return { ...u, value: u.mod ? whole % u.mod : whole };
  });
}

/** El número cambia con un corte corto hacia arriba: se nota cada segundo sin distraer. */
function Digit({ value, className }: { value: string; className: string }) {
  return <div className={`${className} overflow-hidden`}><div key={value} className="tick-in">{value}</div></div>;
}

/** Web cerrada: la cuenta regresiva es la protagonista, en la voz de flyer. Los segundos corren para que se note que está viva. */
export default function WebGateScreen({ until }: { until: string }) {
  const target = useMemo(() => new Date(until).getTime(), [until]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const units = parts(target, now);
  const seconds = units[3].value;
  // Cerrada = secreta: ni la fecha ni el lugar de la fiesta, tampoco en la pestaña del navegador.
  useEffect(() => {
    const before = document.title;
    document.title = 'Mala Costumbre';
    return () => { document.title = before; };
  }, []);
  // Los lectores de pantalla oyen el tiempo restante una vez por minuto, no cada segundo.
  const spoken = units.slice(0, 3).map((u) => `${u.value} ${u.label}`).join(', ');
  const minuteKey = Math.floor(now / 6e4);
  return (
    <main className="web-gate relative isolate flex min-h-[calc(100svh-56px)] flex-col justify-center overflow-hidden px-5 py-12 sm:px-8 lg:py-16">
      <div className="smoke pointer-events-none absolute inset-0 -z-10 opacity-80" aria-hidden="true" />
      <div className="board-frame mx-auto w-full max-w-6xl lg:p-12">
        <h1 className="flyer text-[clamp(44px,8vw,96px)]">Ya casi.</h1>
        <p className="mt-4 max-w-[36ch] text-[clamp(17px,2vw,24px)] text-chrome">Estamos preparando la noche. La web se abre sola cuando llegue a cero.</p>

        <section aria-label="Cuenta regresiva" className="mt-10 sm:mt-14">
          <p key={minuteKey} className="sr-only">Faltan {spoken}</p>
          <div aria-hidden="true" className="grid grid-cols-4 items-start gap-x-3 sm:gap-x-6">
            {units.map((u, i) => (
              <div key={u.key} style={{ animationDelay: `${i * 90}ms` }} className={`content-appear min-w-0 ${i ? 'border-l border-line pl-3 sm:pl-6' : ''}`}>
                <Digit value={String(u.value).padStart(2, '0')} className={`flyer num leading-[.9] ${u.key === 's' ? 'text-chrome' : 'text-white'} text-[clamp(56px,19vw,260px)]`} />
                <div className="mt-3 text-sm font-semibold text-muted sm:text-base">{u.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* La aguja de los segundos: una línea cromo que recorre el ancho cada minuto */}
        <div aria-hidden="true" className="relative mt-12 h-px bg-line-strong sm:mt-16">
          <div className="absolute inset-y-0 left-0 w-full origin-left bg-chrome transition-transform duration-1000 ease-linear" style={{ transform: `scaleX(${seconds === 0 ? 0 : seconds / 60})`, transitionDuration: seconds === 0 ? '0ms' : undefined }} />
          <span className="absolute -top-[5px] size-[11px] rounded-full bg-chrome transition-[left] duration-1000 ease-linear" style={{ left: `calc(${seconds / 60 * 100}% - 5px)`, transitionDuration: seconds === 0 ? '0ms' : undefined }} />
        </div>
      </div>
    </main>
  );
}
