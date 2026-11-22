import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAND, contrast, defaultEvent, effectiveTheme, safeUrl, sanitizeBrand, sanitizeEvent, themeWarnings } from './webContent';

describe('editor de la web: saneado', () => {
  it('con la base vacía, la web queda como siempre', () => {
    expect(sanitizeBrand(null)).toEqual(DEFAULT_BRAND);
    expect(sanitizeEvent(undefined)).toEqual(defaultEvent());
    expect(sanitizeEvent(null, true).lineup[0].name).toBe('Camitty');
  });
  it('solo links https', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('http://x.com/a.jpg')).toBe('');
    expect(safeUrl('https://x.supabase.co/a.jpg')).toBe('https://x.supabase.co/a.jpg');
    expect(sanitizeBrand({ logo: 'data:image/png;base64,AAA' }).logo).toBe('');
  });
  it('colores, fuentes y forma inválidos vuelven al valor por defecto', () => {
    const b = sanitizeBrand({ theme: { bg: 'red', primary: '#FFFFFF', titleFont: 'comic', buttonShape: 'star' } });
    expect(b.theme.bg).toBe('#000000');
    expect(b.theme.primary).toBe('#ffffff');
    expect(b.theme.titleFont).toBe('archivo');
    expect(b.theme.buttonShape).toBe('pill');
  });
  it('un fondo de imagen sin imagen queda en color', () => {
    expect(sanitizeBrand({ theme: { background: { kind: 'image', url: '' } } }).theme.background.kind).toBe('color');
  });
  it('secciones: portada y entradas siempre primero y prendidas; sin repetidas; las que faltan al final', () => {
    const e = sanitizeEvent({ sections: [{ id: 'lineup', on: true }, { id: 'entradas', on: false }, { id: 'lineup', on: false }, { id: 'nada', on: true }] });
    expect(e.sections.map((s) => s.id).slice(0, 3)).toEqual(['portada', 'entradas', 'lineup']);
    expect(e.sections.find((s) => s.id === 'entradas')?.on).toBe(true);
    expect(e.sections).toHaveLength(7);
  });
  it('lineup: Instagram limpio y artistas sin nombre afuera', () => {
    const e = sanitizeEvent({ lineup: [{ name: 'DJ', instagram: 'https://instagram.com/dj.uno?x=1' }, { name: '' }] });
    expect(e.lineup).toHaveLength(1);
    expect(e.lineup[0].instagram).toBe('dj.uno');
  });
  it('la fecha pisa colores de la marca', () => {
    const t = effectiveTheme(DEFAULT_BRAND, sanitizeEvent({ theme: { primary: '#ff0066' } }));
    expect(t.primary).toBe('#ff0066');
    expect(t.bg).toBe('#000000');
  });
  it('avisa si no se lee', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(themeWarnings({ ...DEFAULT_BRAND.theme, primary: '#050505' })).toHaveLength(1);
    expect(themeWarnings(DEFAULT_BRAND.theme)).toHaveLength(0);
  });
});
