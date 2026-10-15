import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('neutraliza fórmulas en texto de usuario', () => {
    const out = toCsv([['=HYPERLINK("http://x")', '+1', '-cmd', '@SUM(A1)', 'Juana']]);
    const line = out.replace('﻿', '');
    // El que tiene comillas además se encomilla (y las comillas se duplican).
    expect(line).toBe(`"'=HYPERLINK(""http://x"")";'+1;'-cmd;'@SUM(A1);Juana`);
  });
  it('no toca los números (pueden ser negativos y deben sumar)', () => {
    expect(toCsv([[-5000, 39000]]).replace('﻿', '')).toBe('-5000;39000');
  });
  it('escapa separador, comillas y saltos de línea', () => {
    expect(toCsv([['a;b', 'di"jo', 'dos\nlíneas']]).replace('﻿', '')).toBe('"a;b";"di""jo";"dos\nlíneas"');
  });
});
