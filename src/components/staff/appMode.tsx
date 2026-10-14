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
  const start = () => { setHolding(true); timer.current = window.setTimeout(() => { setHolding(false); onHold(); }, ms); };
  const stop = () => { setHolding(false); if (timer.current) clearTimeout(timer.current); };
  return (
    <button type="button" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      className={`relative min-h-11 cursor-pointer select-none overflow-hidden rounded-[var(--radius-ctl)] px-3 text-sm text-muted ${className}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 bg-white/15" style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${ms}ms linear` : 'none' }} />
      <span className="relative">{children}</span>
    </button>
  );
}

/** Barra mínima: pantalla completa y aviso de instalar como app. */
export function AppModeButton() {
  const fs = useFullscreen();
  if (fs.full) return null;
  return fs.can
    ? <button type="button" onClick={fs.enter} className="min-h-11 cursor-pointer rounded-[var(--radius-ctl)] border border-line-strong px-3 text-sm font-semibold">⛶ Pantalla completa</button>
    : <span className="text-xs text-muted">Para pantalla completa: Compartir → Agregar a inicio</span>;
}
