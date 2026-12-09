import { describe, expect, it } from 'vitest';
import { GATE_PREVIEW, eventPreview, isGateActiveRaw, neutralizePreview, pickPreviewEvent } from './gatePreview';

const HTML = `<head><title>Mala Costumbre · 20/11 · Sucht</title>
<meta name="description" content="Mala Costumbre by TTF · Viernes 20 de noviembre en Sucht. Entradas online.">
<meta property="og:title" content="Mala Costumbre · 20/11 · Sucht">
<meta property="og:description" content="Mala Costumbre by TTF · Viernes 20 de noviembre en Sucht. Entradas online.">
<meta property="og:image" content="https://malacostumbrefest.com.ar/brand/board.jpg"></head>`;

describe('vista previa con la web cerrada', () => {
  it('saca la fecha y el lugar del título y las descripciones', () => {
    const out = neutralizePreview(HTML);
    expect(out).not.toMatch(/noviembre|20\/11|Sucht/);
    expect(out).toContain(`<title>${GATE_PREVIEW.title}</title>`);
    expect(out.match(new RegExp(GATE_PREVIEW.description, 'g'))).toHaveLength(2);
  });

  it('deja intacto todo lo demás', () => {
    expect(neutralizePreview(HTML)).toContain('<meta property="og:image" content="https://malacostumbrefest.com.ar/brand/board.jpg">');
  });

  it('si no encuentra las etiquetas, no rompe el HTML', () => {
    expect(neutralizePreview('<p>hola</p>')).toBe('<p>hola</p>');
  });

  it('solo se activa con bandera, fecha válida y futura', () => {
    const now = Date.parse('2026-10-18T12:00:00Z');
    expect(isGateActiveRaw({ site_gate_enabled: true, site_gate_until: '2026-10-19T00:00:00Z' }, now)).toBe(true);
    expect(isGateActiveRaw({ site_gate_enabled: true, site_gate_until: '2026-10-17T00:00:00Z' }, now)).toBe(false);
    expect(isGateActiveRaw({ site_gate_enabled: false, site_gate_until: '2026-10-19T00:00:00Z' }, now)).toBe(false);
    expect(isGateActiveRaw({ site_gate_enabled: true }, now)).toBe(false);
    expect(isGateActiveRaw(null, now)).toBe(false);
  });
});

describe('vista previa de cada fecha', () => {
  const E20 = { id: 'e2000000-0000-4000-8000-000000000020', starts_at: '2026-11-21T02:00:00Z', venue: 'Sucht', settings: {} };
  const E27 = { id: '29d20090-8c2b-4d60-8da6-846965cf7531', starts_at: '2026-11-28T02:00:00Z', venue: 'Vinicius', settings: { cover: 'https://x.supabase.co/storage/v1/object/public/portadas/a.jpg' } };
  it('elige la del link (por id o por día) o la próxima', () => {
    expect(pickPreviewEvent([E20, E27], null)?.venue).toBe('Sucht');
    expect(pickPreviewEvent([E20, E27], '27-11')?.venue).toBe('Vinicius');
    expect(pickPreviewEvent([E20, E27], E27.id)?.venue).toBe('Vinicius');
    expect(pickPreviewEvent([E20, E27], '01-01')?.venue).toBe('Sucht');
    expect(pickPreviewEvent([], '27-11')).toBeUndefined();
  });
  it('pone fecha, lugar y portada de esa noche', () => {
    const out = eventPreview(HTML, E27);
    expect(out).toContain('<title>Mala Costumbre · 27/11 · Vinicius</title>');
    expect(out).toContain('Viernes 27 de noviembre en Vinicius');
    expect(out).not.toMatch(/Sucht|20\/11/);
    expect(out).toContain('content="https://x.supabase.co/storage/v1/object/public/portadas/a.jpg"');
  });
  it('sin portada deja la imagen de siempre', () => {
    expect(eventPreview(HTML, E20)).toContain('brand/board.jpg');
  });
});
