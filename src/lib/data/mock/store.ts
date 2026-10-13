import type { DB } from '@/lib/domain/types';
import { createSeed, DEMO_VERSION } from './seed';

/**
 * "Base de datos" del prototipo: vive en el localStorage del navegador.
 * Reemplaza a Supabase mientras no hay backend. Se sincroniza entre pestañas
 * (evento `storage`) para simular el tiempo real: comprás en una pestaña y el
 * panel de la otra se actualiza solo.
 */
const DB_KEY = 'mc-demo-db';
const SESSION_KEY = 'mc-demo-session';

type Listener = () => void;
const listeners = new Set<Listener>();

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string | null) {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* modo privado */ }
}

function load(): DB {
  const raw = safeGet(DB_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === DEMO_VERSION) return parsed;
    } catch { /* datos corruptos: se regeneran */ }
  }
  return createSeed();
}

let db: DB | null = null;
let session: string | null = null;
let sessionLoaded = false;

function emit() { listeners.forEach((l) => l()); }

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DB_KEY) { db = load(); emit(); }
    if (e.key === SESSION_KEY) { session = e.newValue; emit(); }
  });
}

export const store = {
  get(): DB {
    if (!db) db = load();
    return db;
  },
  set(next: DB) {
    db = next;
    safeSet(DB_KEY, JSON.stringify(next));
    emit();
  },
  reset() {
    db = createSeed();
    safeSet(DB_KEY, JSON.stringify(db));
    emit();
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getSession(): string | null {
    if (!sessionLoaded) { session = safeGet(SESSION_KEY); sessionLoaded = true; }
    return session;
  },
  setSession(userId: string | null) {
    session = userId;
    sessionLoaded = true;
    safeSet(SESSION_KEY, userId);
    emit();
  },
};
