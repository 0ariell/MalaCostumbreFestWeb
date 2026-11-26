/**
 * "Editar la web", la parte que se baja solo si hay algo publicado (o en la vista previa del editor):
 * - `lookFrom`: lo publicado → contenido listo para mostrar, SIEMPRE saneado (sanitizeBrand / sanitizeEvent).
 * - `applyLook`: lo que vive fuera de React (layout Astro): colores y fuente, fondo, logo, cinta de géneros y pie.
 * Con todo por defecto `applyLook` deja la página como la arma el layout.
 */
import { realEventId } from '@/config/supabase';
import {
  SITE_BRAND, DEFAULT_THEME, effectiveTheme, focalPosition, inkOn, sanitizeBrand, sanitizeEvent, themeVars,
  type WebBrand, type WebEvent, type WebTheme,
} from '@/lib/domain/webContent';
import { canPlayVideo, type ChapterStep, type DesktopBlock, type WebLook } from './webLook';
import { readVisualCss } from '@/lib/domain/visualCss';
import { publishPublicIdentity } from './publicIdentity';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Lo publicado (marca + fecha) → contenido listo para mostrar. Cualquier cosa rara vuelve a los valores por defecto. */
export function lookFrom(pub: unknown, eventId: string | null): WebLook {
  const p = isObj(pub) ? pub : {};
  const brand = sanitizeBrand(p.marca, SITE_BRAND);
  const ev = sanitizeEvent(p.fecha, eventId === realEventId);
  if (!isObj(p.fecha) || !isObj(p.fecha.texts) || typeof p.fecha.texts.tagline !== 'string') ev.texts = { ...ev.texts, tagline: brand.identity.tagline };
  const look: WebLook = { brand, ev, theme: effectiveTheme(brand, ev), lineupFromDb: isObj(p.fecha) && Array.isArray(p.fecha.lineup), custom: p.marca != null || p.fecha != null };
  if (look.custom) look.layout = { chapters: (hasVip) => chapterPlan(ev, hasVip), desk: desktopPlan(look) };
  return look;
}

// ─── Secciones ────────────────────────────────────────────────────────────────

/**
 * Capítulos del celular, en el orden publicado. Lineup y La noche, si quedan juntos, comparten capítulo (como hoy:
 * los datos y abajo el lineup); separados, cada uno tiene el suyo. VIP solo si hay productos VIP y Fotos solo si hay fotos.
 * Preguntas no es un capítulo: va debajo de la historia (texto largo para leer con calma).
 */
export function chapterPlan(ev: WebEvent, hasVip: boolean): ChapterStep[] {
  const order = ev.sections.filter((s) => s.on).map((s) => s.id);
  const out: ChapterStep[] = [];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (id === 'portada') out.push({ key: 'portada', name: 'Fecha' });
    else if (id === 'entradas') out.push({ key: 'entradas', name: 'Entradas' });
    else if (id === 'vip') { if (hasVip) out.push({ key: 'vip', name: 'VIP' }); }
    else if (id === 'lineup' || id === 'noche') {
      const pair = id === 'lineup' ? 'noche' : 'lineup';
      if (order[i + 1] === pair) { out.push({ key: 'noche', name: 'La noche', withLineup: true }); i++; }
      else if (id === 'noche') out.push({ key: 'noche', name: 'La noche', withLineup: false });
      else out.push({ key: 'lineup', name: 'Line-up' });
    } else if (id === 'galeria') { if (ev.gallery.length) out.push({ key: 'galeria', name: 'Fotos' }); }
  }
  return out;
}

/**
 * Compu: arriba la portada de dos columnas (fecha + entradas/VIP); abajo, en el orden publicado, lo demás.
 * "La noche" son los datos al pie de la portada: si va primera queda pegada a ella (como hoy). El lineup se muestra en la
 * compu cuando lo cargó el dueño; el de código de la fecha de Sucht sigue solo en el celular, como siempre.
 */
