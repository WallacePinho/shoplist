import { listItemFixture } from '../testing/itemTestUtils';
import { calculatedLineTotal, getDisplayItemPrice, sumItemPrices } from './itemPricing';

describe('item pricing', () => {
  it('calculates totals using quantity without storing floating-point money', () => {
    expect(calculatedLineTotal(799, 1.5)).toBe(1_199);
    expect(calculatedLineTotal(null, 3)).toBeNull();
  });

  it('distinguishes paid from estimated values and prioritizes paid', () => {
    const estimated = listItemFixture({ quantity: 2, estimatedUnitPriceCents: 800 });
    expect(getDisplayItemPrice(estimated)).toEqual({
      cents: 1_600,
      kind: 'estimated',
      basis: 'total',
    });

    const paid = listItemFixture({
      quantity: 2,
      estimatedTotalPriceCents: 1_600,
      paidTotalPriceCents: 1_549,
    });
    expect(getDisplayItemPrice(paid)).toEqual({ cents: 1_549, kind: 'paid', basis: 'total' });
  });

  it('sums active snapshots and preserves a known zero price', () => {
    const result = sumItemPrices([
      listItemFixture({ estimatedTotalPriceCents: 1_000, paidTotalPriceCents: 900 }),
      listItemFixture({ id: 'two', estimatedTotalPriceCents: 0, paidTotalPriceCents: 0 }),
      listItemFixture({
        id: 'deleted',
        estimatedTotalPriceCents: 4_000,
        deletedAt: { ...listItemFixture().createdAt },
      }),
    ]);
    expect(result).toEqual({ estimatedCents: 1_000, paidCents: 900 });
  });
});
