import { describe, expect, it } from 'vitest';

import type { ListItem, PurchaseSessionItemRecord } from '@/shared/types';

import {
  calculatePurchaseBudgetSummary,
  mergeShoppingItems,
  resolveSessionItemPrices,
  resolveStoreSnapshot,
} from './shoppingCalculations';

const timestamp = {
  seconds: 1,
  nanoseconds: 0,
  toDate: () => new Date(1_000),
  toMillis: () => 1_000,
};

function item(id: string, completed = false): ListItem {
  return {
    id,
    listId: 'list-1',
    productKey: `lineage:${id}`,
    name: id,
    normalizedName: id,
    quantity: 2,
    estimatedUnitPriceCents: 500,
    estimatedTotalPriceCents: 1_000,
    completed,
    completedAt: completed ? timestamp : null,
    completedBy: completed ? 'owner' : null,
    deletedAt: null,
    createdBy: 'owner',
    createdAt: timestamp,
    updatedBy: 'owner',
    updatedAt: timestamp,
  };
}

function record(overrides: Partial<PurchaseSessionItemRecord> = {}): PurchaseSessionItemRecord {
  return {
    id: 'one',
    listId: 'list-1',
    purchaseSessionId: 'session-1',
    listItemId: 'one',
    productKey: 'lineage:one',
    itemNameSnapshot: 'one',
    purchased: true,
    quantity: 2,
    paidUnitPriceCents: 600,
    paidTotalPriceCents: 1_200,
    updatedBy: 'owner',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

describe('shopping calculations', () => {
  it('derives paid, remaining, projected, difference and budget in integer cents', () => {
    const views = mergeShoppingItems([item('one'), item('two')], [record()]);

    expect(calculatePurchaseBudgetSummary(views, 2_500)).toEqual({
      itemCount: 2,
      purchasedItemCount: 1,
      pendingItemCount: 1,
      estimatedTotalCents: 2_000,
      purchasedEstimatedTotalCents: 1_000,
      paidTotalCents: 1_200,
      remainingEstimatedCents: 1_000,
      projectedTotalCents: 2_200,
      differenceCents: 200,
      budgetCents: 2_500,
      budgetUsedCents: 2_200,
      budgetRemainingCents: 300,
      budgetProgressPercent: 88,
    });
  });

  it('treats zero as a known price and computes only at the cent boundary', () => {
    expect(
      resolveSessionItemPrices(
        { quantity: 1.5, unitPriceCents: 333, totalPriceCents: null },
        'unit',
      ),
    ).toEqual({ paidUnitPriceCents: 333, paidTotalPriceCents: 500 });
    expect(
      resolveSessionItemPrices({ quantity: 2, unitPriceCents: null, totalPriceCents: 0 }, 'total'),
    ).toEqual({ paidUnitPriceCents: 0, paidTotalPriceCents: 0 });
  });

  it('prefers the item override and otherwise preserves the session store snapshot', () => {
    expect(
      resolveStoreSnapshot({
        sessionStoreId: 'default',
        sessionStoreName: 'Mercado antigo',
        overrideStoreId: 'other',
        overrideStoreName: 'Outra loja',
      }),
    ).toEqual({ storeId: 'other', storeNameSnapshot: 'Outra loja' });
    expect(
      resolveStoreSnapshot({
        sessionStoreId: 'default',
        sessionStoreName: 'Mercado antigo',
        overrideStoreId: null,
        overrideStoreName: null,
      }),
    ).toEqual({ storeId: 'default', storeNameSnapshot: 'Mercado antigo' });
  });

  it('does not purchase completed items from an earlier session again', () => {
    const previous = item('previous', true);
    const pending = item('pending');
    const currentSessionStartedAt = {
      ...timestamp,
      seconds: 2,
      toDate: () => new Date(2_000),
      toMillis: () => 2_000,
    };

    expect(mergeShoppingItems([previous, pending], [], currentSessionStartedAt)).toEqual([
      expect.objectContaining({ item: pending, purchased: false }),
    ]);
    expect(
      mergeShoppingItems(
        [previous, pending],
        [record({ listItemId: 'previous' })],
        currentSessionStartedAt,
      ),
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ item: previous, purchased: true })]),
    );
  });
});
