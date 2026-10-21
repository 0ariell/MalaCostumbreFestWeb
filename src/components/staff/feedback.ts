/**
 * Aviso al escanear, para no tener que mirar la pantalla en la fila:
 *  - aprobado: dos tonos cortos que suben + una vibración corta;
 *  - rechazado: un zumbido grave más largo + tres vibraciones.
 * Un solo AudioContext para todo (iPhone solo deja sonar después de tocar la pantalla: se activa con el primer toque).
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

if (typeof window !== 'undefined') {
  const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number) {
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.value = freq;
  // Subida y bajada suaves: sin "clic" al empezar y terminar.
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g); g.connect(c.destination);
  o.start(start); o.stop(start + dur + 0.02);
}

export function scanFeedback(ok: boolean) {
  const c = audio();
  if (c) {
    const t = c.currentTime + 0.01;
    if (ok) { tone(c, 880, t, 0.09, 'sine', 0.25); tone(c, 1320, t + 0.1, 0.14, 'sine', 0.25); }
    else { tone(c, 196, t, 0.45, 'square', 0.12); }
  }
  try { navigator.vibrate?.(ok ? 80 : [150, 80, 150, 80, 150]); } catch { /* sin vibración */ }
}

/** Grupo a la espera de "¿cuántos entran?": un toque corto, sin sonido de aprobado todavía. */
export function scanNudge() {
  try { navigator.vibrate?.(40); } catch { /* sin vibración */ }
}
