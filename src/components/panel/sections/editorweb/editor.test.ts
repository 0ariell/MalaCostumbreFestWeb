import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, contrast, sanitizeBrand, sanitizeEvent, sanitizeFocal, focalPosition, themeWarnings, isEditTarget } from '@/lib/domain/webContent';
import { describeChanges, quote } from './diff';
import { canRedo, canUndo, historyOf, record, redo, undo, HISTORY_LIMIT, MERGE_MS } from './history';
import { extractPalette, proposalsFromColor, proposalsFromColors, readableOn, toHsl, fromHsl } from './palette';
import { nodeOf, scopeOf, searchSettings } from './targets';
import { encodeWebBackup, publicationWarnings, readWebBackup } from './backup';
import { blockHref, campaignMs, campaignTime, changeCanvasBlock, cssFor, inCampaign, layoutTemplate, moveLayoutBlock, sanitizeWebLayout, styleFor } from '@/lib/domain/webLayout';
import { EMPTY_IDENTITY, siteSeedFor } from '@/config/siteIdentity';
import { MALACOSTUMBRE_BACKEND } from '@/config/supabase';
import { readVisualCss } from '@/lib/domain/visualCss';

const ok = (p: { bg: string; primary: string; accent: string }) => themeWarnings({ ...DEFAULT_THEME, ...p });