export function desktopPlan(look: WebLook): { inLanding: boolean; blocks: DesktopBlock[] } {
  const { ev, brand } = look;
  const blocks = ev.sections.filter((s) => s.on).map((s) => s.id).filter((id): id is DesktopBlock => {
    if (id === 'lineup') return look.lineupFromDb && ev.lineup.some((a) => !a.hidden);
    if (id === 'galeria') return ev.gallery.length > 0;
    if (id === 'preguntas') return brand.faq.some((f) => !f.hidden);
    return id === 'noche';
  });
  const inLanding = blocks[0] === 'noche';
  return { inLanding, blocks: inLanding ? blocks.slice(1) : blocks };
}



const sameTheme = (a: WebTheme, b: WebTheme) => JSON.stringify(a) === JSON.stringify(b);


const VAR_KEYS = [...Object.keys(themeVars(DEFAULT_THEME)), '--color-white', '--color-black', '--color-muted', '--color-faint', '--color-line', '--color-line-strong'];


/** Colores, fuente y forma de los botones como variables en <body class="web"> (no toca las del panel). */
function applyTheme(t: WebTheme) {
  const body = document.body;
  for (const k of VAR_KEYS) body.style.removeProperty(k);
  document.documentElement.style.removeProperty('background-color');
  body.removeAttribute('data-title-font');
  body.removeAttribute('data-tone');
  if (sameTheme(t, SITE_BRAND.theme)) return;
  const vars = themeVars(t);
  if (inkOn(t.bg) === '#000000') {
    body.setAttribute('data-tone', 'light');
    // Fondo claro: el texto blanco pasa a casi negro y los negros toman el fondo (botones, superficies y líneas se leen igual).
    Object.assign(vars, {
      '--color-white': '#111111', '--color-black': t.bg, '--color-muted': '#4a4358', '--color-faint': '#5d566c',
      '--color-line': 'rgb(17 17 17 / 0.14)', '--color-line-strong': 'rgb(17 17 17 / 0.3)',
    });
  }
  for (const [k, v] of Object.entries(vars)) body.style.setProperty(k, v);
  document.documentElement.style.backgroundColor = t.bg;
  if (t.titleFont !== 'archivo') body.setAttribute('data-title-font', t.titleFont);
}

/** Fondo de imagen o video, con el oscurecido `dim` para que el texto se lea. */
function applyBackdrop(t: WebTheme) {
  const body = document.body;
  const bg = t.background;
  const kind = bg.kind === 'video' && bg.url && canPlayVideo() ? 'video' : bg.kind === 'image' && bg.url ? 'image' : 'none';
  let el = document.getElementById('web-backdrop');
  if (kind === 'none') { el?.remove(); body.classList.remove('web-has-bg'); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'web-backdrop';
    el.className = 'web-backdrop';
    el.setAttribute('aria-hidden', 'true');
    body.prepend(el);
  }
  el.style.setProperty('--web-dim', `${bg.dim}%`);
  const key = `${kind}:${bg.url}`;
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.replaceChildren();
    if (kind === 'video') {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('tabindex', '-1');
      v.src = bg.url;
      el.append(v);
      void v.play?.().catch(() => { /* el navegador no deja: queda el color de fondo */ });
    } else {
      const img = document.createElement('img');
      img.alt = ''; img.decoding = 'async'; img.src = bg.url;
      el.append(img);
    }
  }
  // Punto de enfoque elegido en el editor (sin él, el centro de siempre).
  const media = el.firstElementChild as HTMLElement | null;
  if (media) media.style.objectPosition = focalPosition(bg.focal) ?? '';
  body.classList.add('web-has-bg');
}

/** Logo propio en la barra de arriba, en lugar de la estrella y "Mala Costumbre". */
function applyLogo({ logo, identity }: WebBrand) {
  const home = document.querySelector<HTMLAnchorElement>('[data-web-home]');
  if (!home) return;
  let img = home.querySelector<HTMLImageElement>('img[data-web-logo]');
  const name = home.querySelector<HTMLElement>('[data-web-name]');
  const mark = home.querySelector<HTMLElement>('[data-web-mark]');
  if (name) { name.textContent = identity.name; name.hidden = !identity.name || !identity.showName; }
  if (mark) mark.hidden = !!logo || !identity.showMark;
  home.setAttribute('aria-label', identity.name ? `${identity.name}, inicio` : 'Inicio');
  home.hidden = !logo && !identity.showMark && (!identity.name || !identity.showName);
  if (logo) {
    if (!img) {
      img = document.createElement('img');
      img.setAttribute('data-web-logo', '');
      img.decoding = 'async';
      img.className = 'block h-8 w-auto max-w-[168px] object-contain';
      home.prepend(img);
    }
    img.alt = '';
    img.style.height = `${identity.headerLogoHeight}px`;
    img.height = identity.headerLogoHeight;
    if (img.getAttribute('src') !== logo) img.src = logo;
  } else {
    img?.remove();
  }
}

