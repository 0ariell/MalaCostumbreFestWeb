import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, SITE_BRAND, defaultEvent, sanitizeBrand, sanitizeEvent, themeWarnings } from '@/lib/domain/webContent';
import { changedParts, joinList, move, newId, presetOf, PRESETS } from './model';

describe('editor de la web', () => {
  it('"el de siempre" es el estilo por defecto y todos los temas se leen bien', () => {
    expect(presetOf(SITE_BRAND.theme)).toBe('mala');
    for (const p of PRESETS) expect(themeWarnings({ ...p.theme, background: DEFAULT_THEME.background }), p.label).toEqual([]);
  });

  it('los temas pasan el saneado sin cambios', () => {
    for (const p of PRESETS) {
      const t = sanitizeBrand({ theme: { ...p.theme, background: DEFAULT_THEME.background } }).theme;
      expect(presetOf(t)).toBe(p.id);
    }
  });

  it('resume qué cambia antes de publicar', () => {
    const pub = sanitizeEvent(null);
    const draft = { ...pub, texts: { ...pub.texts, tagline: 'Otra frase' }, lineup: [{ id: 'a1', name: 'DJ', role: '', time: '', instagram: '', photo: '', featured: false, hidden: false }] };
    expect(changedParts('fecha', draft, pub)).toEqual(['los textos', 'el lineup']);
    expect(changedParts('fecha', pub, defaultEvent())).toEqual([]);
    expect(joinList(['a', 'b', 'c'])).toBe('a, b y c');
    expect(joinList(['a'])).toBe('a');
  });

  it('mueve elementos y genera ids que el saneado acepta', () => {
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 2, 3)).toEqual([1, 2, 3]);
    const id = newId('a');
    expect(sanitizeEvent({ lineup: [{ id, name: 'X' }] }).lineup[0].id).toBe(id);
  });
});
