import { describe, expect, it } from 'vitest';
import { realEventId } from '@/config/supabase';
import { SITE_BRAND } from '@/lib/domain/webContent';
import { baseLook, defaultChapters, isEmptyPub } from './webLook';
import { chapterPlan, desktopPlan, lookFrom } from './webLookFull';

const names = (p: { name: string }[]) => p.map((c) => c.name);

describe('web pública con lo publicado', () => {
  it('con la base vacía: capítulos, compu y estilo de siempre', () => {
    const look = lookFrom({ marca: null, fecha: null }, realEventId);
    expect(look.theme).toEqual(SITE_BRAND.theme);
    // La web de siempre que va liviana con la portada es la misma que sale del contrato con la base vacía.
    expect(baseLook(realEventId)).toEqual(look);
    expect(baseLook('otra')).toEqual(lookFrom(null, 'otra'));
    expect(isEmptyPub({ marca: null, fecha: null })).toBe(true);
    expect(isEmptyPub({ marca: {}, fecha: null })).toBe(false);
    expect(look.lineupFromDb).toBe(false);
    expect(look.ev.lineup[0].name).toBe('Camitty');
    expect(chapterPlan(look.ev, true)).toEqual([
      { key: 'portada', name: 'Fecha' }, { key: 'entradas', name: 'Entradas' }, { key: 'vip', name: 'VIP' },
      { key: 'noche', name: 'La noche', withLineup: true },
    ]);
    expect(names(chapterPlan(look.ev, false))).toEqual(['Fecha', 'Entradas', 'La noche']);
    // Los capítulos de siempre (sin bajar webLookFull) son los mismos.
    expect(defaultChapters(true)).toEqual(chapterPlan(look.ev, true));
    expect(defaultChapters(false)).toEqual(chapterPlan(look.ev, false));
    expect(look.custom).toBe(false);
    expect(look.layout).toBeUndefined();
    // En la compu: La noche al pie de la portada, el lineup de código no aparece y debajo, las preguntas.
    expect(desktopPlan(look)).toEqual({ inLanding: true, blocks: ['preguntas'] });
    expect(lookFrom('basura', null).ev.lineup).toEqual([]);
  });

  it('respeta orden y on/off: lineup aparte, fotos solo con fotos, VIP apagado', () => {
    const fecha = {
      sections: [{ id: 'portada', on: true }, { id: 'entradas', on: true }, { id: 'vip', on: false }, { id: 'lineup', on: true }, { id: 'galeria', on: true }, { id: 'noche', on: true }, { id: 'preguntas', on: false }],
      lineup: [{ name: 'Alguien' }],
      gallery: [{ url: 'https://x.supabase.co/a.jpg', alt: 'a' }],
    };
    const look = lookFrom({ marca: {}, fecha }, 'otra');
    expect(names(chapterPlan(look.ev, true))).toEqual(['Fecha', 'Entradas', 'Line-up', 'Fotos', 'La noche']);
    expect(desktopPlan(look)).toEqual({ inLanding: false, blocks: ['lineup', 'galeria', 'noche'] });
    const sinFotos = lookFrom({ fecha: { ...fecha, gallery: [] } }, 'otra');
    expect(names(chapterPlan(sinFotos.ev, true))).toEqual(['Fecha', 'Entradas', 'Line-up', 'La noche']);
  });

  it('La noche antes del lineup: siguen juntos; La noche apagada: el lineup va solo', () => {
    const order = (ids: string[], off: string[] = []) => lookFrom({ fecha: { sections: ids.map((id) => ({ id, on: !off.includes(id) })) } }, null).ev;
    expect(chapterPlan(order(['portada', 'entradas', 'noche', 'lineup']), false).at(-1)).toEqual({ key: 'noche', name: 'La noche', withLineup: true });
    expect(names(chapterPlan(order(['portada', 'entradas', 'lineup', 'noche'], ['noche']), false))).toEqual(['Fecha', 'Entradas', 'Line-up']);
  });

  it('el tema de la fecha pisa el de la marca', () => {
    const look = lookFrom({ marca: { theme: { primary: '#ff0000' } }, fecha: { theme: { accent: '#00ff00' } } }, null);
    expect(look.theme.primary).toBe('#ff0000');
    expect(look.theme.accent).toBe('#00ff00');
  });
});
