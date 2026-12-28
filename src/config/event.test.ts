import { expect, it } from 'vitest';
import { EVENT_CONTENT, faqFor } from './event';

it('las preguntas de la barra y del QR gratis solo salen si esa fecha los tiene', () => {
  const qs = (on: { bar: boolean; free: boolean }) => faqFor(EVENT_CONTENT.faq, on).map((f) => f.q);
  expect(qs({ bar: true, free: true })).toHaveLength(EVENT_CONTENT.faq.length);
  expect(qs({ bar: true, free: false })).not.toContain('¿Hasta qué hora vale el QR gratis?');
  expect(qs({ bar: false, free: true })).toContain('¿Hasta qué hora vale el QR gratis?');
  expect(qs({ bar: false, free: true })).not.toContain('¿Qué es la entrada con consumición?');
});
it('una pregunta escrita por el dueño queda siempre, salvo que la oculte', () => {
  const own = [{ q: '¿QR gratis?', a: 'Texto propio' }, { q: 'Vieja', a: 'x', hidden: true }];
  expect(faqFor(own, { bar: false, free: false })).toEqual([own[0]]);
});