describe('respaldo y composición', () => {
  it('arranca con identidad vacía en otro proyecto y conserva la identidad de la instalación actual', () => {
    const blank = siteSeedFor('https://otra.supabase.co');
    expect(blank).toMatchObject({ identity: EMPTY_IDENTITY, instagram: '', contactEmail: '', genres: [], faq: [] });
    const own = siteSeedFor(MALACOSTUMBRE_BACKEND);
    expect(own.identity.name).toBe('Mala Costumbre');
    expect(own.identity.coverLogo).toContain('logo-alfa');
    expect(siteSeedFor(MALACOSTUMBRE_BACKEND, 'blank')).toEqual(blank);
    expect(sanitizeBrand({ identity: { name: '', coverLogo: '', shareImage: 'javascript:alert(1)' }, contactEmail: '' },
      { ...sanitizeBrand(null), ...own }).identity).toMatchObject({ name: '', coverLogo: '', shareImage: '' });
  });

  it('guarda movimiento, tamaño y CSS saneado por dispositivo sin permitir mover la venta a posición libre', () => {
    const layout = layoutTemplate('evento');
    const draft = changeCanvasBlock(layout, { id: 'button', section: 'venta', device: 'tablet', x: 16, y: 24, width: 58, height: 64, sectionHeight: 350 });
    expect(draft.sections[1].styles?.tablet?.minHeight).toBe(350);
    const result = draft.sections[0].blocks.find((b) => b.id === 'button')!;
    expect(result.styles?.tablet).toMatchObject({ position: 'free', slot: 'venta', x: 16, y: 24, width: 58, height: 64 });
    expect(result.styles?.base).toBeUndefined();
    expect(changeCanvasBlock(draft, { id: 'tickets', section: 'venta', device: 'base', x: 0, y: 0, width: 44 })).toBe(draft);
    expect(cssFor({ base: { css: 'border: 2px solid #fff; font-weight: 640' }, tablet: { css: 'font-weight: 700' } }, 'desktop'))
      .toEqual({ border: '2px solid #fff', fontWeight: '700' });
    expect(readVisualCss('width: 20px; background: url(https://bad.test/a); position: fixed; color: #123; opacity: 1}'))
      .toEqual({ entries: { width: '20px', color: '#123' }, invalid: ['background', 'position', 'opacity'] });
  });

  it('conserva el contrato de la venta aun con respaldos incompletos o duplicados', () => {
    const doc = sanitizeWebLayout({ version: 1, enabled: true, sections: [
      { id: 'a', starts: '2099-12-12T22:00', styles: { base: { visible: false, columns: 2 } }, blocks: [
        { id: 'a', kind: 'tickets', styles: { desktop: { visible: false } } },
        { id: 'a', kind: 'text', text: '<b>Texto</b>' },
        { id: 'b', kind: 'button', target: 'link', url: 'javascript:alert(1)' },
        { id: 'c', kind: 'video', url: 'https://example.test/impide-el-csp.mp4' },
      ] },
      { id: 'a', blocks: [{ id: 'a', kind: 'tickets' }] },
    ] })!;
    expect(doc.sections[0]).toMatchObject({ id: 'a', styles: { base: { columns: 2 } } });
    expect(doc.sections[0].starts).toBeUndefined();
    expect(doc.sections[0].blocks[0].styles).toBeUndefined();
    expect(doc.sections[0].blocks[2].url).toBeUndefined();
    expect(doc.sections[0].blocks[3].url).toBeUndefined();
    expect(new Set(doc.sections.map((s) => s.id)).size).toBe(2);
    expect(new Set(doc.sections[0].blocks.map((b) => b.id)).size).toBe(4);
    expect(doc.sections.flatMap((s) => s.blocks.filter((b) => b.kind === 'tickets'))).toHaveLength(1);
    expect(sanitizeWebLayout({ version: 1, enabled: true, sections: [] })?.sections[0].blocks[0].kind).toBe('tickets');
    expect(sanitizeEvent(null).composition).toBeUndefined();
  });

  it('mantiene la herencia, la ventana de campaña y el destino al mover un bloque', () => {
    const layout = layoutTemplate('campana');
    layout.sections[1].starts = '2026-11-28T23:00';
    expect(campaignTime('2026-02-30T23:00')).toBe('');
    const start = campaignMs(layout.sections[1].starts);
    expect(inCampaign(layout.sections[1], start - 1)).toBe(false);
    expect(inCampaign(layout.sections[1], start)).toBe(true);
    expect(moveLayoutBlock(layout, 'tickets', 'campana', 0)).toBe(layout);
    const moved = moveLayoutBlock(layout, 'heading', 'portada', 0);
    expect(moved.sections[0].blocks[0].id).toBe('heading');
    expect(moved.sections[1].blocks.some((b) => b.id === 'heading')).toBe(false);
    expect(styleFor(moved.sections[0].styles, 'desktop')).toEqual({ align: 'center', gap: 16, padding: 48 });
    expect(blockHref({ id: 'ir', kind: 'button', target: 'section', url: 'campana' }, new Set())).toBeUndefined();
    expect(blockHref({ id: 'ir', kind: 'button', target: 'section', url: 'campana' }, new Set(['campana']))).toBe('#seccion-campana');
  });

  it('reutiliza una fecha sin cambiar el alcance y descarta valores de portada no soportados', () => {
    const edited = sanitizeEvent({ hero: { logo: 'javascript:alert(1)', logoSize: 'large', hideCountdown: true, mobileOrder: 'action-first' } });
    const data = encodeWebBackup('origen', edited);
    expect(readWebBackup('marca', data).ok).toBe(false);
    expect(readWebBackup('destino', data)).toEqual({ ok: true, doc: edited });
    expect(edited.hero).toEqual({ logoSize: 'large', hideCountdown: true, mobileOrder: 'action-first' });
    expect(sanitizeEvent({ hero: { logoSize: 'any', hideCountdown: false } }).hero).toBeUndefined();
    expect(describeChanges('fecha', edited, sanitizeEvent(null))).toEqual([expect.objectContaining({ target: 'hero' })]);
  });

  it('advierte sobre fotos sin descripción cuando la galería está visible', () => {
    const photo = { id: 'g1', url: 'https://example.test/photo.webp', alt: '' };
    const brand = sanitizeBrand(null);
    expect(publicationWarnings(brand, sanitizeEvent({ gallery: [photo] }), 'fecha')).toEqual([]);
    const active = sanitizeEvent({ gallery: [photo], sections: [{ id: 'galeria', on: true }] });
    expect(publicationWarnings(brand, active, 'fecha')).toEqual([{ target: 'galeria', text: 'Hay una foto sin descripción accesible.' }]);
  });
});

