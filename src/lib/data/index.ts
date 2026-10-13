import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Api } from './api';
import { auth, authStore } from './auth';
import { remoteStore as store } from './supabase/store';
import { supabaseApi } from './supabase/commands';
import type { DB, Profile, Role } from '@/lib/domain/types';
import { can, type Permission } from '@/lib/domain/permissions';

/**
 * Punto único de acceso a datos para la interfaz.
 *   api      → comandos (escrituras), mismo contrato en mock y en producción.
 *   useDB    → lecturas reactivas. En producción se reemplaza por consultas a Supabase
 *              + Realtime con la misma firma, sin tocar los componentes.
 */
export const DATA_SOURCE = 'supabase' as const;
export const api: Api = supabaseApi;
export const isDemo = false;

const getDB = () => store.get();

export function useDB(): DB;
export function useDB<T>(select: (db: DB) => T, deps?: unknown[]): T;
export function useDB<T>(select?: (db: DB) => T, deps: unknown[] = []) {
  const db = useSyncExternalStore(store.subscribe, getDB, getDB);
  useEffect(() => { void store.ensure(); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (select ? select(db) : db), [db, ...deps]);
}

export interface LoadState {
  /** Ya hay datos (de la base o de la caché del dispositivo). Antes de esto: esqueleto, nunca "vacío". */
  ready: boolean;
  /** Hay un pedido en curso (con `ready`, es una actualización en segundo plano). */
  loading: boolean;
  /** Mensaje para la persona si la última carga falló. */
  error: string;
  retry: () => void;
}
const getStatus = () => store.status();
/** Estado de carga de los datos (plan 13 · A.2: cargando / vacío / error / con datos). */
export function useLoadState(): LoadState {
  const s = useSyncExternalStore(store.subscribe, getStatus, getStatus);
  useEffect(() => { void store.ensure(); }, []);
  return useMemo(() => ({ ready: s.ready, loading: s.loading, error: s.error, retry: () => { void store.refresh(true); } }), [s]);
}

export interface Session {
  user: Profile | null;
  roles: Role[];
  can: (p: Permission) => boolean;
  ready: boolean;
  error: string;
}

export function useSession(): Session {
  const user = useSyncExternalStore(authStore.subscribe, authStore.snapshot, () => null);
  const roles = useSyncExternalStore(authStore.subscribe, authStore.rolesSnapshot, authStore.rolesSnapshot);
  const status = useSyncExternalStore(authStore.subscribe, authStore.statusSnapshot, authStore.statusSnapshot);
  useEffect(() => { void auth.bootstrap(); }, []);
  return useMemo(() => ({ user, roles, ready: status.ready, error: status.error, can: (p: Permission) => can(roles, p) }), [user, roles, status]);
}
