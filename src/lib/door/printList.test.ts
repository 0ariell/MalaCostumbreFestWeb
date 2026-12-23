import { describe, expect, it } from 'vitest';
import { printableHtml } from './printList';
import type { DoorEntry } from './offline';

const e = (holderName: string, extra: Partial<DoorEntry> = {}): DoorEntry => ({ ticketId: holderName, holderName, holderDni: '1', typeName: 'General', status: 'valida', blocked: false, verifyKey: 'k', usedAt: null, ...extra });

describe('lista impresa', () => {
  it('ordena por nombre, saca anuladas y bloqueadas, y tacha las usadas', () => {
    const html = printableHtml({ title: 'Puerta', savedAt: 0, entries: [e('Zoe'), e('ana'), e('Bruno', { status: 'anulada' }), e('Carla', { blocked: true }), e('Ema', { status: 'usada' })] });
    expect(html.indexOf('ana')).toBeLessThan(html.indexOf('Zoe'));
    expect(html).not.toContain('Bruno');
    expect(html).not.toContain('Carla');
    expect(html).toContain('<tr class="d"><td class="c">✓</td><td>Ema</td>');
    expect(html).toContain('3 entradas');
  });
  it('la del bus habla de pasajes', () => {
    const html = printableHtml({ title: 'Bus', savedAt: 0, entries: [e('Ana', { place: 'bus' })], place: 'bus' });
    expect(html).toContain('Pasajes del bus');
    expect(html).toContain('1 pasajes. Tachá a mano al subir');
  });
  it('escapa el HTML de los nombres', () => {
    const html = printableHtml({ title: 'P', savedAt: 0, entries: [e('<img src=x onerror=alert(1)>')] });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
