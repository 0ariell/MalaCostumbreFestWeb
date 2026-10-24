import { describe, expect, it } from 'vitest';
import { shareText } from './benefits';

describe('texto para pegar en el chat', () => {
  it('un link: con el mensaje adelante', () => {
    expect(shareText('Felicitaciones, este es el QR que ganaste', ['https://x/b?c=1'])).toEqual({ text: 'Felicitaciones, este es el QR que ganaste: https://x/b?c=1', withoutMessage: false });
    expect(shareText('¡Ganaste! Acá va:', ['L']).text).toBe('¡Ganaste! Acá va: L');
  });
  it('sin mensaje: solo el link', () => {
    expect(shareText(null, ['L']).text).toBe('L');
    expect(shareText('   ', ['L']).text).toBe('L');
  });
  it('varios: uno por párrafo y sin el mensaje (avisa)', () => {
    expect(shareText('Felicitaciones', ['A', 'B'])).toEqual({ text: 'A\n\nB', withoutMessage: true });
    expect(shareText(null, ['A', 'B']).withoutMessage).toBe(false);
  });
});
