/**
 * La web pública con lo que el dueño publica en "Editar la web" (contrato: src/lib/domain/webContent.ts).
 *
 * Esta parte es liviana y va siempre con la portada: la web de siempre (`baseLook`), qué secciones se ven y en qué
 * orden (`chapterPlan` / `desktopPlan`) y leer lo publicado. El saneado y lo que se aplica fuera de React (colores,
 * fuente, fondo, logo, cinta y pie) están en `webLookFull.ts`, que se baja SOLO si hay algo publicado: con la base
 * vacía la portada pesa casi lo mismo que antes (presupuesto de e2e/web.spec.ts) y se ve exactamente igual.
 */
import { realEventId, supabaseKey, supabaseUrl } from '@/config/supabase';
import { EVENT_CONTENT } from '@/config/event';
import { SITE_CACHE_SCOPE, SITE_COLORS, SITE_SEED } from '@/config/siteIdentity';
import type { SectionId, WebBrand, WebEvent, WebTheme } from '@/lib/domain/webContent';

export interface WebLook {
  brand: WebBrand;
  ev: WebEvent;
  theme: WebTheme;
  /** El lineup lo cargó el dueño (no es el que traía el código para la fecha de Sucht). */
  lineupFromDb: boolean;
  /** Hay algo publicado: secciones, orden y textos salen de ahí (si no, la web de siempre). */
  custom: boolean;
  /** Orden de las secciones (solo con algo publicado; lo arma webLookFull). */
  layout?: { chapters: (hasVip: boolean) => ChapterStep[]; desk: { inLanding: boolean; blocks: DesktopBlock[] } };
}

/**
 * La web de siempre, sin bajar el contrato entero. Es copia de los valores por defecto de webContent.ts
 * (DEFAULT_BRAND, DEFAULT_TEXTS, defaultEvent): webLook.test.ts comprueba que sean iguales.
 */
export const BASE_TEXTS: WebEvent['texts'] = {
  tagline: SITE_SEED.identity.tagline,
  firstBatchGone: 'Ya se fue la primera tanda',
  vipTitle: 'Mesas y VIP',
  vipSubtitle: 'Mesas y vouchers VIP, con consumo incluido',
  vipTablesSoldOut: 'Mesas sold out. Quedan vouchers VIP',
  vipAllSoldOutTitle: 'Se vendieron todas las mesas.',
  vipAllSoldOutBody: 'Gracias a todos los que reservaron. Nos vemos en la pista.',
  vipOnlyVouchersLeft: 'Todavía quedan vouchers VIP.',
  doors: EVENT_CONTENT.doors,
};
export const BASE_AGE = SITE_SEED.ageNote;
/** Lo que dice `data-genres` en la cinta que arma el layout: con esto no se rearma (sin parpadeo). */
export const DEFAULT_GENRES_KEY = SITE_SEED.genres.join('|');
const BASE_THEME: WebTheme = {
  bg: '#000000', ...SITE_COLORS, titleFont: 'archivo', buttonShape: 'pill',
  background: { kind: 'color', url: '', dim: 40 },
};
const SECTIONS: SectionId[] = ['portada', 'entradas', 'vip', 'lineup', 'noche', 'galeria', 'preguntas'];
export function baseLook(eventId: string | null): WebLook {
  return {
    brand: {
      theme: BASE_THEME, logo: '', identity: SITE_SEED.identity, instagram: SITE_SEED.instagram, contactEmail: SITE_SEED.contactEmail, ageNote: BASE_AGE,
      faq: SITE_SEED.faq,
    },
    ev: {
      texts: BASE_TEXTS,
      genres: SITE_SEED.genres,
      marquee: SITE_SEED.genres.length > 0,
      // La fecha de Sucht traía su lineup del código (config/event.ts).
      lineup: eventId === realEventId && SITE_SEED.identity.name
        ? EVENT_CONTENT.lineup.map((a, i) => ({ id: `a${i + 1}`, name: a.name, role: a.role, time: '', instagram: a.instagram, photo: '', featured: false, hidden: false }))
        : [],
      sections: SECTIONS.map((id) => ({ id, on: id !== 'galeria' })),
      gallery: [],
      heroVideo: '',
      theme: null,
    },
    theme: BASE_THEME,
    lineupFromDb: false,
    custom: false,
  };
}
/** Capítulos de siempre (sin nada publicado): Fecha, Entradas, VIP si hay y La noche con el lineup. */
export const defaultChapters = (hasVip: boolean): ChapterStep[] => [
  { key: 'portada', name: 'Fecha' }, { key: 'entradas', name: 'Entradas' }, ...(hasVip ? [{ key: 'vip', name: 'VIP' } as ChapterStep] : []),
  { key: 'noche', name: 'La noche', withLineup: true },
];

