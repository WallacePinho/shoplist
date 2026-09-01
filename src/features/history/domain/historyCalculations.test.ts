import type { DomainTimestamp, PriceRecord } from '@/shared/types';

import {
  buildProductPriceHistory,
  calculatePriceStatistics,
  comparePriceRecordToPrevious,
  comparableUnitPriceCents,
  groupPriceRecordsByProduct,
  matchesPriceRecordSearch,
} from './historyCalculations';

function timestamp(milliseconds: number): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

function record(overrides: Partial<PriceRecord> = {}): PriceRecord {
  return {
    id: overrides.id ?? 'session-a_item-a',
    listId: overrides.listId ?? 'list-a',
    listNameSnapshot: overrides.listNameSnapshot ?? 'Compras Agosto',
    listItemId: overrides.listItemId ?? 'item-a',
    purchaseSessionId: overrides.purchaseSessionId ?? 'session-a',
    finalizationCommitId: overrides.finalizationCommitId ?? 'commit-a',
    productKey: overrides.productKey ?? 'global:rice',
    catalogSource: 'catalogSource' in overrides ? overrides.catalogSource : 'global',
    catalogItemId: 'catalogItemId' in overrides ? overrides.catalogItemId : 'rice',
    itemNameSnapshot: overrides.itemNameSnapshot ?? 'Arroz',
    normalizedItemName: overrides.normalizedItemName ?? 'arroz',
    searchTokens: overrides.searchTokens ?? ['arroz'],
    searchPrefixes: overrides.searchPrefixes ?? ['a', 'ar', 'arr', 'arro', 'arroz'],
    categoryNameSnapshot: overrides.categoryNameSnapshot ?? 'Alimentos',
    storeId: overrides.storeId ?? 'store-a',
    storeNameSnapshot: overrides.storeNameSnapshot ?? 'Mercado antigo',
    quantity: overrides.quantity ?? 1,
    unitSnapshot: overrides.unitSnapshot ?? 'pct',
    unitPriceCents: 'unitPriceCents' in overrides ? overrides.unitPriceCents : 3_190,
    priceKnown: overrides.priceKnown ?? true,
    totalPriceCents: 'totalPriceCents' in overrides ? (overrides.totalPriceCents ?? null) : 3_190,
    purchasedAt: overrides.purchasedAt ?? timestamp(3_000),
    recordedBy: overrides.recordedBy ?? 'owner-a',
  };
}