describe('paleta desde una imagen', () => {
  // Una "imagen" de 3 colores: mucho negro, bastante rosa y un poco de amarillo.
  const px = (c: number[], n: number) => Array.from({ length: n }, () => [...c, 255]).flat();
  const img = [...px([5, 5, 10], 600), ...px([255, 60, 160], 300), ...px([250, 220, 30], 100), ...px([0, 0, 0, 0].slice(0, 3), 0)];

  it('saca los colores que más aparecen, bien distintos entre sí', () => {
    const colors = extractPalette(img, 6);
    expect(colors[0]).toBe('#05050a');
    expect(colors).toContain('#ff3ca0');
    expect(colors).toContain('#fadc1e');
    expect(colors.length).toBe(3);
  });

  it('ignora lo transparente', () => {
    expect(extractPalette([255, 0, 0, 0, 255, 0, 0, 10], 3)).toEqual([]);
  });

  it('propone hasta 3 combinaciones y todas se leen bien', () => {
    const props = proposalsFromColors(extractPalette(img));
    expect(props.length).toBeGreaterThanOrEqual(2);
    expect(props.length).toBeLessThanOrEqual(3);
    for (const p of props) expect(ok(p), p.label).toEqual([]);
    expect(proposalsFromColors([])).toEqual([]);
  });

  it('desde un color: lo deja de principal y arma fondo y acento que se leen', () => {
    for (const c of ['#ff3b3b', '#d6ccff', '#1a1a1a', '#ffffff', '#00ff88']) {
      const props = proposalsFromColor(c);
      expect(props.length, c).toBeGreaterThan(0);
      for (const p of props) expect(ok(p), `${c} ${p.label}`).toEqual([]);
    }
  });

  it('ajusta la luz hasta que contraste', () => {
    expect(contrast(readableOn('#222222', '#000000'), '#000000')).toBeGreaterThanOrEqual(3);
    expect(readableOn('#ffffff', '#000000')).toBe('#ffffff');
    const [h, s, l] = toHsl('#ff3ca0');
    expect(fromHsl(h, s, l)).toBe('#ff3ca0');
  });
});

describe('qué cambia antes de publicar', () => {
  it('lista textos, lineup, secciones y colores con su campo', () => {
    const pub = sanitizeEvent({ lineup: [{ id: 'a1', name: 'Uno' }, { id: 'a2', name: 'Dos' }] });
    const draft = {
      ...pub,
      texts: { ...pub.texts, tagline: 'Otra frase' },
      lineup: [...pub.lineup, { ...pub.lineup[0], id: 'a3', name: 'Tres' }, { ...pub.lineup[0], id: 'a4', name: 'Cuatro' }],
      sections: pub.sections.map((s) => (s.id === 'vip' ? { ...s, on: false } : s)),
      theme: { primary: '#ff0000' },
    };
    const c = describeChanges('fecha', draft, pub);
    expect(c.find((x) => x.target === 'texts.tagline')?.detail).toBe(`${quote(pub.texts.tagline)} → "Otra frase"`);
    expect(c.find((x) => x.target === 'texts.tagline')?.label).toBe('Frase de la portada');
    expect(c.find((x) => x.target === 'lineup')?.detail).toBe('+2 artistas: Tres, Cuatro');
    expect(c.find((x) => x.target === 'vip')?.detail).toBe('se oculta');
    expect(c.find((x) => x.target === 'estilo')).toBeTruthy();
    expect(describeChanges('fecha', pub, pub)).toEqual([]);
  });

  it('orden y quitados del lineup, y la marca', () => {
    const pub = sanitizeEvent({ lineup: [{ id: 'a1', name: 'Uno' }, { id: 'a2', name: 'Dos' }] });
    expect(describeChanges('fecha', { ...pub, lineup: [pub.lineup[1], pub.lineup[0]] }, pub)[0].detail).toBe('nuevo orden');
    expect(describeChanges('fecha', { ...pub, lineup: [pub.lineup[0]] }, pub)[0].detail).toBe('−1 artista: Dos');
    const b = sanitizeBrand(null);
    const c = describeChanges('marca', { ...b, instagram: 'otra', theme: { ...b.theme, primary: '#ff0000' } }, b);
    expect(c.map((x) => x.target)).toEqual(['estilo', 'marca.instagram']);
    expect(c[0].detail).toBe('principal');
    expect(c[1].detail).toBe('@— → @otra');
  });

  it('corta los textos largos', () => {
    expect(quote('a'.repeat(100))).toHaveLength(42);
    expect(quote('  ')).toBe('vacío');
  });
});

