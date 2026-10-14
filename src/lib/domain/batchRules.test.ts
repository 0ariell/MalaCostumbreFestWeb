import { describe, expect, it } from 'vitest';
import { batchRules } from './batches';
import type { Batch, TicketType } from './types';

const t = { barCredit: 0 } as TicketType;
const b = (x: Partial<Batch>) => ({ free: false, price: 0, serviceFee: 0, quota: 10, sold: 0, reserved: 0, ...x }) as Batch;
const fmt = (n: number) => `$${n}`;

describe('reglas de la tanda en la web', () => {
  it('arma la línea solo con lo que está cargado', () => {
    expect(batchRules(t, b({ entryUntil: '02:30', maxPerDni: 1 }), fmt)).toBe('Entrás hasta las 02:30 · Una por persona');
    expect(batchRules(t, b({ barCredit: 10000, maxPerDni: 4 }), fmt)).toBe('Incluye $10000 para la barra · Hasta 4 por persona');
  });
  it('sin reglas, no muestra nada', () => {
    expect(batchRules(t, b({}), fmt)).toBe('');
  });
});
