/**
 * Deshacer / rehacer del editor de la web: historial en memoria mientras dura la sesión del editor (no se guarda).
 * Puro, para poder probarlo. Escribir en un mismo campo seguido cuenta como un solo paso (`key` + MERGE_MS).
 */
export interface History<T> { past: T[]; present: T; future: T[]; key: string | null; at: number }

export const HISTORY_LIMIT = 100;
export const MERGE_MS = 1200;

export const historyOf = <T,>(present: T): History<T> => ({ past: [], present, future: [], key: null, at: 0 });

/** Un cambio nuevo. Con la misma `key` que el anterior y enseguida, se suma a ese paso (tipear una frase = un paso). */
export function record<T>(h: History<T>, next: T, key: string | null = null, now = Date.now()): History<T> {
  if (next === h.present) return h;
  if (key && key === h.key && now - h.at < MERGE_MS) return { ...h, present: next, future: [], at: now };
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [], key, at: now };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], key: null, at: 0 };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), key: null, at: 0 };
}

export const canUndo = (h: History<unknown>) => h.past.length > 0;
export const canRedo = (h: History<unknown>) => h.future.length > 0;
