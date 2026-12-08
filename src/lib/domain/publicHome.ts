import type { PreviewEvent } from './gatePreview';

export interface HomeEvent extends PreviewEvent {
  name: string;
  ends_at: string;
  status: string;
  slug: string;
  /** El nombre como link (/e/<name_slug>), desde F6.1. */
  name_slug?: string;
  cover?: string | null;
}

export interface PublicHome {
  brand: unknown;
  event: HomeEvent | null;
  events: HomeEvent[];
  server_now: string;
}

export function publicHomeUrl(base: string, date: string | null): string {
  const query = new URLSearchParams();
  if (date?.trim()) query.set('p_fecha', date.trim());
  return `${base}/rest/v1/rpc/public_home?${query}`;
}

export async function readPublicHome(base: string, key: string, date: string | null): Promise<PublicHome> {
  const response = await fetch(publicHomeUrl(base, date), {
    headers: { apikey: key },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('No se pudo consultar la portada');
  const home: PublicHome = await response.json();
  if (!home || !Array.isArray(home.events) || !Number.isFinite(Date.parse(home.server_now))) {
    throw new Error('Respuesta inválida de la portada');
  }
  return home;
}
