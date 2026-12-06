import { describe, expect, it } from 'vitest';
import { parseBatchCollected } from './batchCollected';

describe('parseBatchCollected', () => {
  it('lee el mapa de tanda a cobrado (los números grandes llegan como texto o número)', () => {
    expect(parseBatchCollected({ a: 3000, b: '1500' })).toEqual({ a: 3000, b: 1500 });
    expect(parseBatchCollected({})).toEqual({});
  });
  it('rechaza lo que no tiene la forma', () => {
    expect(parseBatchCollected(null)).toBeNull();
    expect(parseBatchCollected([])).toBeNull();
    expect(parseBatchCollected({ a: 'x' })).toBeNull();
    expect(parseBatchCollected({ a: null })).toBeNull();
  });
});
