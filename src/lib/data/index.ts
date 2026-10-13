import { useMemo, useSyncExternalStore } from 'react';
import type { Api } from './api';
import { mockApi } from './mock/commands';
import { store } from './mock/store';
import { supabaseApi } from './supabase/commands';
import type { DB, Profile, Role } from '@/lib/domain/types';
import { can, type Permission } from '@/lib/domain/permissions';

/**
 * Punto único de acceso a datos para la interfaz.
 *   api      → comandos (escrituras), mismo contrato en mock y en producción.
 *   useDB    → lecturas reactivas. En producción se reemplaza por consultas a Supabase
 *              + Realtime con la misma firma, sin tocar los componentes.
 */
export const DATA_SOURCE = (import.meta.env.PUBLIC_DATA_SOURCE ?? 'mock') as 'mock' | 'supabase';
export const api: Api = DATA_SOURCE === 'supabase' ? supabaseApi : mockApi;
export const isDemo = DATA_SOURCE === 'mock';

const getDB = () => store.get();

export function useDB(): DB;
export function useDB<T>(select: (db: DB) => T, deps?: unknown[]): T;
export function useDB<T>(select?: (db: DB) => T, deps: unknown[] = []) {
  const db = useSyncExternalStore(store.subscribe, getDB, getDB);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (select ? select(db) : db), [db, ...deps]);
}

export interface Session {
  user: Profile | null;
  roles: Role[];
  can: (p: Permission) => boolean;
}

export function useSession(): Session {
  const userId = useSyncExternalStore(store.subscribe, store.getSession, () => null);
  const db = useDB();
  return useMemo(() => {
    const user = db.profiles.find((p) => p.id === userId) ?? null;
    const roles = user ? db.roles.filter((r) => r.userId === user.id && r.active).map((r) => r.role) : [];
    return { user, roles, can: (p: Permission) => can(roles, p) };
  }, [db, userId]);
}
