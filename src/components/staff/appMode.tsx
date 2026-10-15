import { useEffect, useRef, useState } from 'react';

/**
 * Modo app para la noche (plan 14 · §9): pantalla completa, pantalla siempre prendida y
 * salir solo manteniendo apretado (para no salirse por error). En iPhone la pantalla completa
 * la da "Agregar a pantalla de inicio" (la app instalada se abre sin barra del navegador).
 */
export function useWakeLock(on = true) {
  useEffect(() => {
    if (!on || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: { release(): Promise<void> } | null = null;
    const get = async () => { try { lock = await (navigator as any).wakeLock.request('screen'); } catch { /* sin permiso o sin batería */ } };
    void get();
    const again = () => { if (document.visibilityState === 'visible') void get(); };
    document.addEventListener('visibilitychange', again);
    return () => { document.removeEventListener('visibilitychange', again); void lock?.release().catch(() => undefined); };
  }, [on]);
}

export function useFullscreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches);
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const can = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  return {
    full, can,
    enter: () => document.documentElement.requestFullscreen?.({ navigationUI: 'hide' } as FullscreenOptions).catch(() => undefined),
    exit: () => (document.fullscreenElement ? document.exitFullscreen().catch(() => undefined) : undefined),
  };
}

/** Botón que se activa manteniéndolo apretado (`ms`); un toque suelto no hace nada. */
export function HoldButton({ ms = 1500, onHold, children, className = '' }: { ms?: number; onHold: () => void; children: React.ReactNode; className?: string }) {
  const timer = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const stop = () => {
    setHolding(false);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const start = () => {
    stop();
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onHold();
    }, ms);
  };
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  return (
    <button type="button" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (e.detail === 0) onHold(); }}
      className={`relative min-h-11 cursor-pointer select-none overflow-hidden rounded-[var(--radius-ctl)] px-3 text-sm text-muted ${className}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 bg-white/15" style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${ms}ms linear` : 'none' }} />
      <span className="relative">{children}<span className="sr-only">. Con teclado, presiona Enter o Espacio una vez.</span></span>
    </button>
  );
}

