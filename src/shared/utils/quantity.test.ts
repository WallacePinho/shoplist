import { describe, expect, it } from 'vitest';

import { formatQuantity, parseQuantity } from './quantity';

describe('quantity helpers', () => {
  it.each([
    ['1', 1],
    ['1,5', 1.5],
    ['0,3', 0.3],
    ['1.5', 1.5],
    ['1.234,5', 1_234.5],
  ])('parses %s as %s', (input, expected) => {
    expect(parseQuantity(input)).toBe(expected);
  });

  it.each(['', 'um', '1,', '1,2,3', '1.2.3'])('rejects invalid quantity %s', (input) => {
    expect(parseQuantity(input)).toBeNull();
  });

  it('formats decimals in pt-BR without unnecessary zeros', () => {
    expect(formatQuantity(1)).toBe('1');
    expect(formatQuantity(1.5)).toBe('1,5');
    expect(formatQuantity(0.3339)).toBe('0,334');
    expect(formatQuantity(1.59, { maximumFractionDigits: 1 })).toBe('1,6');
  });
});