describe('price history calculations', () => {
  it('uses unit price and calculates last, previous, min, max, average and variation', () => {
    const statistics = calculatePriceStatistics([
      record({ id: 'latest', purchasedAt: timestamp(3_000), unitPriceCents: 3_190 }),
      record({ id: 'previous', purchasedAt: timestamp(2_000), unitPriceCents: 2_990 }),
      record({ id: 'oldest', purchasedAt: timestamp(1_000), unitPriceCents: 3_049 }),
    ]);

    expect(statistics).toEqual({
      recordCount: 3,
      latestPriceCents: 3_190,
      previousPriceCents: 2_990,
      lowestPriceCents: 2_990,
      highestPriceCents: 3_190,
      averagePriceCents: 3_076,
      differenceFromPreviousCents: 200,
      percentageDifferenceFromPrevious: 6.7,
    });
  });

  it('derives a comparable unit value from quantity and preserves zero as known', () => {
    expect(
      comparableUnitPriceCents(
        record({ quantity: 2.5, unitPriceCents: null, totalPriceCents: 1_000 }),
      ),
    ).toBe(400);
    expect(comparableUnitPriceCents(record({ unitPriceCents: 0, totalPriceCents: 0 }))).toBe(0);
    expect(
      comparableUnitPriceCents(
        record({ priceKnown: false, unitPriceCents: null, totalPriceCents: null }),
      ),
    ).toBeNull();
  });

  it('omits percentage for a zero previous value and ignores unknown prices', () => {
    const statistics = calculatePriceStatistics([
      record({ id: 'latest', purchasedAt: timestamp(3_000), unitPriceCents: 100 }),
      record({ id: 'previous', purchasedAt: timestamp(2_000), unitPriceCents: 0 }),
      record({
        id: 'unknown',
        purchasedAt: timestamp(4_000),
        priceKnown: false,
        unitPriceCents: null,
        totalPriceCents: null,
      }),
    ]);

    expect(statistics?.latestPriceCents).toBe(100);
    expect(statistics?.previousPriceCents).toBe(0);
    expect(statistics?.differenceFromPreviousCents).toBe(100);
    expect(statistics?.percentageDifferenceFromPrevious).toBeUndefined();
  });

  it('does not compare prices recorded with different units', () => {
    const statistics = calculatePriceStatistics([
      record({
        id: 'latest',
        purchasedAt: timestamp(3_000),
        unitSnapshot: 'kg',
        unitPriceCents: 900,
      }),
      record({
        id: 'different-unit',
        purchasedAt: timestamp(2_000),
        unitSnapshot: 'g',
        unitPriceCents: 1,
      }),
      record({
        id: 'previous',
        purchasedAt: timestamp(1_000),
        unitSnapshot: 'kg',
        unitPriceCents: 700,
      }),
    ]);

    expect(statistics).toMatchObject({
      recordCount: 2,
      latestPriceCents: 900,
      previousPriceCents: 700,
      lowestPriceCents: 700,
    });
  });

  it('compares consecutive compatible records and rejects a different unit', () => {
    expect(
      comparePriceRecordToPrevious(
        record({ unitPriceCents: 3_190, unitSnapshot: 'pct' }),
        record({ id: 'older', unitPriceCents: 2_990, unitSnapshot: 'pct' }),
      ),
    ).toMatchObject({ differenceCents: 200, percentageDifference: 6.7 });
    expect(
      comparePriceRecordToPrevious(
        record({ unitSnapshot: 'kg' }),
        record({ id: 'older', unitSnapshot: 'g' }),
      ),
    ).toBeNull();
  });

  it('matches every normalized historical search token by prefix', () => {
    const value = record({
      itemNameSnapshot: 'Arroz Integral',
      normalizedItemName: 'arroz integral',
      searchTokens: ['arroz', 'integral'],
    });
    expect(matchesPriceRecordSearch(value, '  ARR intégr ')).toBe(true);
    expect(matchesPriceRecordSearch(value, 'arroz branco')).toBe(false);
    expect(matchesPriceRecordSearch(value, 'integral-complemento-que-nao-existe')).toBe(false);
  });

  it('groups recent snapshots by stable product key without merging equal names', () => {
    const summaries = groupPriceRecordsByProduct([
      record({ id: 'rice-a', productKey: 'global:rice', purchasedAt: timestamp(4_000) }),
      record({ id: 'rice-b', productKey: 'global:rice', purchasedAt: timestamp(2_000) }),
      record({
        id: 'personal-rice',
        productKey: 'personal:owner-a:rice',
        purchasedAt: timestamp(3_000),
      }),
    ]);

    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toMatchObject({ productKey: 'global:rice', loadedRecordCount: 2 });
    expect(summaries[1]).toMatchObject({ productKey: 'personal:owner-a:rice' });
  });

  it('keeps the displayed store and date aligned with the latest known price', () => {
    const summaries = groupPriceRecordsByProduct([
      record({
        id: 'unknown-latest',
        purchasedAt: timestamp(4_000),
        storeNameSnapshot: 'Loja sem preço',
        priceKnown: false,
        unitPriceCents: null,
        totalPriceCents: null,
      }),
      record({
        id: 'known-older',
        purchasedAt: timestamp(2_000),
        storeNameSnapshot: 'Loja do preço',
        unitPriceCents: 2_990,
      }),
    ]);

    expect(summaries[0]).toMatchObject({
      latestStoreNameSnapshot: 'Loja do preço',
      latestKnownPriceCents: 2_990,
    });
    expect(summaries[0]?.latestPurchasedAt.toMillis()).toBe(2_000);
  });

  it('deduplicates accumulated pages before calculating a product series', () => {
    const duplicate = record({ id: 'same', listId: 'list-a' });
    const history = buildProductPriceHistory('global:rice', [duplicate, duplicate]);
    expect(history.records).toHaveLength(1);
    expect(history.statistics?.recordCount).toBe(1);
  });
});
