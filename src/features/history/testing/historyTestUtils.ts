import type { DomainTimestamp, PriceRecord, PurchaseHistoryRecord } from '@/shared/types';

import type { HistoryRepository } from '../application';

export function historyTestTimestamp(milliseconds = 1_776_427_200_000): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

export function historyTestPurchase(
  overrides: Partial<PurchaseHistoryRecord> = {},
): PurchaseHistoryRecord {
  return {
    id: 'session-a',
    listId: 'list-a',
    listNameSnapshot: 'Compras Agosto',
    purchaseSessionId: 'session-a',
    defaultStoreId: 'store-a',
    defaultStoreNameSnapshot: 'Mercado preservado',
    purchasedAt: historyTestTimestamp(),
    completedBy: 'owner-a',
    completedByNameSnapshot: 'Wallace',
    estimatedTotalCents: 3_000,
    paidTotalCents: 3_190,
    purchasedItemCount: 1,
    pendingItemCount: 0,
    ...overrides,
  };
}

export function historyTestPrice(overrides: Partial<PriceRecord> = {}): PriceRecord {
  const name = overrides.itemNameSnapshot ?? 'Arroz Integral';
  return {
    id: 'session-a_item-a',
    listId: 'list-a',
    listNameSnapshot: 'Compras Agosto',
    listItemId: 'item-a',
    purchaseSessionId: 'session-a',
    finalizationCommitId: 'commit-a',
    productKey: 'global:rice',
    catalogSource: 'global',
    catalogItemId: 'rice',
    itemNameSnapshot: name,
    normalizedItemName: name.toLocaleLowerCase('pt-BR'),
    searchTokens: ['arroz', 'integral'],
    searchPrefixes: ['a', 'ar', 'arr', 'arro', 'arroz', 'i', 'in', 'int', 'inte', 'integral'],
    categoryNameSnapshot: 'Alimentos',
    storeId: 'store-a',
    storeNameSnapshot: 'Mercado preservado',
    quantity: 1,
    unitSnapshot: 'pct',
    unitPriceCents: 3_190,
    priceKnown: true,
    totalPriceCents: 3_190,
    purchasedAt: historyTestTimestamp(),
    recordedBy: 'owner-a',
    ...overrides,
  };
}

export function createHistoryRepositoryStub(
  overrides: Partial<HistoryRepository> = {},
): HistoryRepository {
  return {
    listPurchases: () =>
      Promise.resolve({
        purchases: [],
        nextCursor: null,
        fromCache: false,
        hasPendingWrites: false,
      }),
    listPrices: () =>
      Promise.resolve({
        records: [],
        nextCursor: null,
        fromCache: false,
        hasPendingWrites: false,
      }),
    listPurchaseItems: () =>
      Promise.resolve({
        records: [],
        nextCursor: null,
        fromCache: false,
        hasPendingWrites: false,
      }),
    ...overrides,
  };
}