describe('deshacer y rehacer', () => {
  it('cada cambio es un paso; deshacer y rehacer los recorren', () => {
    let h = historyOf(1);
    h = record(h, 2, null, 0);
    h = record(h, 3, null, 10);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe(2);
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe(3);
    h = undo(undo(h));
    expect(h.present).toBe(1);
    expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    // Un cambio nuevo borra lo que se podía rehacer.
    h = record(h, 9, null, 20);
    expect(canRedo(h)).toBe(false);
  });

  it('tipear seguido en el mismo campo es un solo paso', () => {
    let h = historyOf('');
    h = record(h, 'h', 'texts.tagline', 0);
    h = record(h, 'ho', 'texts.tagline', 200);
    h = record(h, 'hola', 'texts.tagline', 400);
    expect(h.past).toEqual(['']);
    h = record(h, 'hola!', 'texts.tagline', 400 + MERGE_MS + 1);
    expect(h.past).toEqual(['', 'hola']);
    h = record(h, 'x', 'texts.doors', 400 + MERGE_MS + 2);
    expect(undo(h).present).toBe('hola!');
  });

  it('se topea y no anota lo que no cambia', () => {
    let h = historyOf(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = record(h, i, null, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(record(h, h.present)).toBe(h);
  });
});

describe('punto de enfoque', () => {
  it('se sanea entre 0 y 100 y sin él nada cambia', () => {
    expect(sanitizeFocal({ x: 120, y: -4 })).toEqual({ x: 100, y: 0 });
    expect(sanitizeFocal({ x: 33.4, y: 66.6 })).toEqual({ x: 33, y: 67 });
    expect(sanitizeFocal({ x: 'a', y: 2 })).toBeUndefined();
    expect(sanitizeFocal(null)).toBeUndefined();
    expect(focalPosition(undefined)).toBeUndefined();
    expect(focalPosition({ x: 10, y: 90 })).toBe('10% 90%');
    // Lo publicado sin enfoque queda idéntico (no aparece la clave).
    const ev = sanitizeEvent({ lineup: [{ id: 'a1', name: 'X', focal: { x: 'mal' } }] });
    expect('focal' in ev.lineup[0]).toBe(false);
    expect(sanitizeEvent({ lineup: [{ id: 'a1', name: 'X', focal: { x: 20, y: 30 } }] }).lineup[0].focal).toEqual({ x: 20, y: 30 });
    const b = sanitizeBrand({ theme: { background: { kind: 'image', url: 'https://x.supabase.co/a.webp', dim: 40, focal: { x: 50, y: 10 } } } });
    expect(b.theme.background.focal).toEqual({ x: 50, y: 10 });
    expect('focal' in sanitizeBrand(null).theme.background).toBe(false);
  });
});

describe('mapa del editor y buscar ajuste', () => {
  it('cada target sabe su pantalla y su alcance', () => {
    expect(nodeOf('texts.tagline')).toBe('portada');
    expect(nodeOf('texts.vipTitle')).toBe('vip');
    expect(nodeOf('lineup.a1')).toBe('lineup');
    expect(nodeOf('marca.instagram')).toBe('datos');
    expect(scopeOf('marca.logo')).toBe('marca');
    expect(scopeOf('preguntas')).toBe('marca');
    expect(scopeOf('texts.doors')).toBe('fecha');
    expect(scopeOf('estilo.colores')).toBe('ambos');
  });

  it('busca sin tildes y por palabras', () => {
    expect(searchSettings('instagram')[0].target).toBe('marca.instagram');
    expect(searchSettings('frase')[0].target).toBe('texts.tagline');
    expect(searchSettings('colores').map((e) => e.target)).toContain('estilo.colores');
    expect(searchSettings('tipografia')[0].target).toBe('estilo.letra');
    expect(searchSettings('')).toEqual([]);
  });

  it('valida los targets que llegan de la vista previa', () => {
    expect(isEditTarget('texts.tagline')).toBe(true);
    expect(isEditTarget('lineup.a1b2')).toBe(true);
    expect(isEditTarget('javascript:alert(1)')).toBe(false);
    expect(isEditTarget(3)).toBe(false);
  });
});
