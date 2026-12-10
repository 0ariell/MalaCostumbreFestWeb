/**
 * Lugares guardados (F6.4): lo que se repite cada vez que se hace una fiesta en un lugar (dirección, aforo, entradas con
 * tandas, precios y cupos, y el plano con sus mesas). Se guardan desde una fecha y se cargan en una fecha nueva.
 * Solo dueños: la base lo controla en cada función (owner_venues, owner_save_venue, owner_apply_venue, owner_delete_venue).
 */
import { rpc } from '@/lib/data/client';
import { fail, ok, type Result } from '@/lib/domain/types';

export interface Venue {
  id: string;
  name: string;
  address: string;
  capacity: number | null;
  /** Cuántas entradas y cuántas mesas trae, y si trae plano. */
  types: number;
  mesas: number;
  plan: boolean;
  updatedAt: string;
}

export const venues = {
  async list(): Promise<Result<Venue[]>> {
    const r = await rpc<any[]>('owner_venues', {});
    if (!r.ok) return r;
    return ok((r.value ?? []).map((v) => ({
      id: v.id, name: v.name ?? '', address: v.address ?? '', capacity: v.capacity ?? null,
      types: Number(v.types) || 0, mesas: Number(v.mesas) || 0, plan: v.plan === true, updatedAt: v.updated_at ?? '',
    })));
  },
  /** Guarda (o actualiza, si ya hay uno con ese nombre) el lugar de una fecha. */
  async save(eventId: string, name: string): Promise<Result<string>> {
    if (!name.trim()) return fail('Ponele un nombre al lugar.');
    return rpc<string>('owner_save_venue', { p_event: eventId, p_name: name.trim() });
  },
  /** Carga un lugar en una fecha sin entradas: entradas, tandas, plano y topes por sector. */
  async apply(eventId: string, venueId: string): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_apply_venue', { p_event: eventId, p_venue: venueId });
    return r.ok ? ok(undefined) : r;
  },
  async remove(venueId: string): Promise<Result<void>> {
    const r = await rpc<unknown>('owner_delete_venue', { p_venue: venueId });
    return r.ok ? ok(undefined) : r;
  },
};
