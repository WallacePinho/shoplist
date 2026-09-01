import { describe, expect, it } from 'vitest';

import {
  addCurrencyAmounts,
  calculateTotalPriceCents,
  formatCurrency,
  parseCurrency,
} from './money';

describe('money helpers', () => {
  it('formats integer cents as BRL', () => {
    expect(formatCurrency(3_190).replace(/\u00a0/g, ' ')).toBe('R$ 31,90');
    expect(formatCurrency(-535).replace(/\u00a0/g, ' ')).toBe('-R$ 5,35');
  });

  it.each([
    ['31,90', 3_190],
    ['R$ 31,90', 3_190],
    ['BRL 31,90', 3_190],
    ['2.199', 219_900],
    ['2.199,00', 219_900],
    ['2199', 219_900],
    ['8,5', 850],
    ['0,05', 5],
    ['- 31,90', -3_190],
  ])('parses %s into %i cents', (input, expected) => {
    expect(parseCurrency(input)).toBe(expected);
  });

  it.each(['', 'R$', '1,999', '1.2.3', 'abc', '12 reais'])(
    'rejects invalid currency input %s',
    (input) => {
      expect(parseCurrency(input)).toBeNull();
    },
  );

  it('calculates and sums cents at the final cent boundary', () => {
    expect(calculateTotalPriceCents(799, 0.3)).toBe(240);
    expect(calculateTotalPriceCents(800, 3)).toBe(2_400);
    expect(addCurrencyAmounts([2_400, 240, 50])).toBe(2_690);
  });

  it('rejects floating-point cents and invalid quantities', () => {
    expect(() => formatCurrency(10.5)).toThrow(RangeError);
    expect(() => calculateTotalPriceCents(10.5, 1)).toThrow(RangeError);
    expect(() => calculateTotalPriceCents(100, -1)).toThrow(RangeError);
  });
});