/** Cinta de géneros: los publicados, o ninguna si el dueño la apagó. */
function applyMarquee(ev: WebEvent) {
  const box = document.querySelector<HTMLElement>('[data-web-marquee]');
  if (!box) return;
  const show = ev.marquee && ev.genres.length > 0;
  box.hidden = !show;
  document.body.classList.toggle('has-top-marquee', show);
  const key = ev.genres.join('|');
  if (!show || box.dataset.genres === key) return;
  box.dataset.genres = key;
  const sr = box.querySelector('[data-web-marquee-sr]');
  if (sr) sr.textContent = ev.genres.join(', ');
  const track = box.querySelector('[data-web-marquee-track]');
  if (!track) return;
  const copies = Array.from({ length: 8 }, () => {
    const copy = document.createElement('span');
    copy.className = 'flex shrink-0 items-center gap-4 pr-4';
    for (const g of ev.genres) {
      const item = document.createElement('span');
      item.className = 'flex items-center gap-4';
      const star = document.createElement('span');
      star.className = 'text-[16px]';
      star.textContent = '✦';
      item.append(g, star);
      copy.append(item);
    }
    return copy;
  });
  track.replaceChildren(...copies);
}

/** Aviso de edad del pie. */
function applyAge(ageNote: string) {
  const p = document.querySelector<HTMLElement>('[data-web-age]');
  if (!p) return;
  if (p.dataset.original === undefined) p.dataset.original = p.textContent ?? '';
  const text = ageNote.trim();
  p.hidden = !text;
  p.textContent = text === SITE_BRAND.ageNote ? p.dataset.original : /[.!?…]$/.test(text) ? text : `${text}.`;
}

function applyBrandCss({ headerCss, footerCss, accessCss }: WebBrand['identity']) {
  const sections = [
    ['[data-web-header]', headerCss],
    ['[data-web-header] .account-enter', accessCss],
    ['[data-web-footer-surface]', footerCss],
  ];
  const text = sections.map(([selector, source]) => {
    const rules = Object.entries(readVisualCss(source).entries);
    return rules.length ? `${selector}{${rules.map(([k, v]) => `${k}:${v}`).join(';')}}` : '';
  }).join('');
  let style = document.querySelector<HTMLStyleElement>('style[data-site-brand-css]');
  if (!text) { style?.remove(); return; }
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('data-site-brand-css', '');
    document.head.append(style);
  }
  if (style.textContent !== text) style.textContent = text;
}

export function applyLook(look: WebLook) {
  if (typeof document === 'undefined' || !document.body?.classList.contains('web')) return;
  applyTheme(look.theme);
  applyBackdrop(look.theme);
  applyLogo(look.brand);
  applyMarquee(look.ev);
  applyAge(look.brand.ageNote);
  const { identity } = look.brand;
  publishPublicIdentity(identity.name, look.brand.contactEmail);
  document.querySelectorAll('[data-web-organization]').forEach((el) => { el.textContent = identity.name || 'la organización'; });
  applyBrandCss(identity);
  const footer = document.querySelector<HTMLElement>('[data-web-footer]');
  if (footer) { footer.textContent = identity.footer; footer.hidden = !identity.footer.trim(); }
  const icon = document.querySelector<HTMLLinkElement>('link[data-site-icon]');
  if (icon) {
    if (identity.favicon) icon.href = identity.favicon;
    else icon.removeAttribute('href');
  }
  document.querySelector('meta[property="og:image"]')?.setAttribute('content', identity.shareImage ? new URL(identity.shareImage, location.origin).href : '');
  const page = document.querySelector<HTMLMetaElement>('meta[name="page-display-name"]');
  if (page && !page.dataset.home) {
    const title = [page.content, identity.name].filter(Boolean).join(' · ');
    document.title = title;
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
  }
}
