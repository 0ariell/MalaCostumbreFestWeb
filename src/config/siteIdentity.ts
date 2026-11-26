import { EVENT_CONTENT } from './event';
import { MALACOSTUMBRE_BACKEND, supabaseUrl } from './supabase';

export const EMPTY_IDENTITY = {
  name: '', tagline: '', description: '', coverLogo: '', loadingLogo: '', favicon: '', shareImage: '', footer: '',
  showMark: false, showName: true, headerLogoHeight: 32,
  headerCss: '', footerCss: '', accessCss: '',
};
export type SiteIdentity = typeof EMPTY_IDENTITY;

export function siteSeedFor(backend: string, profile?: string) {
  const own = profile === 'mala-costumbre' || (profile === undefined && backend === MALACOSTUMBRE_BACKEND);
  return own ? {
    identity: {
      ...EMPTY_IDENTITY, name: EVENT_CONTENT.name, tagline: EVENT_CONTENT.tagline,
      description: 'Mala Costumbre by TTF. Reggaetón, perreo y bellakeo.',
      coverLogo: '/brand/logo-alfa-840.webp', loadingLogo: '/brand/logo-alfa-620.webp',
      favicon: '/favicon.svg', shareImage: '/brand/mala-costumbre-ttf-board.jpg?v=2',
      showMark: true,
    },
    instagram: EVENT_CONTENT.instagram, contactEmail: EVENT_CONTENT.contactEmail,
    ageNote: 'Mayores de 18, con DNI físico',
    genres: [...EVENT_CONTENT.genres], faq: EVENT_CONTENT.faq.map((f, i) => ({ id: `faq${i + 1}`, q: f.q, a: f.a })),
  } : { identity: EMPTY_IDENTITY, instagram: '', contactEmail: '', ageNote: '', genres: [], faq: [] };
}

export const SITE_SEED = siteSeedFor(supabaseUrl, import.meta.env.PUBLIC_SITE_BRAND || undefined);
export const SITE_COLORS = SITE_SEED.identity.name
  ? { primary: '#d6ccff', accent: '#8b5cf6' } : { primary: '#e9e9eb', accent: '#6c6c6f' };
export const SITE_CACHE_SCOPE = supabaseUrl === MALACOSTUMBRE_BACKEND && import.meta.env.PUBLIC_SITE_BRAND !== 'blank'
  ? '' : `${supabaseUrl}:${import.meta.env.PUBLIC_SITE_BRAND ?? ''}:`;
