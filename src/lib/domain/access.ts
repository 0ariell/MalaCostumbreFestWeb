import type { DB } from './types';

/** ¿El DNI está bloqueado para este evento? (la puerta lo controla en la base y en su lista sin señal). */
export const isBlacklisted = (db: DB, dni: string) => db.blacklist.some((b) => b.dni === dni);