// ─── Lo publicado ─────────────────────────────────────────────────────────────

export interface Published { marca: unknown; fecha: unknown }
/** Nada publicado (base vacía): la web de siempre, sin bajar nada más. */
export const isEmptyPub = (p: Published | null | undefined) => !p || typeof p !== 'object' || (p.marca == null && p.fecha == null);

/**
 * Igual que webContent.published / cachedPublished (src/lib/data/supabase/webContent.ts), misma clave de la copia.
 * Se repite acá para no sumar a la portada el resto de esa capa (guardar, publicar, subir archivos: solo el panel).
 * Va por GET (la función es de solo lectura): sin la consulta previa del navegador. index.astro lo pide apenas llega
 * el HTML, junto con el catálogo (`__mcWeb`).
 */
declare global { interface Window { __mcWeb?: Promise<Published | null>; __mcWebId?: string; __mcWebDone?: { d: Published | null } } }
const CACHE = `${SITE_CACHE_SCOPE}mc_web_publicado`;
export function cachedPublished(eventId: string | null): Published | null {
  try { return JSON.parse(localStorage.getItem(`${CACHE}:${eventId ?? ''}`) || 'null'); } catch { return null; }
}
/** Lo que pidió index.astro, si ya llegó (para decidir sin esperar). */
export function prefetchedNow(eventId: string | null): { d: Published | null } | undefined {
  return typeof window !== 'undefined' && window.__mcWebId === eventId ? window.__mcWebDone : undefined;
}
/** `null` = no se pudo leer (sin red o error): quedan la copia o la web de siempre. */
export async function fetchPublished(eventId: string | null): Promise<Published | null> {
  try {
    const early = window.__mcWebId === eventId ? window.__mcWeb : undefined;
    const q = new URLSearchParams({ apikey: supabaseKey, ...(eventId ? { p_event: eventId } : {}) });
    const data = early ? await early : await fetch(`${supabaseUrl}/rest/v1/rpc/web_public?${q}`, { signal: AbortSignal.timeout(8000) })
      .then((res) => (res.ok ? (res.json() as Promise<Published>) : null));
    if (data) try { localStorage.setItem(`${CACHE}:${eventId ?? ''}`, JSON.stringify(data)); } catch { /* sin almacenamiento */ }
    return data;
  } catch { return null; }
}
/** El saneado y lo que se aplica fuera de React: solo cuando hay algo publicado (o en la vista previa del editor). */
export const loadFull = () => import('./webLookFull');

/** ¿Está abierta como vista previa dentro del editor del panel? (`?editor=1` y adentro de un iframe). */
export function isEditorPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try { return new URLSearchParams(window.location.search).get('editor') === '1' && window.parent !== window; } catch { return false; }
}


// ─── Secciones ────────────────────────────────────────────────────────────────

export type ChapterKey = 'portada' | 'entradas' | 'vip' | 'noche' | 'lineup' | 'galeria';
export interface ChapterStep { key: ChapterKey; name: string; /** Solo en 'noche': lleva el lineup abajo de los datos (como siempre). */ withLineup?: boolean }
export type DesktopBlock = 'lineup' | 'noche' | 'galeria' | 'preguntas';

export const sectionOn = (ev: WebEvent, id: SectionId) => ev.sections.some((s) => s.id === id && s.on);

function prefersStill(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  } catch { return false; }
}
/** Video de fondo o de portada: no con "reducir movimiento" ni con ahorro de datos. */
export const canPlayVideo = () => typeof window !== 'undefined' && !prefersStill();
