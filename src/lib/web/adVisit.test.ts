import { describe, expect, it } from 'vitest';
import { isAdVisit } from './adVisit';

describe('isAdVisit', () => {
  it('reconoce el link de la publicidad', () => {
    expect(isAdVisit('?desde=ig')).toBe(true);
    expect(isAdVisit('?utm_source=Instagram&utm_medium=paid')).toBe(true);
    expect(isAdVisit('?fbclid=x&utm_source=fb')).toBe(true);
  });
  it('la web normal sigue igual', () => {
    expect(isAdVisit('')).toBe(false);
    expect(isAdVisit('?r=ariel')).toBe(false);
    expect(isAdVisit('?utm_source=whatsapp')).toBe(false);
  });
});
